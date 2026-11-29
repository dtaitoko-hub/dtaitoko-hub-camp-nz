// "Can I fish here?" from DOC open data (CC BY 4.0): marine reserves and the Taupō Fishery area.
// Customary fishing areas (mātaitai, taiāpure, rāhui) are MPI data that isn't openly licensed, so we link to MPI's rules.

import { DOC_SERVICES } from './camping.js';

export const DOC_MARINE_RESERVES = `${DOC_SERVICES}/DOC_Marine_Reserves/FeatureServer/0`;
export const DOC_TAUPO_FISHERY = `${DOC_SERVICES}/ADMIN_TONGATAUPO_FisheryArea_HFLr/FeatureServer/0`;

export const LINKS = {
  mpiRules: 'https://www.mpi.govt.nz/fishing-aquaculture/recreational-fishing/fishing-rules/',
  mpiApp: 'https://www.mpi.govt.nz/nzfishing-app',
  fishAndGame: 'https://fishandgame.org.nz/',
  docFishing: 'https://www.doc.govt.nz/parks-and-recreation/things-to-do/fishing/',
  docMarineReserves: 'https://www.doc.govt.nz/marinereserves',
} as const;

export interface FishingAnswer {
  status: 'no-fishing' | 'taupo' | 'rules';
  title: string;
  detail: string;
  links: { label: string; url: string }[];
}

export function fishingAnswer(marineReserve: string | null, inTaupoFishery: boolean): FishingAnswer {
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
    ],
  };
}
