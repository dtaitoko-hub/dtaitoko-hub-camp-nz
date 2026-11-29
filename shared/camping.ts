// Plain answers to "Can I camp here?" and "Can I hunt here?" for a tapped point.
// Sources: DOC Freedom Camping Sites (where DOC bans or restricts freedom camping) and
// DOC Recreational Permit Hunting Areas. Both are DOC open data, CC BY 4.0.
// Council rules: the Freedom Camping Act 2011 as amended in 2023: on council land, freedom camping is limited
// to certified self-contained vehicles unless a council bylaw says otherwise; green warrants have been
// required for all vehicles since 7 June 2026.

import { councilFor } from './councils.js';

export const DOC_SERVICES = 'https://services1.arcgis.com/3JjYDyG3oajxU6HO/ArcGIS/rest/services';
export const DOC_FREEDOM_CAMPING = `${DOC_SERVICES}/DOC_FreedomCampingSites/FeatureServer/0`;
export const DOC_HUNTING = `${DOC_SERVICES}/DOC_Recreational_Hunting_Areas/FeatureServer/0`;
export const DOC_HUNTING_PAGE = 'https://www.doc.govt.nz/parks-and-recreation/things-to-do/hunting/';
export const DOC_FREEDOM_CAMPING_PAGE = 'https://www.doc.govt.nz/freedomcamping';

/** Map tile layer ids for DOC freedom camping areas (kept apart from Herenga ā Nuku's 1 to 6). */
export const FC_PROHIBITED = 90;
export const FC_RESTRICTED = 91;

export interface FreedomCampingRecord {
  Name?: string | null;
  Site_Category_Type?: string | null;
  Condition_1?: string | null;
  Condition_2?: string | null;
  Condition_3?: string | null;
  Condition_4?: string | null;
}

export interface HuntingRecord {
  HuntBlockName?: string | null;
  HuntStatus?: string | null;
  BlockType?: string | null;
  HuntingWebPage?: string | null;
}

export interface CampingAnswer {
  rule: 'prohibited' | 'restricted' | 'doc-land' | 'council-land' | 'ask';
  title: string;
  detail: string;
  conditions: string[];
  link: string | null;
}

export interface HuntingAnswer {
  status: 'permitted' | 'restricted' | 'prohibited' | 'none';
  title: string;
  detail: string;
  link: string | null;
}

/** What we know about the land at the point, from the public access lookup. */
export interface LandAtPoint {
  public: boolean;
  group?: string | null;
  managedBy?: string | null;
}

const sentence = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return t ? t[0].toUpperCase() + t.slice(1).replace(/[.;,]?$/, '.') : '';
};

/** DOC's condition fields, cleaned: no blanks, stray numbers or repeats. */
export function cleanConditions(r: FreedomCampingRecord): string[] {
  const out: string[] = [];
  for (const c of [r.Condition_1, r.Condition_2, r.Condition_3, r.Condition_4]) {
    if (!c || !c.trim() || /^\d+$/.test(c.trim())) continue;
    const s = sentence(c);
    if (!out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out;
}

export const isDocLand = (land: LandAtPoint) => land.public && /conservation/i.test(land.managedBy ?? '');
const isCouncilLand = (land: LandAtPoint) =>
  land.public && (/council/i.test(land.managedBy ?? '') || land.group === 'Legal road' || land.group === 'Council park or reserve');

export function campingAnswer(fc: FreedomCampingRecord | null, land: LandAtPoint): CampingAnswer {
  const name = fc?.Name?.trim() || null;
  if (fc && /prohibit/i.test(fc.Site_Category_Type ?? '')) {
    return {
      rule: 'prohibited',
      title: 'No freedom camping',
      detail: `DOC bans freedom camping${name ? ` at ${name}` : ' here'}. Use a campsite instead.`,
      conditions: [],
      link: DOC_FREEDOM_CAMPING_PAGE,
    };
  }
  if (fc && /restrict/i.test(fc.Site_Category_Type ?? '')) {
    return {
      rule: 'restricted',
      title: 'Freedom camping with conditions',
      detail: `DOC restricts freedom camping${name ? ` at ${name}` : ' here'}:`,
      conditions: cleanConditions(fc),
      link: DOC_FREEDOM_CAMPING_PAGE,
    };
  }
  if (isDocLand(land)) {
    return {
      rule: 'doc-land',
      title: 'Freedom camping usually allowed',
      detail:
        'You can freedom camp on most conservation land unless signs say otherwise. Leave no trace, take your rubbish, and use a toilet or bury waste well away from water.',
      conditions: [],
      link: DOC_FREEDOM_CAMPING_PAGE,
    };
  }
  if (isCouncilLand(land)) {
    const known = councilFor(land.managedBy);
    const council = known?.name ?? (/council/i.test(land.managedBy ?? '') ? land.managedBy : 'the local council');
    return {
      rule: 'council-land',
      title: 'Council rules apply',
      detail: `Freedom camping on council land and roads is for certified self-contained vehicles (green warrant) only, unless ${council}’s bylaw says otherwise. Many councils ban it in towns and at busy spots. Check ${council}’s freedom camping rules and signs.`
        + (known ? ` ${known.note}` : ''),
      conditions: [],
      link: known?.page ?? null,
    };
  }
  return {
    rule: 'ask',
    title: land.public ? 'Check before you camp' : 'Ask the landowner',
    detail: land.public
      ? 'Camping rules depend on who manages this land. Check signs or ask the land manager.'
      : 'Camping on private land needs the landowner’s permission.',
    conditions: [],
    link: null,
  };
}

export function huntingAnswer(h: HuntingRecord | null, land: LandAtPoint): HuntingAnswer | null {
  const block = h?.HuntBlockName?.trim() || null;
  const link = h?.HuntingWebPage?.trim() || DOC_HUNTING_PAGE;
  const status = (h?.HuntStatus ?? '').toLowerCase();
  const roar = /roar/i.test(h?.BlockType ?? '');
  if (h && status === 'permitted') {
    return {
      status: 'permitted',
      title: 'Hunting with a DOC permit',
      detail: `${block ? `${block}. ` : ''}Get a free DOC hunting permit before you go${roar ? '. This is a roar block: a ballot can apply in March and April' : ''}. Firearms rules and dog conditions apply.`,
      link,
    };
  }
  if (h && status === 'restricted') {
    return {
      status: 'restricted',
      title: 'Hunting restricted',
      detail: `${block ? `${block}. ` : ''}Hunting here has extra conditions, such as dates, access or species. Read the DOC page and get a permit first.`,
      link,
    };
  }
  if (h && status === 'prohibited') {
    return { status: 'prohibited', title: 'No hunting', detail: `${block ? `${block}. ` : ''}Recreational hunting isn’t allowed here.`, link };
  }
  if (isDocLand(land)) {
    return {
      status: 'none',
      title: 'No DOC hunting area here',
      detail: 'DOC doesn’t list this spot as a recreational hunting area. Don’t hunt here without checking with DOC.',
      link: DOC_HUNTING_PAGE,
    };
  }
  return null;
}
