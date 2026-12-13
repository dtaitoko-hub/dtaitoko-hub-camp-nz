// GET /api/wind-grid?area=: 72 hours of hourly wind, gust, direction, temperature, rain and cloud on a grid of points for one map area,
// from Open-Meteo. Ported from Tight Lines. Each grid point counts as one Open-Meteo call, so the answer
// is cached at the edge for 6 hours (and served stale while it refreshes) to stay well inside the free tier.
// Areas and their point counts are in shared/wind-grid.ts; the request budget is in README.md.

import { badRequest, fetchJson, json, upstreamError } from './_lib/http.js';
import { syntheticWindGrid } from './_lib/wind-fixture.js';
import { gridShape, readBatch, windArea, windGridCoordinates, WIND_HOURS, type GridShape, type OpenMeteoLocation, type WindGrid, type WindGridPoint } from '../shared/wind-grid.js';

const FREE_API_ROOT = 'https://api.open-meteo.com/v1/forecast';
const COMMERCIAL_API_ROOT = 'https://customer-api.open-meteo.com/v1/forecast';
const BATCH_SIZE = 100;
const EDGE_SECONDS = 6 * 3600;
const BROWSER_SECONDS = 3600;

// A warm function instance keeps its last answers too, so a burst of edge misses doesn't refetch.
const memory = new Map<string, { at: number; grid: WindGrid }>();

async function loadGrid(shape: GridShape, apiKey: string | undefined): Promise<WindGrid> {
  const coordinates = windGridCoordinates(shape);
  const batches: { lat: number; lon: number }[][] = [];
  for (let i = 0; i < coordinates.length; i += BATCH_SIZE) batches.push(coordinates.slice(i, i + BATCH_SIZE));
  const results = await Promise.all(batches.map(async (batch) => {
    const url = new URL(apiKey ? COMMERCIAL_API_ROOT : FREE_API_ROOT);
    url.searchParams.set('latitude', batch.map((p) => p.lat.toFixed(2)).join(','));
    url.searchParams.set('longitude', batch.map((p) => p.lon.toFixed(2)).join(','));
    url.searchParams.set('hourly', 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,precipitation,cloud_cover');
    url.searchParams.set('forecast_hours', String(WIND_HOURS));
    url.searchParams.set('wind_speed_unit', 'kmh');
    url.searchParams.set('timezone', 'GMT');
    url.searchParams.set('timeformat', 'unixtime');
    // Land cells (Open-Meteo's default), corrected to the point's height: campers are mostly inland.
    url.searchParams.set('cell_selection', 'land');
    if (apiKey) url.searchParams.set('apikey', apiKey);
    return readBatch(await fetchJson<OpenMeteoLocation | OpenMeteoLocation[]>(url.toString()), batch);
  }));
  const times = results[0].times;
  if (results.some((r) => r.times.some((t, i) => t !== times[i]))) throw new Error('Open-Meteo returned mismatched forecast hours between batches');
  const points: WindGridPoint[] = results.flatMap((r) => r.points);
  return {
    area: shape.area.id,
    name: shape.area.name,
    fetchedAt: new Date().toISOString(),
    rows: shape.rows,
    columns: shape.columns,
    step: shape.step,
    bounds: shape.area.bounds,
    times: times.map((t) => new Date(t * 1000).toISOString()),
    points,
  };
}

export async function GET(request: Request): Promise<Response> {
  const area = windArea(new URL(request.url).searchParams.get('area'));
  if (!area) return badRequest('area must be one of the wind map areas');
  const shape = gridShape(area);
  // Local development only: this sandbox's address is over Open-Meteo's daily limit, so draw a made-up grid.
  if (process.env.WIND_GRID_FIXTURE === '1') return json(syntheticWindGrid(shape), { browser: 60, edge: 60 });
  const kept = memory.get(area.id);
  if (kept && Date.now() - kept.at < EDGE_SECONDS * 1000) return json(kept.grid, { browser: BROWSER_SECONDS, edge: EDGE_SECONDS });
  try {
    const grid = await loadGrid(shape, process.env.OPEN_METEO_API_KEY || undefined);
    memory.set(area.id, { at: Date.now(), grid });
    return json(grid, { browser: BROWSER_SECONDS, edge: EDGE_SECONDS });
  } catch (err) {
    // Better an older grid (the app says when it's from) than none.
    if (kept) return json(kept.grid, { browser: 300, edge: 300 });
    return upstreamError('the Open-Meteo wind forecast', err);
  }
}
