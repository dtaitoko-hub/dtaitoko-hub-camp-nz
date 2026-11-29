import type { Alert, Site } from './types.js';
import { distanceKm } from './geo.js';
import { closesSite } from './alerts.js';

export const FILTER_KEYS = [
  'campsites',
  'huts',
  'free',
  'bookable',
  'driveIn',
  'caravans',
  'dogs',
  'toilets',
  'drinkingWater',
  'power',
  'showers',
  'dumpStation',
  'openNow',
] as const;

export type FilterKey = (typeof FILTER_KEYS)[number];

export const FILTER_LABELS: Record<FilterKey, string> = {
  campsites: 'Campsites',
  huts: 'Huts',
  free: 'Free',
  bookable: 'Bookable',
  driveIn: 'Drive in (car or campervan)',
  caravans: 'Caravans',
  dogs: 'Dogs allowed',
  toilets: 'Toilets',
  drinkingWater: 'Treated drinking water',
  power: 'Power',
  showers: 'Showers',
  dumpStation: 'Dump station',
  openNow: 'Open now (no closures)',
};

export interface FilterState {
  ticks: Partial<Record<FilterKey, boolean>>;
  region: string | null;
  query: string;
}

export const EMPTY_FILTERS: FilterState = { ticks: {}, region: null, query: '' };

export function hasActiveFilters(f: FilterState): boolean {
  return Object.values(f.ticks).some(Boolean) || !!f.region || f.query.trim() !== '';
}

export function isClosedNow(site: Site, alerts?: Alert[]): boolean {
  return site.status === 'closed' || !!alerts?.some((a) => closesSite(a, site));
}

/** Normalise for searching: lower case, macrons and apostrophes removed. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'`]/g, '').toLowerCase();
}

function passes(site: Site, key: FilterKey, alerts?: Alert[]): boolean {
  const f = site.facilities;
  switch (key) {
    case 'campsites': return true; // handled together with huts below
    case 'huts': return true;
    case 'free': return site.free === true;
    case 'bookable': return site.bookable === true;
    case 'driveIn': return site.access.some((a) => a === 'Car' || a === 'Campervan' || a === 'Caravan');
    case 'caravans': return site.access.includes('Caravan');
    case 'dogs': return site.dogs === 'yes' || site.dogs === 'permit';
    case 'toilets': return f.toilets === true;
    case 'drinkingWater': return f.drinkingWater === true;
    case 'power': return f.power === true;
    case 'showers': return f.showers === true;
    case 'dumpStation': return f.dumpStation === true;
    case 'openNow': return !isClosedNow(site, alerts);
  }
}

/** Filters only ever narrow the list; with nothing ticked every site is returned. */
export function applyFilters(sites: Site[], state: FilterState, alerts: Record<string, Alert[]> = {}): Site[] {
  const ticked = FILTER_KEYS.filter((k) => state.ticks[k]);
  const q = fold(state.query.trim());
  const wantCamp = !!state.ticks.campsites;
  const wantHut = !!state.ticks.huts;
  return sites.filter((s) => {
    if (wantCamp !== wantHut) {
      if (wantCamp && s.kind === 'hut') return false;
      if (wantHut && s.kind !== 'hut') return false; // campsites includes council freedom spots
    }
    if (state.region && s.region !== state.region) return false;
    if (q && !fold(`${s.name} ${s.place ?? ''}`).includes(q)) return false;
    return ticked.every((k) => passes(s, k, alerts[s.id]));
  });
}

export interface SiteWithDistance {
  site: Site;
  km: number | null;
}

/** Nearest first when we know where the user is; otherwise by name. */
export function sortByDistance(sites: Site[], from: { lat: number; lon: number } | null): SiteWithDistance[] {
  const rows = sites.map((site) => ({ site, km: from ? distanceKm(from.lat, from.lon, site.lat, site.lon) : null }));
  return rows.sort((a, b) => (a.km != null && b.km != null ? a.km - b.km : a.site.name.localeCompare(b.site.name)));
}

export function regionsOf(sites: Site[]): string[] {
  return [...new Set(sites.map((s) => s.region).filter((r): r is string => !!r))].sort((a, b) => a.localeCompare(b));
}
