// Towns for "sort from a place" when the user doesn't share their location.
// Coordinates are town centres, to two decimals (about 1 km), which is plenty for "nearest first".

import { NZ_TOWNS } from './nz-towns';
import { fold } from '../../shared/filters';
import { distanceKm } from '../../shared/geo';

export interface Place { name: string; lat: number; lon: number }

export const TOWNS: Place[] = [
  { name: 'Kaitaia', lat: -35.11, lon: 173.26 },
  { name: 'Kerikeri', lat: -35.23, lon: 173.95 },
  { name: 'Paihia', lat: -35.28, lon: 174.09 },
  { name: 'Whangārei', lat: -35.73, lon: 174.32 },
  { name: 'Dargaville', lat: -35.94, lon: 173.87 },
  { name: 'Warkworth', lat: -36.4, lon: 174.66 },
  { name: 'Auckland', lat: -36.85, lon: 174.76 },
  { name: 'Pukekohe', lat: -37.2, lon: 174.9 },
  { name: 'Thames', lat: -37.14, lon: 175.54 },
  { name: 'Coromandel', lat: -36.76, lon: 175.5 },
  { name: 'Whitianga', lat: -36.83, lon: 175.7 },
  { name: 'Whangamatā', lat: -37.21, lon: 175.87 },
  { name: 'Waihi', lat: -37.39, lon: 175.84 },
  { name: 'Hamilton', lat: -37.79, lon: 175.28 },
  { name: 'Raglan', lat: -37.8, lon: 174.87 },
  { name: 'Cambridge', lat: -37.89, lon: 175.47 },
  { name: 'Matamata', lat: -37.81, lon: 175.77 },
  { name: 'Te Awamutu', lat: -38.01, lon: 175.32 },
  { name: 'Ōtorohanga', lat: -38.19, lon: 175.21 },
  { name: 'Te Kūiti', lat: -38.33, lon: 175.17 },
  { name: 'Tauranga', lat: -37.69, lon: 176.17 },
  { name: 'Whakatāne', lat: -37.95, lon: 176.99 },
  { name: 'Ōpōtiki', lat: -38.01, lon: 177.29 },
  { name: 'Rotorua', lat: -38.14, lon: 176.25 },
  { name: 'Taupō', lat: -38.69, lon: 176.07 },
  { name: 'Tūrangi', lat: -38.99, lon: 175.81 },
  { name: 'Taumarunui', lat: -38.88, lon: 175.26 },
  { name: 'National Park', lat: -39.18, lon: 175.4 },
  { name: 'Ohakune', lat: -39.42, lon: 175.4 },
  { name: 'Waiouru', lat: -39.48, lon: 175.67 },
  { name: 'Gisborne', lat: -38.66, lon: 178.02 },
  { name: 'Wairoa', lat: -39.04, lon: 177.42 },
  { name: 'Napier', lat: -39.49, lon: 176.91 },
  { name: 'Hastings', lat: -39.64, lon: 176.84 },
  { name: 'Waipukurau', lat: -39.99, lon: 176.56 },
  { name: 'Dannevirke', lat: -40.21, lon: 176.1 },
  { name: 'New Plymouth', lat: -39.06, lon: 174.08 },
  { name: 'Stratford', lat: -39.34, lon: 174.28 },
  { name: 'Hāwera', lat: -39.59, lon: 174.28 },
  { name: 'Whanganui', lat: -39.93, lon: 175.05 },
  { name: 'Taihape', lat: -39.68, lon: 175.8 },
  { name: 'Feilding', lat: -40.22, lon: 175.57 },
  { name: 'Palmerston North', lat: -40.35, lon: 175.61 },
  { name: 'Levin', lat: -40.62, lon: 175.28 },
  { name: 'Ōtaki', lat: -40.76, lon: 175.15 },
  { name: 'Paraparaumu', lat: -40.91, lon: 175.01 },
  { name: 'Masterton', lat: -40.95, lon: 175.66 },
  { name: 'Martinborough', lat: -41.22, lon: 175.46 },
  { name: 'Upper Hutt', lat: -41.12, lon: 175.07 },
  { name: 'Wellington', lat: -41.29, lon: 174.78 },
  { name: 'Picton', lat: -41.29, lon: 174.0 },
  { name: 'Blenheim', lat: -41.51, lon: 173.96 },
  { name: 'Havelock', lat: -41.28, lon: 173.77 },
  { name: 'Nelson', lat: -41.27, lon: 173.28 },
  { name: 'Motueka', lat: -41.11, lon: 173.01 },
  { name: 'Tākaka', lat: -40.85, lon: 172.81 },
  { name: 'Murchison', lat: -41.8, lon: 172.33 },
  { name: 'St Arnaud', lat: -41.8, lon: 172.85 },
  { name: 'Westport', lat: -41.75, lon: 171.6 },
  { name: 'Greymouth', lat: -42.45, lon: 171.21 },
  { name: 'Hokitika', lat: -42.72, lon: 170.97 },
  { name: 'Franz Josef', lat: -43.39, lon: 170.18 },
  { name: 'Haast', lat: -43.88, lon: 169.04 },
  { name: 'Kaikōura', lat: -42.4, lon: 173.68 },
  { name: 'Hanmer Springs', lat: -42.52, lon: 172.83 },
  { name: 'Arthur’s Pass', lat: -42.94, lon: 171.56 },
  { name: 'Christchurch', lat: -43.53, lon: 172.64 },
  { name: 'Akaroa', lat: -43.8, lon: 172.97 },
  { name: 'Ashburton', lat: -43.9, lon: 171.75 },
  { name: 'Geraldine', lat: -44.09, lon: 171.24 },
  { name: 'Timaru', lat: -44.4, lon: 171.25 },
  { name: 'Fairlie', lat: -44.1, lon: 170.83 },
  { name: 'Tekapo', lat: -44.0, lon: 170.48 },
  { name: 'Twizel', lat: -44.26, lon: 170.1 },
  { name: 'Aoraki/Mount Cook Village', lat: -43.74, lon: 170.1 },
  { name: 'Ōamaru', lat: -45.1, lon: 170.97 },
  { name: 'Wānaka', lat: -44.7, lon: 169.13 },
  { name: 'Queenstown', lat: -45.03, lon: 168.66 },
  { name: 'Glenorchy', lat: -44.85, lon: 168.39 },
  { name: 'Cromwell', lat: -45.04, lon: 169.2 },
  { name: 'Alexandra', lat: -45.25, lon: 169.39 },
  { name: 'Ranfurly', lat: -45.13, lon: 170.1 },
  { name: 'Dunedin', lat: -45.87, lon: 170.5 },
  { name: 'Balclutha', lat: -46.24, lon: 169.74 },
  { name: 'Owaka', lat: -46.45, lon: 169.66 },
  { name: 'Gore', lat: -46.1, lon: 168.94 },
  { name: 'Te Anau', lat: -45.41, lon: 167.72 },
  { name: 'Invercargill', lat: -46.41, lon: 168.35 },
  { name: 'Bluff', lat: -46.6, lon: 168.33 },
  { name: 'Oban (Stewart Island)', lat: -46.9, lon: 168.13 },
];

/* ---------- search over every NZ town, not just the list above ---------- */

export interface PlaceMatch extends Place { region?: string }

let all: (PlaceMatch & { key: string })[] | null = null;
function allPlaces() {
  if (all) return all;
  const ours = TOWNS.map((t) => ({ ...t, key: fold(t.name) }));
  // GeoNames spells without macrons; skip its copy of a town we already have.
  const more = NZ_TOWNS
    .map(([name, lat, lon, region]) => ({ name, lat, lon, region: region || undefined, key: fold(name) }))
    .filter((g) => !ours.some((t) => t.key === g.key && distanceKm(t.lat, t.lon, g.lat, g.lon) < 15));
  for (const t of ours) {
    const g = NZ_TOWNS.find(([n]) => fold(n) === t.key);
    if (g?.[3]) (t as PlaceMatch).region = g[3];
  }
  return (all = [...ours, ...more]);
}

/** Towns matching what's typed: names that start with it first, then names that contain it. */
export function searchPlaces(text: string, max = 8): PlaceMatch[] {
  const q = fold(text.trim());
  if (!q) return [];
  const list = allPlaces();
  const starts = list.filter((p) => p.key.startsWith(q) || p.key.includes(' ' + q));
  const rest = list.filter((p) => !starts.includes(p) && p.key.includes(q));
  return [...starts, ...rest].slice(0, max).map(({ key: _k, ...p }) => p);
}
