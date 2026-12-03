// GET /api/weather?lat=&lon=: seven-day summary from MET Norway, plus sunrise, sunset and hourly cloud (for solar charge).
// MET Norway terms: identify ourselves in User-Agent, round coordinates, respect caching.

import { badRequest, fetchJson, json, NZ_BOUNDS, numberParam, upstreamError } from './_lib/http.js';
import { cloudByHour, summariseDays, NZ_TZ, type MetTimestep } from '../shared/weather.js';
import { sunTimes } from '../shared/sun.js';
import type { WeatherResponse } from '../shared/types.js';

const USER_AGENT = process.env.WEATHER_USER_AGENT || 'CampNZ/0.1 (+https://www.canvasland.co.nz)';

function nzTime(d: Date | undefined): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-NZ', { timeZone: NZ_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const lat = numberParam(url, 'lat', NZ_BOUNDS.minLat, NZ_BOUNDS.maxLat);
  const lon = numberParam(url, 'lon', NZ_BOUNDS.minLon, NZ_BOUNDS.maxLon);
  if (lat == null || lon == null) return badRequest('lat and lon must be a place in New Zealand');
  // 2 decimals (about 1 km) is plenty for a forecast and lets nearby sites share a cached answer.
  const la = Math.round(lat * 100) / 100;
  const lo = Math.round(lon * 100) / 100;
  try {
    const data = await fetchJson<{ properties: { meta: { updated_at: string }; timeseries: MetTimestep[] } }>(
      `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la}&lon=${lo}`,
      { headers: { 'user-agent': USER_AGENT } },
    );
    const days = summariseDays(data.properties.timeseries, 7).map((d) => {
      const t = sunTimes(d.date, la, lo);
      return { ...d, sunrise: nzTime(t?.sunrise), sunset: nzTime(t?.sunset), cloud: cloudByHour(data.properties.timeseries, d.date) };
    });
    const body: WeatherResponse = { days, updated: data.properties.meta.updated_at ?? null };
    return json(body, { browser: 1800, edge: 1800 });
  } catch (err) {
    return upstreamError('the MET Norway forecast', err);
  }
}
