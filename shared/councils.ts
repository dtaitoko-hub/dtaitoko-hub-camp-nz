import type { Site } from './types.js';
import { hydrateSite } from './normalise.js';

// Council freedom camping: spots councils list themselves, plus per-council notes for the tap answer.
// Coordinates and pages checked 29 November 2026. Councils don't state a licence for these yet,
// so the list is short and each spot links back to the council's own page for the rules.

export interface CouncilInfo {
  /** matched against the land manager's name, e.g. "Taupo District Council" */
  match: RegExp;
  name: string;
  page: string;
  /** what we know about this council's rules, shown in the tap answer */
  note: string;
}

export const COUNCILS: CouncilInfo[] = [
  {
    match: /taup/i,
    name: 'Taupō District Council',
    page: 'https://www.taupodc.govt.nz/recreation/freedom-camping',
    note: 'Taupō District Council lists three council freedom camping spots (Mangakino, Whakamaru and Hipapatua/Reids Farm) and bans it in most other places. They’re on the map.',
  },
  {
    match: /rangit[iī]kei/i,
    name: 'Rangitīkei District Council',
    page: 'https://www.rangitikei.govt.nz',
    note: 'Rangitīkei District Council has no freedom camping bylaw, so certified self-contained vehicles can generally stay on council land. Follow any local signs.',
  },
  {
    match: /ruapehu/i,
    name: 'Ruapehu District Council',
    page: 'https://www.ruapehudc.govt.nz',
    note: 'We haven’t been able to confirm Ruapehu District Council’s freedom camping spots yet. Check the council’s website or i-SITE before you stay.',
  },
];

export function councilFor(managedBy: string | null | undefined): CouncilInfo | null {
  if (!managedBy) return null;
  return COUNCILS.find((c) => c.match.test(managedBy)) ?? null;
}

const TAUPO = COUNCILS[0];

const spot = (id: string, name: string, place: string, lat: number, lon: number): Site =>
  hydrateSite({
    id: `council-${id}`,
    kind: 'freedom',
    name,
    place,
    region: 'Waikato',
    lat,
    lon,
    category: TAUPO.name,
    intro: null,
    docUrl: TAUPO.page,
    bookable: false,
    free: true,
    access: ['Car', 'Campervan'],
  });

/** Spots the council lists itself. Source: Taupō District Council public map data. */
export const COUNCIL_SITES: Site[] = [
  spot('taupo-mangakino', 'Mangakino Recreation Reserve', 'Lake Road, Mangakino', -38.36577, 175.78002),
  spot('taupo-whakamaru', 'Whakamaru Recreation Reserve', 'Pokuru Road North, Whakamaru', -38.43967, 175.82511),
  spot('taupo-hipapatua', 'Hipapatua Recreation Reserve (Reids Farm)', 'Huka Falls Road, Taupō', -38.6624, 176.08034),
];
