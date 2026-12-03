import { useEffect, useState } from 'react';
import type { WeatherResponse } from '../../shared/types';
import { nzDateHour } from '../../shared/weather';

// The forecast for a place, shared by the sun panels (for cloud). Same URL as the site page's weather,
// so the browser cache and the service worker (offline) answer repeats.

const cache = new Map<string, Promise<WeatherResponse>>();

export function useWeather(lat: number | null, lon: number | null): { weather: WeatherResponse | null; failed: boolean } {
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const key = lat == null || lon == null ? null : `lat=${lat}&lon=${lon}`;
  useEffect(() => {
    setWeather(null);
    setFailed(false);
    if (!key) return;
    let stop = false;
    let p = cache.get(key);
    if (!p) {
      p = fetch(`/api/weather?${key}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
      p.catch(() => cache.delete(key!));
      cache.set(key, p);
    }
    p.then((w) => !stop && setWeather(w)).catch(() => !stop && setFailed(true));
    return () => { stop = true; };
  }, [key]);
  return { weather, failed };
}

/** Today's date in NZ, YYYY-MM-DD. */
export function todayNZ(): string {
  return nzDateHour(new Date()).date;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Re-render every `ms` (for "sun now"). */
export function useNow(ms = 60e3): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}
