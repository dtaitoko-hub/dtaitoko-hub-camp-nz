// Turn DOC's ArcGIS records into our Site shape.
//
// Two DOC layers are combined (see docs/data-sources.md):
//  - "open data" layers: current (weekly), give location, type and open/closed status
//  - older "DOC Campsites"/"DOC Huts" layers: full facility lists, region, DOC link, bookable
// The open data decides which sites exist; the older layer fills in details where the asset ID matches.

import type { DogRule, Facilities, Site, SiteKind, SiteStatus } from './types.js';
import { distanceKm } from './geo.js';

export interface ArcFeature<A> {
  attributes: A;
  geometry?: { x: number; y: number } | null;
}

/** Record from the older DOC_Campsites / DOC_Huts layers (huts have a subset of these fields). */
export interface DetailRecord {
  name: string;
  place?: string | null;
  region?: string | null;
  introduction?: string | null;
  campsiteCategory?: string | null;
  numberOfPoweredSites?: number | null;
  numberOfUnpoweredSites?: number | null;
  bookable?: string | null;
  free?: string | null;
  facilities?: string | null;
  dogsAllowed?: string | null;
  access?: string | null;
  staticLink?: string | null;
  assetId: number;
}

/** Record from the DOC_Campsites_Open_Data / DOC_Huts_Open_Data layers. */
export interface OpenRecord {
  TechObjectName: string;
  ObjectType?: string | null;
  SubObjectType?: string | null;
  SortField: number; // the DOC asset ID
  [k: string]: unknown; // CharNameN / CharValueN pairs
}

/** Collect the CharNameN/CharValueN pairs into a map. */
export function charValues(r: OpenRecord): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 1; i <= 20; i++) {
    const k = r[`CharName${i}`];
    const v = r[`CharValue${i}`];
    if (typeof k === 'string' && typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}

/** Split DOC's comma list, rejoining the parts that belong together ("Water from tap - not treated, boil before use"). */
export function splitFacilityList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    if (/^(boil before use|suitable for drinking)$/i.test(p) && out.length) {
      out[out.length - 1] += `, ${p}`;
    } else if (p.length > 1) {
      out.push(p);
    }
  }
  return out;
}

export function mapFacilities(list: string[], poweredSites?: number | null): Facilities {
  const has = (re: RegExp) => list.some((f) => re.test(f));
  const known = list.length > 0;
  const yesNo = (v: boolean) => (known ? v : null);
  return {
    toilets: yesNo(has(/^toilets/i)),
    drinkingWater: yesNo(has(/treated, suitable for drinking/i) || (has(/water from tap - treated/i) && !has(/not treated/i))),
    water: yesNo(has(/^water/i)),
    power: known || poweredSites != null ? has(/^powered sites/i) || (poweredSites ?? 0) > 0 : null,
    showers: yesNo(has(/^shower/i)),
    dumpStation: yesNo(has(/dump station/i)),
    cookingShelter: yesNo(has(/shelter for cooking|cooking/i)),
    heating: yesNo(has(/^heating/i)),
    mattresses: yesNo(has(/^mattresses/i)),
  };
}

export function parseDogs(raw: string | null | undefined): DogRule {
  if (!raw) return null;
  const t = raw.replace(/<[^>]*>?/g, ' ').trim().toLowerCase();
  if (!t || t.startsWith('not applicable')) return null;
  if (t.startsWith('no dogs')) return 'no';
  if (t.includes('permit')) return 'permit';
  if (t.startsWith('dogs allowed') || t.includes('leash') || t.includes('lead')) return 'yes';
  return null;
}

export function parseStatus(raw: string | null | undefined): SiteStatus {
  if (!raw) return 'unknown';
  const t = raw.toUpperCase();
  if (t.startsWith('OPEN')) return 'open';
  if (t.startsWith('CLSD') || t.startsWith('CLOSED')) return 'closed';
  return 'unknown';
}

/** Tidy DOC's category wording: "Standard Hut" -> "Standard", drops internal codes like "BUIIN-BUIN". */
export function tidyCategory(raw: string | null | undefined): string | null {
  if (!raw || /^[A-Z]{3,}-[A-Z]{3,}$/.test(raw)) return null;
  return raw.replace(/ Hut$/, '').trim() || null;
}

/**
 * Free or not, from DOC's published fee categories:
 * campsites: Basic = free; Standard, Serviced, Great Walk = fee; Backcountry varies.
 * huts: Basic/Bivvy = free; Standard, Serviced, Serviced-Alpine, Great Walk = fee.
 */
export function freeFromCategory(kind: SiteKind, category: string | null, explicit?: string | null): boolean | null {
  if (explicit === 'Yes') return true;
  if (explicit === 'No') return false;
  if (!category) return null;
  const c = category.toLowerCase();
  if (kind === 'campsite') {
    if (c === 'basic') return true;
    if (c === 'standard' || c === 'serviced' || c === 'great walk') return false;
    return null;
  }
  if (c.startsWith('basic') || c.includes('bivvy')) return true;
  if (c.startsWith('standard') || c.startsWith('serviced') || c === 'great walk') return false;
  return null;
}

function yesNo(raw: string | null | undefined): boolean | null {
  if (raw === 'Yes') return true;
  if (raw === 'No') return false;
  return null;
}

function splitAccess(raw: string | null | undefined): string[] {
  return (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function firstInt(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const m = raw?.match(/\d+/);
  return m ? Number(m[0]) : null;
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Build our site list from the four DOC layers. */
export function buildSites(input: {
  campOpen: ArcFeature<OpenRecord>[];
  hutOpen: ArcFeature<OpenRecord>[];
  campDetail: ArcFeature<DetailRecord>[];
  hutDetail: ArcFeature<DetailRecord>[];
}): Site[] {
  const sites: Site[] = [];
  for (const [kind, open, detail] of [
    ['campsite', input.campOpen, input.campDetail],
    ['hut', input.hutOpen, input.hutDetail],
  ] as const) {
    const byId = new Map<number, DetailRecord>();
    for (const f of detail) if (!byId.has(f.attributes.assetId)) byId.set(f.attributes.assetId, f.attributes);
    const seen = new Set<number>();
    for (const f of open) {
      const o = f.attributes;
      if (!f.geometry || seen.has(o.SortField)) continue;
      seen.add(o.SortField);
      const c = charValues(o);
      if (c.PUBLIC_USE && c.PUBLIC_USE !== 'Yes') continue;
      const d = byId.get(o.SortField);
      const category = tidyCategory(d?.campsiteCategory) ?? tidyCategory(c.WEB_CATEGORY_CAMP) ?? tidyCategory(o.SubObjectType);
      const facilityList = d ? splitFacilityList(d.facilities) : [];
      const powered = d?.numberOfPoweredSites ?? firstInt(c.WEB_NUM_SITES_POWER);
      sites.push({
        id: String(o.SortField),
        kind,
        name: (d?.name ?? o.TechObjectName).trim(),
        place: d?.place ?? null,
        region: d?.region ?? null,
        lat: round(f.geometry.y),
        lon: round(f.geometry.x),
        category,
        intro: d?.introduction?.trim() || null,
        docUrl: d?.staticLink ?? null,
        bookable: yesNo(d?.bookable),
        free: freeFromCategory(kind, category, d?.free),
        dogs: parseDogs(d?.dogsAllowed ?? c.WEB_DOGS_ALLOWED),
        access: splitAccess(d?.access),
        facilities: mapFacilities(facilityList, powered),
        facilityList,
        status: parseStatus(c.USER_STATUS),
        bunks: kind === 'hut' ? firstInt(c.WEB_HUT_BUNKS) : null,
        poweredSites: kind === 'campsite' ? powered : null,
        unpoweredSites: kind === 'campsite' ? (d?.numberOfUnpoweredSites ?? firstInt(c.WEB_NUM_SITES_NON_POWER)) : null,
      });
    }
  }
  fillMissingRegions(sites);
  return sites.sort((a, b) => a.name.localeCompare(b.name));
}

/** Sites only in the open data have no region: borrow it from the nearest site that has one. */
export function fillMissingRegions(sites: Site[]): void {
  const withRegion = sites.filter((s) => s.region);
  for (const s of sites) {
    if (s.region || !withRegion.length) continue;
    let best = withRegion[0];
    let bestD = Infinity;
    for (const r of withRegion) {
      const d = distanceKm(s.lat, s.lon, r.lat, r.lon);
      if (d < bestD) { bestD = d; best = r; }
    }
    s.region = best.region;
  }
}

const EMPTY_FACILITIES: Facilities = {
  toilets: null, drinkingWater: null, water: null, power: null, showers: null,
  dumpStation: null, cookingShelter: null, heating: null, mattresses: null,
};

/**
 * Wire format: drop nulls, empty lists and false facilities to keep the download small.
 * Facility "false" and "null" both become absent, so hydrateSite treats a missing facility as false
 * when DOC listed any facilities for the site, and unknown when it listed none.
 */
export function compactJson(value: unknown): string {
  const facilityKeys = new Set(Object.keys(EMPTY_FACILITIES));
  return JSON.stringify(value, (k, v) =>
    v === null || (Array.isArray(v) && v.length === 0) || (v === false && facilityKeys.has(k)) ? undefined : v,
  );
}

export function hydrateSite(raw: Partial<Site> & Pick<Site, 'id' | 'kind' | 'name' | 'lat' | 'lon'>): Site {
  const facilityList = raw.facilityList ?? [];
  const known = facilityList.length > 0;
  const facilities = { ...EMPTY_FACILITIES };
  for (const k of Object.keys(facilities) as (keyof Facilities)[]) {
    const v = raw.facilities?.[k];
    facilities[k] = v === true ? true : known ? false : null;
  }
  if (!known && raw.facilities?.power === true) facilities.power = true;
  return {
    place: null, region: null, category: null, intro: null, docUrl: null,
    bookable: null, free: null, dogs: null, access: [], status: 'unknown',
    bunks: null, poweredSites: null, unpoweredSites: null,
    ...raw,
    facilities,
    facilityList,
  };
}
