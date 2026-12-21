import { describe, expect, it } from 'vitest';
import { applyFilters, EMPTY_FILTERS, fold, hasActiveFilters, sortByDistance, type FilterState } from './filters.js';
import type { Facilities, Site } from './types.js';

const noFac: Facilities = {
  toilets: null, drinkingWater: null, water: null, power: null, showers: null,
  dumpStation: null, cookingShelter: null, heating: null, mattresses: null,
};

function site(p: Partial<Site> & { id: string; name: string }): Site {
  return {
    kind: 'campsite', place: null, region: null, lat: -41, lon: 175, category: null, intro: null, docUrl: null,
    bookable: null, free: null, dogs: null, access: [], facilities: noFac, facilityList: [], status: 'open',
    bunks: null, poweredSites: null, unpoweredSites: null, ...p,
  };
}

const sites: Site[] = [
  site({ id: '1', name: 'Kiosk Creek Campsite', region: 'Fiordland', lat: -44.96, lon: 168.02, bookable: true, access: ['Campervan', 'Car', 'Caravan'], facilities: { ...noFac, toilets: true } }),
  site({ id: '2', name: 'Aranga Hut', kind: 'hut', region: 'Manawatu/Whanganui', lat: -39.63, lon: 176.25, free: true }),
  site({ id: '3', name: 'Ōtaki Forks Campsite', region: 'Wellington/Kapiti', lat: -40.87, lon: 175.23, dogs: 'permit', status: 'closed', facilities: { ...noFac, toilets: true, showers: true } }),
  site({ id: '4', name: 'Hawke’s Bay Hut', kind: 'hut', region: 'Hawke’s Bay', lat: -39.5, lon: 176.5, dogs: 'no' }),
];

const f = (p: Partial<FilterState>): FilterState => ({ ...EMPTY_FILTERS, ...p, ticks: { ...p.ticks } });

describe('applyFilters', () => {
  it('shows everything when nothing is set', () => {
    expect(applyFilters(sites, EMPTY_FILTERS)).toHaveLength(4);
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
  });
  it('narrows by type; ticking both types is the same as neither', () => {
    expect(applyFilters(sites, f({ ticks: { huts: true } })).map((s) => s.id)).toEqual(['2', '4']);
    expect(applyFilters(sites, f({ ticks: { huts: true, campsites: true } }))).toHaveLength(4);
  });
  it('combines ticks with AND', () => {
    expect(applyFilters(sites, f({ ticks: { toilets: true } })).map((s) => s.id)).toEqual(['1', '3']);
    expect(applyFilters(sites, f({ ticks: { toilets: true, showers: true } })).map((s) => s.id)).toEqual(['3']);
  });
  it('treats unknown facilities as not matching', () => {
    expect(applyFilters(sites, f({ ticks: { free: true } })).map((s) => s.id)).toEqual(['2']);
  });
  it('drive-in and caravan access', () => {
    expect(applyFilters(sites, f({ ticks: { driveIn: true } })).map((s) => s.id)).toEqual(['1']);
    expect(applyFilters(sites, f({ ticks: { caravans: true } })).map((s) => s.id)).toEqual(['1']);
  });
  it('dogs includes permit-only sites', () => {
    expect(applyFilters(sites, f({ ticks: { dogs: true } })).map((s) => s.id)).toEqual(['3']);
  });
  it('open now excludes DOC closed status and closure alerts', () => {
    const alerts = { '1': [{ heading: 'Kiosk Creek Campsite closed', detail: '', date: null, closure: true }] };
    expect(applyFilters(sites, f({ ticks: { openNow: true } }), alerts).map((s) => s.id)).toEqual(['2', '4']);
  });
  it('region and search, ignoring macrons and apostrophes', () => {
    expect(applyFilters(sites, f({ region: 'Fiordland' })).map((s) => s.id)).toEqual(['1']);
    expect(applyFilters(sites, f({ query: 'otaki' })).map((s) => s.id)).toEqual(['3']);
    expect(applyFilters(sites, f({ query: "hawkes" })).map((s) => s.id)).toEqual(['4']);
    expect(hasActiveFilters(f({ query: 'x' }))).toBe(true);
  });
});

describe('sortByDistance', () => {
  it('puts the nearest first', () => {
    const levin = { lat: -40.62, lon: 175.28 };
    expect(sortByDistance(sites, levin).map((r) => r.site.id)).toEqual(['3', '2', '4', '1']);
    expect(sortByDistance(sites, levin)[0].km).toBeLessThan(40);
  });
  it('sorts by name without a location', () => {
    const rows = sortByDistance(sites, null);
    expect(rows.map((r) => r.site.name)[0]).toBe('Aranga Hut');
    expect(rows[0].km).toBeNull();
  });
});

describe('fold', () => {
  it('removes macrons', () => expect(fold('Ōtaki Māori')).toBe('otaki maori'));
});

describe('council freedom camping spots', () => {
  it('count as campsites, are left out of huts, and are free unless the council charges', async () => {
    const { COUNCIL_SITES } = await import('./councils.js');
    const { applyFilters, EMPTY_FILTERS } = await import('./filters.js');
    const n = COUNCIL_SITES.length;
    const f = (ticks: Record<string, boolean>) => applyFilters(COUNCIL_SITES, { ...EMPTY_FILTERS, ticks });
    expect(f({ campsites: true })).toHaveLength(n);
    expect(f({ huts: true })).toHaveLength(0);
    // Putai Ngahere (paid in summer), Ashhurst Domain (campground) and Barnett Street (paid) aren't free
    expect(f({ free: true, driveIn: true }).map((s) => s.id)).not.toContain('council-pncc-ashhurst-domain');
    expect(f({ free: true, driveIn: true })).toHaveLength(n - 3);
  });
  it('have unique ids, sit in New Zealand and carry their rules', async () => {
    const { COUNCIL_SITES } = await import('./councils.js');
    expect(new Set(COUNCIL_SITES.map((s) => s.id)).size).toBe(COUNCIL_SITES.length);
    for (const s of COUNCIL_SITES) {
      expect(s.lat).toBeGreaterThan(-47.5); expect(s.lat).toBeLessThan(-34);
      expect(s.lon).toBeGreaterThan(166); expect(s.lon).toBeLessThan(179);
      expect(s.rules?.length).toBeGreaterThan(0);
      expect(s.docUrl).toMatch(/^https:\/\//);
    }
    expect(COUNCIL_SITES.find((s) => s.name === 'Londons Ford')).toMatchObject({ category: 'Manawatū District Council', free: true });
  });
});
