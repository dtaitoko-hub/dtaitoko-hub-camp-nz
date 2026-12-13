import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { hydrateSite } from '../../shared/normalise';
import { EMPTY_FILTERS, type FilterState } from '../../shared/filters';
import type { Alert, AlertsResponse, Site } from '../../shared/types';
import { newSpotId, type Spot } from '../../shared/spots';
import { distanceKm } from '../../shared/geo';
import { TOWNS } from './places';

/** The town in our list closest to a point, if one is within 60 km. */
function nearestTown(lat: number, lon: number): string | null {
  let best: { name: string; km: number } | null = null;
  for (const t of TOWNS) { const km = distanceKm(lat, lon, t.lat, t.lon); if (!best || km < best.km) best = { name: t.name, km }; }
  return best && best.km <= 60 ? best.name : null;
}

/* ---------- small storage helpers (storage can be blocked; the app must still work) ---------- */
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/* ---------- where the list is sorted from ---------- */
/** acc: how sure the phone or computer is of the spot, metres (computers without GPS guess from the internet connection) */
export interface Origin { lat: number; lon: number; label: string; source: 'gps' | 'place'; acc?: number }
type GpsState = 'idle' | 'asking' | 'denied' | 'unavailable';

interface AppState {
  sites: Site[] | null;
  sitesError: string | null;
  fetched: string | null;
  alerts: Record<string, Alert[]>;
  alertsAvailable: boolean | null;
  origin: Origin | null;
  gps: GpsState;
  useGps: () => void;
  setPlace: (o: Origin | null) => void;
  filters: FilterState;
  setFilters: (f: FilterState) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  /** how many list rows are showing, kept so coming back from a site page lands in the same spot */
  shown: number;
  setShown: (n: number) => void;
  /** home screen shows the list or the map */
  view: 'list' | 'map';
  setView: (v: 'list' | 'map') => void;
  /** spots marked on this phone, newest first */
  spots: Spot[];
  addSpot: (s: Omit<Spot, 'id'>) => Spot;
  updateSpot: (id: string, patch: Partial<Omit<Spot, 'id'>>) => void;
  removeSpot: (id: string) => void;
  /** a spot opened from someone else's link, shown on the map until saved or closed */
  sharedSpot: Spot | null;
  setSharedSpot: (s: Spot | null) => void;
  /** the spot whose card is open on the map; n changes each time so the map re-centres */
  spotFocus: { id: string; n: number } | null;
  focusSpot: (id: string | null) => void;
}

/** id used for a spot from a link that hasn't been saved */
export const SHARED_SPOT_ID = 'shared';

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [sitesError, setSitesError] = useState<string | null>(null);
  const [fetched, setFetched] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Record<string, Alert[]>>({});
  const [alertsAvailable, setAlertsAvailable] = useState<boolean | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(() => load<Origin | null>('origin', null));
  const [gps, setGps] = useState<GpsState>('idle');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shown, setShown] = useState(20);
  const [view, setView] = useState<'list' | 'map'>('map');
  const [spots, setSpots] = useState<Spot[]>(() => load<Spot[]>('spots', []));
  const [sharedSpot, setSharedSpot] = useState<Spot | null>(null);
  const [spotFocus, setSpotFocus] = useState<{ id: string; n: number } | null>(null);

  useEffect(() => {
    let stop = false;
    fetch('/api/sites')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { sites: Parameters<typeof hydrateSite>[0][]; fetched: string }) => {
        if (stop) return;
        setSites(d.sites.map(hydrateSite));
        setFetched(d.fetched);
      })
      .catch(() => !stop && setSitesError('Couldn’t load the campsite and hut list. Check your connection and try again.'));
    fetch('/api/alerts')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: AlertsResponse) => {
        if (stop) return;
        setAlerts(d.alerts);
        setAlertsAvailable(d.available);
      })
      .catch(() => !stop && setAlertsAvailable(false));
    return () => { stop = true; };
  }, []);

  const gpsAsked = useRef(false);
  const useGps = useCallback(() => {
    if (!('geolocation' in navigator)) { setGps('unavailable'); return; }
    setGps('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const near = nearestTown(p.coords.latitude, p.coords.longitude);
        const o: Origin = { lat: p.coords.latitude, lon: p.coords.longitude, label: near ? `your location, near ${near}` : 'your location', source: 'gps', acc: Math.round(p.coords.accuracy) };
        setOrigin(o);
        save('origin', o);
        save('gpsAsked', true);
        setGps('idle');
      },
      (err) => {
        save('gpsAsked', true);
        setGps(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: false, maximumAge: 10 * 60e3, timeout: 15e3 },
    );
  }, []);

  // Ask for location once: on the very first visit, or quietly refresh it if permission was already given.
  useEffect(() => {
    if (gpsAsked.current) return;
    gpsAsked.current = true;
    const asked = load('gpsAsked', false);
    if (!asked) { useGps(); return; }
    if (origin?.source === 'gps' && navigator.permissions) {
      navigator.permissions.query({ name: 'geolocation' }).then((s) => s.state === 'granted' && useGps()).catch(() => {});
    }
  }, [origin, useGps]);

  const setPlace = useCallback((o: Origin | null) => {
    setOrigin(o);
    save('origin', o);
  }, []);

  // Spots are saved straight away: marking has to work with no signal and survive the app being closed.
  const changeSpots = useCallback((f: (s: Spot[]) => Spot[]) => {
    setSpots((old) => {
      const next = f(old);
      save('spots', next);
      return next;
    });
  }, []);
  const addSpot = useCallback((s: Omit<Spot, 'id'>) => {
    const spot: Spot = { ...s, id: newSpotId() };
    changeSpots((old) => [spot, ...old]);
    return spot;
  }, [changeSpots]);
  const updateSpot = useCallback((id: string, patch: Partial<Omit<Spot, 'id'>>) => {
    changeSpots((old) => old.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, [changeSpots]);
  const removeSpot = useCallback((id: string) => {
    changeSpots((old) => old.filter((s) => s.id !== id));
    setSpotFocus((f) => (f?.id === id ? null : f));
  }, [changeSpots]);
  const focusSpot = useCallback((id: string | null) => {
    setSpotFocus(id ? { id, n: Date.now() } : null);
    if (id) setSelectedId(null);
  }, []);

  const value = useMemo<AppState>(
    () => ({
      sites, sitesError, fetched, alerts, alertsAvailable, origin, gps, useGps, setPlace, filters, setFilters, selectedId, setSelectedId, shown, setShown, view, setView,
      spots, addSpot, updateSpot, removeSpot, sharedSpot, setSharedSpot, spotFocus, focusSpot,
    }),
    [sites, sitesError, fetched, alerts, alertsAvailable, origin, gps, useGps, setPlace, filters, selectedId, shown, view, spots, addSpot, updateSpot, removeSpot, sharedSpot, spotFocus, focusSpot],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ---------- theme: auto / day / night ---------- */
export type ThemeMode = 'auto' | 'light' | 'dark';

export function useTheme(): [ThemeMode, (m: ThemeMode) => void, boolean] {
  const [mode, setMode] = useState<ThemeMode>(() => load<ThemeMode>('theme', 'auto'));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq?.addEventListener('change', on);
    return () => mq?.removeEventListener('change', on);
  }, []);
  useEffect(() => {
    if (mode === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = mode;
    save('theme', mode);
  }, [mode]);
  const dark = mode === 'dark' || (mode === 'auto' && systemDark);
  return [mode, setMode, dark];
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
}
