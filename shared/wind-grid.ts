// Wind grid: the areas the wind map covers, their grid of forecast points, and reading Open-Meteo's answer.
// Ported from Tight Lines (wind-grid.ts), with areas chosen for camping: inland and alpine as well as the coast.

export interface WindArea {
  id: string;
  name: string;
  /** [south, west, north, east] */
  bounds: [number, number, number, number];
  /** most grid points (each point is one Open-Meteo location, so this is what an area costs to refresh) */
  maxPoints: number;
}

/**
 * Six regional areas overlap a little so there is no seam where they meet, plus a coarse whole-country
 * grid that is drawn underneath them and used on its own when zoomed out.
 */
export const WIND_AREAS: WindArea[] = [
  { id: 'nz', name: 'New Zealand', bounds: [-47.4, 166.2, -34.2, 178.8], maxPoints: 100 },
  { id: 'northland', name: 'Northland and Auckland', bounds: [-37.4, 172.5, -34.3, 176.1], maxPoints: 140 },
  { id: 'central-north', name: 'Waikato, Bay of Plenty, Taupō and Tongariro', bounds: [-39.9, 174.4, -36.5, 178.7], maxPoints: 140 },
  { id: 'lower-north', name: 'Taranaki, Hawke’s Bay and Wellington', bounds: [-41.7, 173.6, -38.6, 178.4], maxPoints: 140 },
  { id: 'upper-south', name: 'Nelson, Marlborough, Kaikōura and Buller', bounds: [-43.0, 171.0, -40.3, 174.5], maxPoints: 140 },
  { id: 'central-south', name: 'Canterbury, West Coast and Aoraki', bounds: [-44.9, 168.6, -42.3, 173.6], maxPoints: 140 },
  { id: 'deep-south', name: 'Otago, Southland, Fiordland and Rakiura', bounds: [-47.4, 166.2, -44.3, 171.6], maxPoints: 140 },
];

export const OVERVIEW_AREA = 'nz';
/** Below this map zoom only the whole-country grid is drawn. */
export const REGIONAL_MIN_ZOOM = 6.5;
export const WIND_HOURS = 72;
const FINEST_STEP = 0.25;

export interface WindGridPoint {
  lat: number;
  lon: number;
  /** km/h, one per hour */
  wind: (number | null)[];
  gust: (number | null)[];
  /** degrees the wind blows from */
  direction: (number | null)[];
  /** °C at 2 m. The weather fields are optional: grids stored before they were added don't have them. */
  temp?: (number | null)[];
  /** mm of rain (and other precipitation) in the hour, to one decimal */
  rain?: (number | null)[];
  /** % of the sky covered by cloud */
  cloud?: (number | null)[];
}

export interface WindGrid {
  area: string;
  name: string;
  fetchedAt: string;
  rows: number;
  columns: number;
  step: number;
  bounds: [number, number, number, number];
  /** ISO UTC times, one per hour */
  times: string[];
  /** south to north by row, west to east within each row */
  points: WindGridPoint[];
}

export interface GridShape {
  area: WindArea;
  step: number;
  rows: number;
  columns: number;
}

export function windArea(id: string | null | undefined): WindArea | null {
  return WIND_AREAS.find((a) => a.id === id) ?? null;
}

/** The grid for an area: 0.25° (about 25 km) where it fits, coarser for big areas. */
export function gridShape(area: WindArea): GridShape {
  const [south, west, north, east] = area.bounds;
  const along = (span: number, step: number) => Math.floor(span / step + 1e-9) + 1;
  let step = FINEST_STEP;
  while (along(north - south, step) * along(east - west, step) > area.maxPoints) step = Number((step + 0.05).toFixed(2));
  return { area, step, rows: along(north - south, step), columns: along(east - west, step) };
}

export function windGridCoordinates(shape: GridShape): { lat: number; lon: number }[] {
  const [south, west] = shape.area.bounds;
  const out: { lat: number; lon: number }[] = [];
  for (let row = 0; row < shape.rows; row++) {
    for (let column = 0; column < shape.columns; column++) {
      out.push({ lat: Number((south + row * shape.step).toFixed(2)), lon: Number((west + column * shape.step).toFixed(2)) });
    }
  }
  return out;
}

/** Total Open-Meteo locations for one refresh of every area. */
export function pointsPerFullRefresh(): number {
  return WIND_AREAS.reduce((n, a) => { const s = gridShape(a); return n + s.rows * s.columns; }, 0);
}

/**
 * The regional area to draw for a view: none when zoomed out, otherwise the area that contains the
 * centre, keeping the current one while the centre is still inside it so panning near an edge doesn't flip.
 */
export function areaForView(lat: number, lon: number, zoom: number, current: string | null = null): string | null {
  if (zoom < REGIONAL_MIN_ZOOM) return null;
  const inside = (a: WindArea) => lat >= a.bounds[0] && lat <= a.bounds[2] && lon >= a.bounds[1] && lon <= a.bounds[3];
  const regional = WIND_AREAS.filter((a) => a.id !== OVERVIEW_AREA);
  const keep = regional.find((a) => a.id === current);
  if (keep && inside(keep)) return keep.id;
  const centreDistance = (a: WindArea) => ((a.bounds[0] + a.bounds[2]) / 2 - lat) ** 2 + ((a.bounds[1] + a.bounds[3]) / 2 - lon) ** 2;
  const hits = regional.filter(inside).sort((a, b) => centreDistance(a) - centreDistance(b));
  return hits[0]?.id ?? null;
}

/* ---------- reading Open-Meteo's multi-location answer ---------- */

export interface OpenMeteoLocation {
  hourly?: {
    time?: unknown; wind_speed_10m?: unknown; wind_gusts_10m?: unknown; wind_direction_10m?: unknown;
    temperature_2m?: unknown; precipitation?: unknown; cloud_cover?: unknown;
  };
}

function series(value: unknown, label: string, decimals = 0): (number | null)[] {
  if (!Array.isArray(value) || value.length !== WIND_HOURS) throw new Error(`Open-Meteo returned an incomplete ${label} series`);
  // Whole numbers keep the answer small; a km/h or a degree is finer than the forecast anyway.
  const k = 10 ** decimals;
  return value.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * k) / k : null));
}

/** The weather fields are extras: a missing one is left out rather than failing the whole grid. */
function optionalSeries(value: unknown, label: string, decimals = 0): (number | null)[] | undefined {
  return value === undefined ? undefined : series(value, label, decimals);
}

export function hourlyTimes(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== WIND_HOURS || value.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new Error('Open-Meteo returned an incomplete hourly time series');
  }
  return value as number[];
}

/** Turn one batch's answer into grid points, checking it matches what was asked for. */
export function readBatch(payload: OpenMeteoLocation | OpenMeteoLocation[], batch: { lat: number; lon: number }[]): { times: number[]; points: WindGridPoint[] } {
  const locations = Array.isArray(payload) ? payload : [payload];
  if (locations.length !== batch.length) throw new Error('Open-Meteo returned a different number of grid locations');
  const times = hourlyTimes(locations[0]?.hourly?.time);
  const points = locations.map((loc, i) => {
    const h = loc.hourly;
    if (!h) throw new Error('Open-Meteo returned no hourly grid data');
    const t = hourlyTimes(h.time);
    if (t.some((x, j) => x !== times[j])) throw new Error('Open-Meteo returned mismatched forecast hours');
    const point: WindGridPoint = { ...batch[i], wind: series(h.wind_speed_10m, 'wind speed'), gust: series(h.wind_gusts_10m, 'wind gust'), direction: series(h.wind_direction_10m, 'wind direction') };
    const temp = optionalSeries(h.temperature_2m, 'temperature');
    const rain = optionalSeries(h.precipitation, 'rain', 1);
    const cloud = optionalSeries(h.cloud_cover, 'cloud');
    if (temp) point.temp = temp;
    if (rain) point.rain = rain;
    if (cloud) point.cloud = cloud;
    return point;
  });
  return { times, points };
}

/** Basic shape check for a grid read back from storage or the network. */
export function isWindGrid(d: unknown): d is WindGrid {
  const g = d as WindGrid;
  return !!g && typeof g.area === 'string' && Array.isArray(g.times) && g.times.length === WIND_HOURS &&
    Array.isArray(g.points) && g.points.length === g.rows * g.columns && g.points.length > 0 &&
    g.points.every((p) => Array.isArray(p.wind) && p.wind.length === WIND_HOURS && Array.isArray(p.gust) && p.gust.length === WIND_HOURS && Array.isArray(p.direction) && p.direction.length === WIND_HOURS);
}

/* ---------- reading the grid ---------- */

export type WindField = 'wind' | 'gust';

/**
 * Wind at a place and hour, blended from the four grid points around it (direction blended as a vector).
 * Null outside the grid or where the data has gaps.
 */
export function windAt(grid: WindGrid, lat: number, lon: number, hour: number): { wind: number; gust: number | null; direction: number } | null {
  // Points sit at south + row × step and west + column × step (the last row or column can stop short of the bounds).
  const [south, west] = grid.bounds;
  const fr = (lat - south) / grid.step, fc = (lon - west) / grid.step;
  if (fr < -0.5 || fc < -0.5 || fr > grid.rows - 0.5 || fc > grid.columns - 0.5) return null;
  const r0 = Math.max(0, Math.min(grid.rows - 1, Math.floor(fr))), c0 = Math.max(0, Math.min(grid.columns - 1, Math.floor(fc)));
  const r1 = Math.min(grid.rows - 1, r0 + 1), c1 = Math.min(grid.columns - 1, c0 + 1);
  const tr = Math.max(0, Math.min(1, fr - r0)), tc = Math.max(0, Math.min(1, fc - c0));
  let w = 0, g = 0, gw = 0, u = 0, v = 0, weight = 0;
  const add = (r: number, c: number, k: number) => {
    const p = grid.points[r * grid.columns + c];
    const s = p?.wind[hour], d = p?.direction[hour], gs = p?.gust[hour];
    if (k <= 0 || s == null || d == null) return;
    w += s * k; weight += k;
    u += Math.sin((d * Math.PI) / 180) * k; v += Math.cos((d * Math.PI) / 180) * k;
    if (gs != null) { g += gs * k; gw += k; }
  };
  add(r0, c0, (1 - tr) * (1 - tc)); add(r0, c1, (1 - tr) * tc); add(r1, c0, tr * (1 - tc)); add(r1, c1, tr * tc);
  if (weight <= 0) return null;
  const direction = ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360;
  return { wind: w / weight, gust: gw > 0 ? g / gw : null, direction };
}

/** True when the grid carries temperature, rain and cloud as well as wind (grids from before 14 Dec 2026 don't). */
export function hasWeather(grid: WindGrid): boolean {
  return grid.points.some((p) => Array.isArray(p.temp) && Array.isArray(p.rain) && Array.isArray(p.cloud));
}

/** Temperature, rain and cloud at a place and hour, blended from the four grid points around it. */
export function weatherAt(grid: WindGrid, lat: number, lon: number, hour: number): { temp: number | null; rain: number | null; cloud: number | null } | null {
  const [south, west] = grid.bounds;
  const fr = (lat - south) / grid.step, fc = (lon - west) / grid.step;
  if (fr < -0.5 || fc < -0.5 || fr > grid.rows - 0.5 || fc > grid.columns - 0.5) return null;
  const r0 = Math.max(0, Math.min(grid.rows - 1, Math.floor(fr))), c0 = Math.max(0, Math.min(grid.columns - 1, Math.floor(fc)));
  const r1 = Math.min(grid.rows - 1, r0 + 1), c1 = Math.min(grid.columns - 1, c0 + 1);
  const tr = Math.max(0, Math.min(1, fr - r0)), tc = Math.max(0, Math.min(1, fc - c0));
  const sums = { temp: [0, 0], rain: [0, 0], cloud: [0, 0] } as Record<'temp' | 'rain' | 'cloud', [number, number]>;
  const add = (r: number, c: number, k: number) => {
    if (k <= 0) return;
    const p = grid.points[r * grid.columns + c];
    for (const f of ['temp', 'rain', 'cloud'] as const) {
      const v = p?.[f]?.[hour];
      if (v != null) { sums[f][0] += v * k; sums[f][1] += k; }
    }
  };
  add(r0, c0, (1 - tr) * (1 - tc)); add(r0, c1, (1 - tr) * tc); add(r1, c0, tr * (1 - tc)); add(r1, c1, tr * tc);
  const out = (f: 'temp' | 'rain' | 'cloud') => (sums[f][1] > 0 ? sums[f][0] / sums[f][1] : null);
  return { temp: out('temp'), rain: out('rain'), cloud: out('cloud') };
}

/** Which grid to read for a place: the regional area it's in, or the whole-country grid outside them all. */
export function areaFor(lat: number, lon: number): string {
  return areaForView(lat, lon, REGIONAL_MIN_ZOOM) ?? OVERVIEW_AREA;
}
