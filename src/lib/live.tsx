import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { load, save, SHARED_SPOT_ID, useApp } from './store';
import type { LiveView } from '../../shared/live';

/* ======================================================================
   Live location, both sides:
   - sharing: while on, the phone sends its position every 30 s or so (or when it moves 25 m),
     and keeps the screen awake. A web app can't send from the background, so it says so.
   - watching: opening someone's live link shows them on the map as a pin that moves.
   ====================================================================== */

interface Session { id: string; key: string; name: string; expires: string }

interface LiveState {
  /** null until we've asked the server whether live sharing is switched on */
  available: boolean | null;
  sharing: Session | null;
  /** when the last position got through, and any problem */
  lastSent: string | null;
  problem: string;
  start: (name: string, hours: number) => Promise<Session>;
  stop: () => Promise<void>;
  /** someone else's live share shown on the map */
  watching: { id: string; view: LiveView | null; ended: boolean; problem: string } | null;
  watch: (id: string | null) => void;
}

const Ctx = createContext<LiveState | null>(null);
export function useLive(): LiveState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLive outside LiveProvider');
  return v;
}

export const livePath = (id: string) => `/live/${id}`;

const SEND_EVERY_MS = 30e3;
const SEND_IF_MOVED_M = 25;
const WATCH_EVERY_MS = 20e3;

async function post(body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> }> {
  const r = await fetch('/api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(a.lat - b.lat, (a.lon - b.lon) * k) * 111_320;
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const { setSharedSpot, sharedSpot } = useApp();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [sharing, setSharing] = useState<Session | null>(() => {
    const s = load<Session | null>('liveShare', null);
    return s && new Date(s.expires).getTime() > Date.now() ? s : null;
  });
  const [lastSent, setLastSent] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [watching, setWatching] = useState<LiveState['watching']>(null);

  useEffect(() => {
    fetch('/api/live').then((r) => r.json()).then((d: { available?: boolean }) => setAvailable(!!d.available)).catch(() => setAvailable(null));
  }, []);
  useEffect(() => { save('liveShare', sharing); }, [sharing]);

  /* ---------- sharing ---------- */
  const latest = useRef<{ lat: number; lon: number; acc: number } | null>(null);
  const sent = useRef<{ lat: number; lon: number; t: number } | null>(null);
  const sending = useRef(false);

  const send = useCallback(async (s: Session, force = false) => {
    const p = latest.current;
    if (!p || sending.current) return;
    const last = sent.current;
    if (!force && last && Date.now() - last.t < SEND_EVERY_MS && metres(last, p) < SEND_IF_MOVED_M) return;
    if (!force && last && Date.now() - last.t < 12e3) return;
    if (!navigator.onLine) { setProblem('No signal: your position will be sent when you’re back in coverage.'); return; }
    sending.current = true;
    try {
      const r = await post({ action: 'update', id: s.id, key: s.key, ...p });
      if (r.status === 404 || r.status === 403) { setSharing(null); setProblem('Live sharing has ended.'); return; }
      if (r.status !== 200) throw new Error(String(r.data.error ?? r.status));
      sent.current = { ...p, t: Date.now() };
      setLastSent(new Date().toISOString());
      setProblem('');
    } catch {
      setProblem('Couldn’t send your position. Trying again…');
    } finally {
      sending.current = false;
    }
  }, []);

  useEffect(() => {
    if (!sharing) return;
    if (!('geolocation' in navigator)) { setProblem('Location isn’t available on this device.'); return; }
    const watchId = navigator.geolocation.watchPosition(
      (p) => { latest.current = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }; send(sharing); },
      (e) => setProblem(e.code === e.PERMISSION_DENIED ? 'Location is turned off for this site, so your position can’t be sent.' : 'Waiting for a GPS fix…'),
      { enableHighAccuracy: true, maximumAge: 15e3, timeout: 60e3 },
    );
    // Also send on a timer, so viewers see "updated just now" while you're parked.
    const timer = setInterval(() => {
      if (new Date(sharing.expires).getTime() < Date.now()) { setSharing(null); setProblem('Live sharing has ended.'); return; }
      send(sharing);
    }, SEND_EVERY_MS);
    const back = () => send(sharing, true);
    window.addEventListener('online', back);
    document.addEventListener('visibilitychange', back);
    // Keep the screen on: phones stop web pages (and their GPS) when the screen locks.
    let lock: WakeLockSentinel | null = null;
    const wake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {}); };
    wake();
    document.addEventListener('visibilitychange', wake);
    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      window.removeEventListener('online', back);
      document.removeEventListener('visibilitychange', back);
      document.removeEventListener('visibilitychange', wake);
      lock?.release().catch(() => {});
    };
  }, [sharing, send]);

  const start = useCallback(async (name: string, hours: number) => {
    const fix = await new Promise<GeolocationPosition>((res, rej) =>
      navigator.geolocation.getCurrentPosition(res, () => rej(new Error('Couldn’t get a GPS fix. Check location is on and try again.')), { enableHighAccuracy: true, maximumAge: 30e3, timeout: 20e3 }));
    const p = { lat: fix.coords.latitude, lon: fix.coords.longitude, acc: fix.coords.accuracy };
    let r: Awaited<ReturnType<typeof post>>;
    try {
      r = await post({ action: 'start', name, hours, ...p });
    } catch {
      throw new Error('Live sharing needs signal to start. Try again when you have coverage.');
    }
    if (r.status === 503) { setAvailable(false); throw new Error('Live location isn’t switched on for this app yet.'); }
    if (r.status !== 200) throw new Error(String(r.data.error ?? 'Couldn’t start live sharing.'));
    const s: Session = { id: String(r.data.id), key: String(r.data.key), expires: String(r.data.expires), name };
    latest.current = p;
    sent.current = { ...p, t: Date.now() };
    setLastSent(new Date().toISOString());
    setProblem('');
    setSharing(s);
    return s;
  }, []);

  const stop = useCallback(async () => {
    const s = sharing;
    setSharing(null);
    setLastSent(null);
    setProblem('');
    if (s) await post({ action: 'stop', id: s.id, key: s.key }).catch(() => {});
  }, [sharing]);

  /* ---------- watching someone else ---------- */
  const watchId = watching?.id ?? null;
  useEffect(() => {
    if (!watchId) return;
    let stopped = false;
    const poll = async () => {
      try {
        const r = await fetch(`/api/live?id=${encodeURIComponent(watchId)}`, { cache: 'no-store' });
        const d = (await r.json()) as { live?: LiveView; error?: string };
        if (stopped) return;
        if (r.status === 404) { setWatching((w) => (w && w.id === watchId ? { ...w, ended: true, problem: '' } : w)); return; }
        if (!r.ok || !d.live) throw new Error(d.error ?? String(r.status));
        const v = d.live;
        setWatching((w) => (w && w.id === watchId ? { ...w, view: v, ended: false, problem: '' } : w));
        setSharedSpot({ id: SHARED_SPOT_ID, lat: v.lat, lon: v.lon, acc: v.acc ?? undefined, name: v.name, note: '', at: v.at });
      } catch (e) {
        if (!stopped) setWatching((w) => (w && w.id === watchId ? { ...w, problem: navigator.onLine ? (e as Error).message : 'You’re offline: showing the last position we got.' } : w));
      }
    };
    poll();
    const t = setInterval(poll, WATCH_EVERY_MS);
    const vis = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', vis);
    return () => { stopped = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [watchId, setSharedSpot]);

  // Closing the live pin stops watching.
  useEffect(() => { if (watchId && !sharedSpot && watching?.view) setWatching(null); }, [sharedSpot, watchId, watching?.view]);

  const watch = useCallback((id: string | null) => setWatching(id ? { id, view: null, ended: false, problem: '' } : null), []);

  const value = useMemo<LiveState>(
    () => ({ available, sharing, lastSent, problem, start, stop, watching, watch }),
    [available, sharing, lastSent, problem, start, stop, watching, watch],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
