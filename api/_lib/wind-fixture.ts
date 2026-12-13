// A made-up wind grid for local development and screenshots when Open-Meteo can't be reached
// (set WIND_GRID_FIXTURE=1). Never used in production: the API only reads it when that variable is set.

import { windGridCoordinates, WIND_HOURS, type GridShape, type WindGrid } from '../../shared/wind-grid.js';

export function syntheticWindGrid(shape: GridShape, start = new Date()): WindGrid {
  const t0 = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), start.getUTCHours());
  const times = Array.from({ length: WIND_HOURS }, (_, h) => new Date(t0 + h * 3600e3).toISOString());
  const points = windGridCoordinates(shape).map(({ lat, lon }) => {
    const wind: number[] = [], gust: number[] = [], direction: number[] = [], temp: number[] = [], rain: number[] = [], cloud: number[] = [];
    for (let h = 0; h < WIND_HOURS; h++) {
      // A westerly that swings and strengthens through the days, stronger in the south and on a few "ranges".
      const ridge = Math.max(0, Math.sin(lat * 1.7 + lon * 0.9)) * 18;
      const base = 12 + (-lat - 34) * 1.6 + ridge + Math.sin((h / 24) * Math.PI * 2 + lon) * 8 + h * 0.15;
      wind.push(Math.round(Math.max(2, base)));
      gust.push(Math.round(Math.max(4, base * 1.55)));
      direction.push(Math.round((270 + Math.sin(h / 14 + lat / 3) * 50 + Math.cos(lon) * 20 + 360) % 360));
      // Warmer in the north and the afternoon; a band of rain and cloud that drifts across the days.
      const nzHour = (new Date(t0 + h * 3600e3).getUTCHours() + 13) % 24;
      temp.push(Math.round(24 + (lat + 41) * 0.8 - Math.cos(((nzHour - 3) / 24) * Math.PI * 2) * 6));
      const wet = Math.sin(lon * 1.3 - h / 10 + lat * 0.4);
      rain.push(wet > 0.6 ? Math.round((wet - 0.6) * 40) / 10 : 0);
      cloud.push(Math.round(Math.min(100, Math.max(0, 45 + wet * 55))));
    }
    return { lat, lon, wind, gust, direction, temp, rain, cloud };
  });
  return {
    area: shape.area.id, name: shape.area.name, fetchedAt: new Date().toISOString(),
    rows: shape.rows, columns: shape.columns, step: shape.step, bounds: shape.area.bounds, times, points,
  };
}
