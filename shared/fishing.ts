// "Can I fish here?" from DOC open data (CC BY 4.0): marine reserves and the Taupō Fishery area.
// Customary fishing areas (mātaitai, taiāpure, rāhui) are MPI data that isn't openly licensed, so we link to MPI's rules.

import { DOC_SERVICES } from './camping.js';

/** DOC's marine protections layer: marine reserves (incl. the 2025 Hauraki Gulf extensions) and Hauraki Gulf high protection areas. */
export const DOC_MARINE_PROTECTIONS = `${DOC_SERVICES}/DOC_Marine_Protections/FeatureServer/0`;
export const MARINE_RESERVE_SECTIONS = ['S3_MARINE_RESERVE', 'S13_MARINE_RESERVES_DECLARED'];
export const HIGH_PROTECTION_SECTION = 'S20_HIGH_PROTECTION_AREAS_DECLARED';
export const MARINE_WHERE = `Section IN ('${[...MARINE_RESERVE_SECTIONS, HIGH_PROTECTION_SECTION].join("','")}')`;
export const isHighProtection = (section: unknown) => section === HIGH_PROTECTION_SECTION;
export const DOC_TAUPO_FISHERY = `${DOC_SERVICES}/ADMIN_TONGATAUPO_FisheryArea_HFLr/FeatureServer/0`;

export const LINKS = {
  mpiRules: 'https://www.mpi.govt.nz/fishing-aquaculture/recreational-fishing/fishing-rules/',
  mpiApp: 'https://www.mpi.govt.nz/nzfishing-app',
  fishAndGame: 'https://fishandgame.org.nz/',
  docFishing: 'https://www.doc.govt.nz/parks-and-recreation/things-to-do/fishing/',
  docMarineReserves: 'https://www.doc.govt.nz/marinereserves',
  /** Canvasland's free fishing-conditions app: tides, marine forecast, bite times. */
  tightLines: 'https://tightlines.canvasland.co.nz',
} as const;

export interface FishingAnswer {
  status: 'no-fishing' | 'high-protection' | 'taupo' | 'rules';
  title: string;
  detail: string;
  links: { label: string; url: string }[];
}

export function fishingAnswer(marineReserve: string | null, inTaupoFishery: boolean, highProtectionArea: string | null = null): FishingAnswer {
  if (highProtectionArea && !marineReserve) {
    return {
      status: 'high-protection',
      title: 'Mostly not allowed (high protection area)',
      detail: `${highProtectionArea}. Under the Hauraki Gulf / Tīkapa Moana Marine Protection Act 2025, most fishing and taking of marine life isn’t allowed here. Check DOC for what is.`,
      links: [{ label: 'DOC marine protection', url: LINKS.docMarineReserves }],
    };
  }
  if (marineReserve) {
    return {
      status: 'no-fishing',
      title: 'Not allowed (marine reserve)',
      detail: `${marineReserve}. You can’t fish or take or disturb any marine life here.`,
      links: [{ label: 'DOC marine reserves', url: LINKS.docMarineReserves }],
    };
  }
  if (inTaupoFishery) {
    return {
      status: 'taupo',
      title: 'Taupō licence needed (Taupō Fishery)',
      detail: 'Trout fishing in the Taupō Fishery area needs a Taupō fishing licence from DOC, not a Fish & Game licence. Its own seasons, methods and bag limits apply.',
      links: [{ label: 'DOC fishing and Taupō licences', url: LINKS.docFishing }],
    };
  }
  return {
    status: 'rules',
    title: 'Licence and rules',
    detail: 'Trout and salmon in rivers and lakes need a Fish & Game licence. Sea fishing needs no licence, but MPI size and bag limits apply, and local customary areas (mātaitai, taiāpure, rāhui) can have their own rules.',
    links: [
      { label: 'Fish & Game', url: LINKS.fishAndGame },
      { label: 'MPI fishing rules', url: LINKS.mpiRules },
      { label: 'Tides and sea conditions (Tight Lines)', url: LINKS.tightLines },
    ],
  };
}
