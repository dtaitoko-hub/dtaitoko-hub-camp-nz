import type { CampingAnswer, HuntingAnswer } from './camping.js';
import type { FishingAnswer } from './fishing.js';

// Shapes shared by the API server and the app.

/** freedom = a council-listed freedom camping spot (not DOC) */
export type SiteKind = 'campsite' | 'hut' | 'freedom';

/** yes = allowed (incl. on a leash), permit = only with a DOC permit, no = not allowed, null = not stated */
export type DogRule = 'yes' | 'permit' | 'no' | null;

/** open/closed comes from DOC's asset status; alerts can add a closure on top */
export type SiteStatus = 'open' | 'closed' | 'unknown';

export interface Facilities {
  toilets: boolean | null;
  /** treated tap water, safe to drink without boiling */
  drinkingWater: boolean | null;
  /** any water supply, including untreated (boil before use) */
  water: boolean | null;
  power: boolean | null;
  showers: boolean | null;
  dumpStation: boolean | null;
  cookingShelter: boolean | null;
  heating: boolean | null;
  mattresses: boolean | null;
}

export interface Site {
  /** DOC asset ID */
  id: string;
  kind: SiteKind;
  name: string;
  /** e.g. "Tararua Forest Park" */
  place: string | null;
  region: string | null;
  lat: number;
  lon: number;
  /** DOC category: campsites Great Walk/Serviced/Standard/Basic/Backcountry; huts Serviced/Standard/Basic/Bivvy etc. */
  category: string | null;
  intro: string | null;
  docUrl: string | null;
  bookable: boolean | null;
  /** worked out from DOC's category; null when the category doesn't say */
  free: boolean | null;
  dogs: DogRule;
  /** how you can get there: Car, Campervan, Caravan, Foot, Boat, Mountain bike, 4WD */
  access: string[];
  facilities: Facilities;
  /** facility wording as DOC gives it, for the site page */
  facilityList: string[];
  status: SiteStatus;
  bunks: number | null;
  poweredSites: number | null;
  unpoweredSites: number | null;
  /** council spots only: the council's rules for this spot, one per line */
  rules?: string[];
  /** council spots only: fees in the council's words, when there are any */
  feeNote?: string;
  /** council spots only: a council-run campground rather than a freedom camping spot */
  campground?: boolean;
}

export interface Alert {
  heading: string;
  detail: string;
  /** ISO date */
  date: string | null;
  closure: boolean;
}

export interface SitesResponse {
  sites: Site[];
  /** ISO timestamp when we fetched from DOC */
  fetched: string;
  /** what the data came from, shown on the Credits page */
  source: string;
}

export interface AlertsResponse {
  /** keyed by site id */
  alerts: Record<string, Alert[]>;
  fetched: string;
  /** false when the DOC API key isn't set yet */
  available: boolean;
}

export interface WeatherDay {
  /** YYYY-MM-DD in NZ time */
  date: string;
  tempMin: number | null;
  tempMax: number | null;
  /** mm */
  rain: number | null;
  /** km/h, highest mean wind during the day */
  windMax: number | null;
  /** degrees the wind comes from, at the time of windMax */
  windDir: number | null;
  /** km/h; null when the source has no gust data */
  gustMax: number | null;
  symbol: string | null;
  sunrise: string | null;
  sunset: string | null;
  /** cloud cover %, one per NZ hour (0 to 23); missing from answers cached before it was added */
  cloud?: (number | null)[];
}

export interface WeatherResponse {
  days: WeatherDay[];
  updated: string | null;
}

export type AccessAnswer = (
  | { public: true; type: string; group: string; name: string | null; managedBy: string | null; note: string | null; nearby: boolean }
  | { public: false }
) & { camping: CampingAnswer; hunting: HuntingAnswer | null; fishing?: FishingAnswer };
