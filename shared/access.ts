// Herenga ā Nuku Public Access Areas: layer IDs and plain-language wording.

export const ACCESS_SERVICE =
  'https://services2.arcgis.com/b5ADKIcWivL5vNaV/ArcGIS/rest/services/Public_Access_Areas/FeatureServer';

export interface AccessLayer {
  id: number;
  group: string;
  /** large areas shown from zoom 10; narrow strips and paper roads from zoom 12 */
  tier: 'area' | 'fine';
  /** also drawn, simplified and big pieces only, on the zoomed-out whole-country view */
  overview?: boolean;
}

export const ACCESS_LAYERS: AccessLayer[] = [
  { id: 4, group: 'Conservation land', tier: 'area', overview: true },
  { id: 3, group: 'Reserve', tier: 'area', overview: true },
  { id: 5, group: 'Council park or reserve', tier: 'area', overview: true },
  { id: 6, group: 'Other public access', tier: 'area' },
  { id: 2, group: 'Easement or strip', tier: 'fine' },
  { id: 1, group: 'Legal road', tier: 'fine' },
];

/** Tile zoom used to fetch each tier, so tiles are shared between users and cache well. */
export const TIER_ZOOM = { area: 10, fine: 12, overview: 7 } as const;
export type AccessTier = keyof typeof TIER_ZOOM;
/** The zoomed-out overview is shown from this map zoom until the area tier takes over. */
export const OVERVIEW_MIN_ZOOM = 6;
/** Overview keeps pieces bigger than this (Shape__Area, web-mercator square metres: about 55 ha in NZ). */
export const OVERVIEW_MIN_AREA = 1000000;

const NOTES: Record<string, string> = {
  'Unformed Legal Road Parcel':
    'An unformed ("paper") road: a legal road that may not be built or marked on the ground. You can walk it, but it can be hard to find, and fences or gates may cross it. Leave gates as you find them.',
  'Road Parcel': 'Legal road. You can use it, but the land either side is usually private.',
  'Marginal Strip - Fixed': 'A marginal strip along water, managed by DOC. Strips created between April 1990 and June 2007 weren’t surveyed and may not show.',
  'Marginal Strip - Movable': 'A movable marginal strip: it moves with the water’s edge, so the shaded line is approximate.',
  'Esplanade Strip': 'An esplanade strip: public access along the water, but the land is still privately owned and conditions can apply.',
  'Esplanade Reserve': 'An esplanade reserve along water, owned by the council or the Crown.',
  'Walkway Easement': 'A walkway easement over private land. It can have conditions, such as closures for lambing, and may only allow walking.',
  'PAE Easement': 'A public access easement over private land. It can have conditions or seasonal closures.',
  'DOC Easement in Gross': 'An access easement held by DOC over private land. It can have conditions or seasonal closures.',
  'Access Strip': 'An access strip over private land. Conditions can apply.',
  'Public Right of Way': 'A public right of way over private land.',
  'Stewardship Area': 'Conservation land (stewardship area) managed by DOC.',
  'Other Park & Reserve': 'Council-owned land where the council allows public access. Local bylaws apply.',
};

/** Plain note for a public access type, or null when the type name says enough. */
export function noteFor(type: string): string | null {
  return NOTES[type] ?? null;
}

export const NOT_PUBLIC_MESSAGE =
  'This land isn’t shown as public access. Treat it as private: ask the landowner before you go on it.';

/** For taps that may be on the sea or a lake, where land access rules don't apply. */
export const NOT_PUBLIC_OR_WATER_MESSAGE =
  'Not shown as public land. If this is land, treat it as private and ask the landowner. If you’re on the sea or a lake, land access rules don’t apply.';

export const ACCESS_CAVEATS = [
  'Anything not shaded is treated as private land: ask the landowner.',
  'Marginal strips created between April 1990 and June 2007 weren’t surveyed and don’t show.',
  'Easements can have conditions or seasonal closures, such as lambing.',
  'The data is a guide, not a legal survey.',
];
