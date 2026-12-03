// One place to change the app's name and outside links.

export const APP_NAME = 'Camp NZ';

export const LINKS = {
  canvasland: 'https://www.canvasland.co.nz',
  docAlerts: 'https://www.doc.govt.nz/parks-and-recreation/know-before-you-go/alerts/',
  docBookings: 'https://bookings.doc.govt.nz/',
  rankers: 'https://rankers.co.nz/',
  herengaANuku: 'https://www.herengaanuku.govt.nz/',
  accessMap: 'https://www.herengaanuku.govt.nz/maps',
  /** NZ's official outdoor intentions service (Outdoors Intentions form) and the Outdoor Safety Code */
  adventureSmart: 'https://www.adventuresmart.nz/',
} as const;

/** LINZ Basemaps key: public by design (it goes in tile URLs). Without one we fall back to OpenStreetMap for development. */
export const LINZ_API_KEY: string = import.meta.env.VITE_LINZ_API_KEY ?? '';
