import type { WeatherDay } from './types.js';

/** Subset of MET Norway Locationforecast 2.0 compact output. */
export interface MetTimestep {
  time: string;
  data: {
    instant: { details: { air_temperature?: number; wind_speed?: number; wind_from_direction?: number; wind_speed_of_gust?: number; cloud_area_fraction?: number } };
    next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
    next_6_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number; air_temperature_max?: number; air_temperature_min?: number };
    };
  };
}

export const NZ_TZ = 'Pacific/Auckland';

/** YYYY-MM-DD and hour in NZ time. */
export function nzDateHour(iso: string | Date): { date: string; hour: number } {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-NZ', { timeZone: NZ_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

const kmh = (ms: number) => Math.round(ms * 3.6);

/**
 * Summarise MET Norway's timeseries into NZ calendar days.
 * Rain uses the hourly amounts where given, and 6-hourly amounts once the forecast steps out to 6 hours,
 * so no hour is counted twice.
 */
export function summariseDays(series: MetTimestep[], days: number, now = new Date()): Omit<WeatherDay, 'sunrise' | 'sunset'>[] {
  const today = nzDateHour(now).date;
  const byDate = new Map<string, MetTimestep[]>();
  for (const t of series) {
    const { date } = nzDateHour(t.time);
    if (date < today) continue;
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date)!.push(t);
  }
  const dates = [...byDate.keys()].sort().slice(0, days);
  return dates.map((date) => {
    const steps = byDate.get(date)!;
    let tMin: number | null = null;
    let tMax: number | null = null;
    let rain = 0;
    let rainKnown = false;
    let wind: number | null = null;
    let dir: number | null = null;
    let gust: number | null = null;
    let coveredUntil = 0;
    for (const s of steps) {
      const d = s.data.instant.details;
      const ms = new Date(s.time).getTime();
      if (d.air_temperature != null) {
        tMin = tMin == null ? d.air_temperature : Math.min(tMin, d.air_temperature);
        tMax = tMax == null ? d.air_temperature : Math.max(tMax, d.air_temperature);
      }
      if (d.wind_speed != null && (wind == null || d.wind_speed > wind)) {
        wind = d.wind_speed;
        dir = d.wind_from_direction ?? null;
      }
      if (d.wind_speed_of_gust != null) gust = Math.max(gust ?? 0, d.wind_speed_of_gust);
      if (ms < coveredUntil) continue;
      const h1 = s.data.next_1_hours?.details?.precipitation_amount;
      const h6 = s.data.next_6_hours?.details?.precipitation_amount;
      if (h1 != null) { rain += h1; rainKnown = true; coveredUntil = ms + 3600e3; }
      else if (h6 != null) { rain += h6; rainKnown = true; coveredUntil = ms + 6 * 3600e3; }
    }
    const midday = steps.find((s) => nzDateHour(s.time).hour >= 12) ?? steps[0];
    const symbol = midday.data.next_6_hours?.summary?.symbol_code ?? midday.data.next_1_hours?.summary?.symbol_code ?? null;
    return {
      date,
      tempMin: tMin == null ? null : Math.round(tMin),
      tempMax: tMax == null ? null : Math.round(tMax),
      rain: rainKnown ? Math.round(rain * 10) / 10 : null,
      windMax: wind == null ? null : kmh(wind),
      windDir: dir == null ? null : Math.round(dir),
      gustMax: gust == null ? null : kmh(gust),
      symbol,
    };
  });
}

/**
 * Cloud cover (whole %) for each NZ hour of a day, from MET Norway's instant values. Hourly steps cover
 * their hour; once the forecast steps out to 6 hours, each value covers the hours up to the next one.
 */
export function cloudByHour(series: MetTimestep[], date: string): (number | null)[] {
  const out: (number | null)[] = Array(24).fill(null);
  for (let i = 0; i < series.length; i++) {
    const cloud = series[i].data.instant.details.cloud_area_fraction;
    if (cloud == null) continue;
    const t = new Date(series[i].time).getTime();
    const next = i + 1 < series.length ? new Date(series[i + 1].time).getTime() : t + 3600e3;
    const until = Math.min(next, t + 6 * 3600e3);
    for (let ms = t; ms < until; ms += 3600e3) {
      const at = nzDateHour(new Date(ms));
      if (at.date === date) out[at.hour] = Math.round(cloud);
    }
  }
  return out;
}

/** Plain words for MET Norway symbol codes ("partlycloudy_day" -> "Partly cloudy"). */
export function describeSymbol(code: string | null): string {
  if (!code) return '';
  const base = code.replace(/_(day|night|polartwilight)$/, '');
  const words: Record<string, string> = {
    clearsky: 'Clear', fair: 'Fine', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog',
    lightrain: 'Light rain', rain: 'Rain', heavyrain: 'Heavy rain',
    lightrainshowers: 'Light showers', rainshowers: 'Showers', heavyrainshowers: 'Heavy showers',
    lightsleet: 'Light sleet', sleet: 'Sleet', heavysleet: 'Heavy sleet',
    lightsnow: 'Light snow', snow: 'Snow', heavysnow: 'Heavy snow',
  };
  if (words[base]) return words[base];
  if (base.includes('thunder')) return 'Thunderstorms';
  if (base.includes('snow')) return 'Snow';
  if (base.includes('sleet')) return 'Sleet';
  if (base.includes('rain')) return 'Rain';
  return base;
}

export function compassPoint(deg: number | null): string {
  if (deg == null) return '';
  const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return pts[Math.round(deg / 45) % 8];
}
