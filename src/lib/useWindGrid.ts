import { useCallback, useEffect, useState } from 'react';
import { isWindGrid, type WindGrid } from '../../shared/wind-grid';
import { load, save } from './store';

// Wind grids from /api/wind-grid. The service worker keeps the last answer for each area for offline use;
// a copy also goes in local storage (the country grid plus the two latest areas) for when it hasn't.

const memory = new Map<string, { at: number; grid: WindGrid }>();
const inflight = new Map<string, Promise<WindGrid>>();
const STORE_KEY = (area: string) => `windGrid:${area}`;
const REFRESH_MS = 60 * 60e3;

function remember(grid: WindGrid) {
  memory.set(grid.area, { at: Date.now(), grid });
  const recent = load<string[]>('windGridAreas', []).filter((a) => a !== grid.area);
  const keep = grid.area === 'nz' ? recent : [grid.area, ...recent.filter((a) => a !== 'nz')].slice(0, 2);
  for (const a of recent) if (!keep.includes(a) && a !== 'nz') { try { localStorage.removeItem(STORE_KEY(a)); } catch { /* ignore */ } }
  save('windGridAreas', keep);
  save(STORE_KEY(grid.area), grid);
}

function fetchGrid(area: string): Promise<WindGrid> {
  let p = inflight.get(area);
  if (!p) {
    p = fetch(`/api/wind-grid?area=${encodeURIComponent(area)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: unknown) => { if (!isWindGrid(d)) throw new Error('bad wind grid'); remember(d); return d; })
      .finally(() => inflight.delete(area));
    inflight.set(area, p);
  }
  return p;
}

export interface WindGridState {
  grid: WindGrid | null;
  loading: boolean;
  /** couldn't refresh; grid (if any) is the last one stored */
  failed: boolean;
  retry: () => void;
}

export function useWindGrid(area: string | null): WindGridState {
  const initial = () => (area ? memory.get(area)?.grid ?? (isWindGrid(load(STORE_KEY(area), null)) ? load<WindGrid | null>(STORE_KEY(area), null) : null) : null);
  const [grid, setGrid] = useState<WindGrid | null>(initial);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!area) { setGrid(null); return; }
    let stop = false;
    const have = initial();
    setGrid(have);
    setFailed(false);
    const fresh = memory.get(area);
    if (fresh && Date.now() - fresh.at < REFRESH_MS) return;
    setLoading(true);
    fetchGrid(area)
      .then((g) => { if (!stop) setGrid(g); })
      .catch(() => { if (!stop) setFailed(true); })
      .finally(() => { if (!stop) setLoading(false); });
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, attempt]);

  const retry = useCallback(() => { if (area) memory.delete(area); setAttempt((n) => n + 1); }, [area]);
  return { grid, loading, failed, retry };
}

/** Index of the forecast hour nearest to now (0 if the grid is all in the future). */
export function currentHourIndex(grid: WindGrid | null, now = Date.now()): number {
  if (!grid) return 0;
  let best = 0;
  grid.times.forEach((t, i) => { if (Math.abs(Date.parse(t) - now) < Math.abs(Date.parse(grid.times[best]) - now)) best = i; });
  return best;
}

/** Several areas' grids at once, for ranking sites across regions. Grids already loaded show straight away. */
export function useWindGrids(areas: string[]): { grids: Record<string, WindGrid | null>; loading: boolean; failed: boolean } {
  const key = [...new Set(areas)].sort().join(',');
  const stored = (a: string) => memory.get(a)?.grid ?? (isWindGrid(load(STORE_KEY(a), null)) ? load<WindGrid | null>(STORE_KEY(a), null) : null);
  const [grids, setGrids] = useState<Record<string, WindGrid | null>>({});
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const list = key ? key.split(',') : [];
    let stop = false;
    setGrids(Object.fromEntries(list.map((a) => [a, stored(a)])));
    setFailed(false);
    const stale = list.filter((a) => { const m = memory.get(a); return !m || Date.now() - m.at >= REFRESH_MS; });
    if (!stale.length) { setLoading(false); return; }
    setLoading(true);
    Promise.allSettled(stale.map((a) => fetchGrid(a).then((g) => { if (!stop) setGrids((prev) => ({ ...prev, [a]: g })); })))
      .then((r) => { if (!stop) { setFailed(r.some((x) => x.status === 'rejected')); setLoading(false); } });
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { grids, loading, failed };
}
