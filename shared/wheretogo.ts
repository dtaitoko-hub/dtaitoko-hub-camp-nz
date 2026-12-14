// "Where to go": rank campsites by what people are after and the weather they want, and work out
// which way to park so a roll-out awning gets shade and keeps out of the wind.
// Weather comes from the wind map's Open-Meteo grid (wind, gusts, direction, temperature, rain, cloud).

import type { Site } from './types.js';
import { distanceKm } from './geo.js';
import { sunDay, sunPosition } from './sun.js';
import { nzDateHour } from './weather.js';
import { hasWeather, weatherAt, windAt, type WindGrid } from './wind-grid.js';

/* ---------- what people are after ---------- */

export const WANT_KEYS = ['caravan', 'driveIn', 'power', 'dumpStation', 'showers', 'dogs', 'free', 'beach', 'lake', 'river', 'walks', 'fishing'] as const;
export type WantKey = (typeof WANT_KEYS)[number];

export const WANT_LABELS: Record<WantKey, string> = {
  caravan: 'Caravans OK',
  driveIn: 'Drive in',
  power: 'Power',
  dumpStation: 'Dump station',
  showers: 'Showers',
  dogs: 'Dogs OK',
  free: 'Free',
  beach: 'Beach or coast',
  lake: 'Lake',
  river: 'River',
  walks: 'Walks',
  fishing: 'Fishing',
};

/** These are read from the site's name and DOC's description, so they're a good guess rather than a promise. */
export const DESCRIBED_WANTS: WantKey[] = ['beach', 'lake', 'river', 'walks', 'fishing'];

const WORDS: Partial<Record<WantKey, RegExp>> = {
  beach: /\b(beach|beaches|coast|coastal|seaside|sea|bay|surf|ocean|estuary|shore)\b/i,
  lake: /\b(lake|lakes|lakeside|lakefront|lagoon|tarn)\b/i,
  river: /\b(river|rivers|riverside|stream|creek|swimming hole)\b/i,
  walks: /\b(walk|walks|walking|track|tracks|tramp|tramping|hike|hiking|trail)\b/i,
  fishing: /\b(fish|fishing|trout|salmon|whitebait|whitebaiting|angler|anglers)\b/i,
};

export function siteHas(site: Site, want: WantKey): boolean {
  const f = site.facilities;
  switch (want) {
    case 'caravan': return site.access.includes('Caravan');
    case 'driveIn':
      if (site.access.length) return site.access.some((a) => a === 'Car' || a === 'Campervan' || a === 'Caravan');
      // DOC doesn't list access for every site: council spots are by the road, and so are DOC's
      // serviced, standard and scenic campsites; basic and backcountry ones often aren't.
      return site.kind === 'freedom' || (site.kind === 'campsite' && /serviced|standard|scenic/i.test(site.category ?? ''));
    case 'power': return f.power === true;
    case 'dumpStation': return f.dumpStation === true;
    case 'showers': return f.showers === true;
    case 'dogs': return site.dogs === 'yes' || site.dogs === 'permit';
    case 'free': return site.free === true;
    default: {
      const text = `${site.name} ${site.place ?? ''} ${site.intro ?? ''}`;
      return WORDS[want]!.test(text);
    }
  }
}

/* ---------- the weather people want ---------- */

export const PREF_KEYS = ['dry', 'sunny', 'calm', 'warm'] as const;
export type PrefKey = (typeof PREF_KEYS)[number];
export const PREF_LABELS: Record<PrefKey, string> = { dry: 'Dry', sunny: 'Sunny', calm: 'Light wind', warm: 'Warm' };

/** Plain words for gust strength, km/h. These are general weather words, not an awning rating. */
export function windWord(gust: number): string {
  if (gust < 20) return 'light wind';
  if (gust < 40) return 'breezy';
  if (gust < 60) return 'windy';
  return 'strong gusts';
}

/** Gusts from here up get a "wind's picking up" note. */
export const WINDY_GUST = 40;

/** Daytime is 8 am to 8 pm NZ time: when people are outside under the awning. */
const DAY_START = 8, DAY_END = 20;

export interface DayWeather {
  date: string;
  /** daytime hours the forecast covers */
  hours: number;
  windMax: number;
  gustMax: number;
  /** when the strongest gust is (ISO) and where it's from */
  gustPeakAt: string;
  gustPeakFrom: number;
  /** first daytime hour with gusts of WINDY_GUST or more (ISO), if any */
  windyFrom: string | null;
  /** afternoon (noon to 6 pm) wind: average speed and the way it blows from */
  afternoonWind: number;
  afternoonFrom: number;
  /** null when the grid has no weather fields */
  tempMax: number | null;
  rainMm: number | null;
  wetHours: number | null;
  cloud: number | null;
}

/** NZ dates the grid covers with at least `minHours` daytime hours, in order. */
export function gridDays(grid: WindGrid, minHours = 3): string[] {
  const counts = new Map<string, number>();
  for (const t of grid.times) {
    const { date, hour } = nzDateHour(t);
    if (hour >= DAY_START && hour < DAY_END) counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= minHours).map(([d]) => d);
}

/** One day's daytime weather at a place, from the grid. Null if the grid doesn't cover it. */
export function dayWeather(grid: WindGrid, lat: number, lon: number, date: string): DayWeather | null {
  const weather = hasWeather(grid);
  let hours = 0, windMax = 0, gustMax = 0, gustPeakAt = '', gustPeakFrom = 0, windyFrom: string | null = null;
  let au = 0, av = 0, aSpeed = 0, aN = 0;
  let tempMax: number | null = null, rainMm = 0, wetHours = 0, cloudSum = 0, cloudN = 0;
  grid.times.forEach((t, i) => {
    const { date: d, hour } = nzDateHour(t);
    if (d !== date || hour < DAY_START || hour >= DAY_END) return;
    const w = windAt(grid, lat, lon, i);
    if (!w) return;
    hours++;
    const gust = w.gust ?? w.wind;
    windMax = Math.max(windMax, w.wind);
    if (gust > gustMax || !gustPeakAt) { gustMax = Math.max(gustMax, gust); gustPeakAt = t; gustPeakFrom = w.direction; }
    if (!windyFrom && gust >= WINDY_GUST) windyFrom = t;
    if (hour >= 12 && hour < 18) {
      au += Math.sin((w.direction * Math.PI) / 180) * w.wind;
      av += Math.cos((w.direction * Math.PI) / 180) * w.wind;
      aSpeed += w.wind; aN++;
    }
    if (weather) {
      const x = weatherAt(grid, lat, lon, i);
      if (x?.temp != null) tempMax = tempMax == null ? x.temp : Math.max(tempMax, x.temp);
      if (x?.rain != null) { rainMm += x.rain; if (x.rain >= 0.2) wetHours++; }
      if (x?.cloud != null) { cloudSum += x.cloud; cloudN++; }
    }
  });
  if (!hours) return null;
  return {
    date, hours, windMax, gustMax, gustPeakAt, gustPeakFrom, windyFrom,
    afternoonWind: aN ? aSpeed / aN : windMax,
    afternoonFrom: aN ? ((Math.atan2(au, av) * 180) / Math.PI + 360) % 360 : gustPeakFrom,
    tempMax: weather ? tempMax : null,
    rainMm: weather ? Math.round(rainMm * 10) / 10 : null,
    wetHours: weather ? wetHours : null,
    cloud: weather && cloudN ? cloudSum / cloudN : null,
  };
}

/** 0 to 100: how well a day matches the weather wanted. Every preference only takes points off. */
export function weatherScore(w: DayWeather, prefs: PrefKey[]): number {
  let score = 100;
  const on = (k: PrefKey) => prefs.includes(k);
  if (on('dry') && w.rainMm != null) score -= Math.min(50, w.rainMm * 6 + (w.wetHours ?? 0) * 3);
  if (on('sunny') && w.cloud != null) score -= Math.max(0, w.cloud - 25) * 0.55;
  if (on('calm')) score -= Math.min(50, Math.max(0, w.gustMax - 20) * 1.1);
  if (on('warm') && w.tempMax != null) score -= Math.min(40, Math.max(0, 22 - w.tempMax) * 4);
  return Math.max(0, Math.round(score));
}

/** "Dry, sunny, breezy (gusts 32 km/h), up to 24°" */
export function describeDay(w: DayWeather): string {
  const parts: string[] = [];
  if (w.rainMm != null) parts.push(w.rainMm < 0.5 ? 'Dry' : w.rainMm < 3 ? 'A few showers' : `Rain, about ${Math.round(w.rainMm)} mm`);
  if (w.cloud != null) parts.push(w.cloud < 30 ? 'sunny' : w.cloud < 70 ? 'some sun' : 'cloudy');
  parts.push(`${windWord(w.gustMax)} (gusts ${Math.round(w.gustMax)} km/h)`);
  if (w.tempMax != null) parts.push(`up to ${Math.round(w.tempMax)}°`);
  const text = parts.join(', ');
  return text[0].toUpperCase() + text.slice(1);
}

/* ---------- ranking ---------- */

export interface SitePick {
  site: Site;
  km: number | null;
  /** the best day for this site among the days asked about */
  weather: DayWeather;
  score: number;
}

export interface PickOptions {
  wants: WantKey[];
  prefs: PrefKey[];
  dates: string[];
  from: { lat: number; lon: number } | null;
  maxKm: number | null;
  /** grid to read for a site, or null if it isn't loaded */
  gridFor: (site: Site) => WindGrid | null;
}

/* Islands with no road to the mainland: you need a ferry or boat, so they're never "drive in" from home, and
   straight-line distance makes them look closer than they are. Boxes cover the big ones; the name or place
   catches the rest (Motutapu Island, Kapiti Island…). Rough boxes, kept clear of the mainland coast. */
const ISLAND_BOXES: [number, number, number, number][] = [
  // [south, west, north, east]
  [-36.36, 175.25, -35.98, 175.56], // Great Barrier Island / Aotea
  [-36.86, 174.92, -36.76, 175.19], // Waiheke
  [-36.45, 174.79, -36.39, 174.87], // Kawau
  [-47.35, 167.35, -46.65, 168.35], // Rakiura / Stewart Island
  [-44.45, -176.95, -43.65, -176.1], // Chatham Islands
  [-40.96, 173.72, -40.73, 173.98], // Rangitoto ki te Tonga / D'Urville
];

export function isIsland(site: Pick<Site, 'lat' | 'lon' | 'name' | 'place'>): boolean {
  if (ISLAND_BOXES.some(([s, w, n, e]) => site.lat >= s && site.lat <= n && site.lon >= w && site.lon <= e)) return true;
  // "Island" as a word, but not "Islands" (Bay of Islands) or the suburb "Island Bay"; Aotea and Rakiura by name.
  return /\bisland\b(?! bay)|\baotea\b|\brakiura\b/i.test(`${site.name} ${site.place ?? ''}`);
}

/** Sites that have everything wanted and are close enough: the ones worth fetching weather for.
    Wanting drive in leaves out islands, which need a ferry or boat first. */
export function candidates(sites: Site[], o: Pick<PickOptions, 'wants' | 'from' | 'maxKm'>): { site: Site; km: number | null }[] {
  return sites
    .filter((s) => s.status !== 'closed' && o.wants.every((w) => siteHas(s, w)) && !(o.wants.includes('driveIn') && isIsland(s)))
    .map((site) => ({ site, km: o.from ? distanceKm(o.from.lat, o.from.lon, site.lat, site.lon) : null }))
    .filter((r) => o.maxKm == null || r.km == null || r.km <= o.maxKm);
}

/** Best matches first. A little is taken off for distance so a near site wins a tie. */
export function rankPicks(sites: Site[], o: PickOptions): SitePick[] {
  const out: SitePick[] = [];
  for (const { site, km } of candidates(sites, o)) {
    const grid = o.gridFor(site);
    if (!grid) continue;
    let best: { weather: DayWeather; score: number } | null = null;
    for (const date of o.dates) {
      const weather = dayWeather(grid, site.lat, site.lon, date);
      if (!weather) continue;
      const score = weatherScore(weather, o.prefs);
      if (!best || score > best.score) best = { weather, score };
    }
    if (best) out.push({ site, km, ...best });
  }
  const rank = (p: SitePick) => p.score - (p.km ?? 0) / 40;
  return out.sort((a, b) => rank(b) - rank(a));
}

/* ---------- awning parking ---------- */

export type AwningGoal = 'shade' | 'sun';

export interface AwningAdvice {
  /** compass bearing the awning side of the van should face (its open side) */
  facing: number;
  goal: AwningGoal;
  /** goal picked from the forecast temperature rather than by the person */
  goalAuto: boolean;
  /** the sun 3 hours after solar noon */
  afternoonSun: { azimuth: number; elevation: number; time: Date } | null;
  /** where the goal alone would face it; differs from facing when the wind wins */
  idealFacing: number;
  windFrom: number;
  /** wind against the awning's open side: 'into' it, 'side' on, or 'behind' the van */
  windRelation: 'into' | 'side' | 'behind';
  /** plain-words lines for the card, in order */
  lines: string[];
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "south-east": eight points in words, for sentences. */
export function compassWords(deg: number): string { return POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]; }

const diff = (a: number, b: number) => { const d = Math.abs((((a - b) % 360) + 360) % 360); return d > 180 ? 360 - d : d; };
const rad = (d: number) => (d * Math.PI) / 180;

const timeText = (d: Date) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', hour12: true }).format(d).replace(/\s?([ap])\.?m\.?/i, (_, x: string) => ` ${x.toLowerCase()}m`);

/**
 * Which way to face a roll-out awning for a day. For shade the van goes between you and the afternoon sun;
 * for warmth the awning opens to the north. The wind pulls it round: an awning catching the wind on its open
 * side is the one that flaps, so the stronger the gusts, the more the van is turned to take the wind instead.
 */
export function awningAdvice(lat: number, lon: number, w: DayWeather, goal: AwningGoal | null = null): AwningAdvice {
  const day = sunDay(w.date, lat, lon);
  const pmTime = day ? new Date(day.solarNoon.getTime() + 3 * 3600e3) : null;
  const pm = pmTime ? sunPosition(pmTime, lat, lon) : null;
  const goalAuto = goal == null;
  const g: AwningGoal = goal ?? (w.tempMax != null && w.tempMax < 18 ? 'sun' : 'shade');
  const idealFacing = g === 'shade' ? ((pm?.azimuth ?? 300) + 180) % 360 : 0;

  // Score 16 compass points: goal (cosine of the miss) against wind on the open side, weighted by gusts.
  const windWeight = Math.max(0.15, Math.min(1.6, (w.gustMax - 10) / 25));
  let facing = idealFacing, bestScore = -Infinity;
  for (let i = 0; i < 16; i++) {
    const f = i * 22.5;
    const s = Math.cos(rad(diff(f, idealFacing))) - windWeight * Math.cos(rad(diff(f, w.afternoonFrom)));
    if (s > bestScore + 1e-9) { bestScore = s; facing = f; }
  }
  // Keep it to a clean compass point near the ideal when the wind barely matters.
  if (diff(facing, idealFacing) <= 22.5) facing = idealFacing;
  const windAngle = diff(facing, w.afternoonFrom);
  const windRelation = windAngle < 60 ? 'into' : windAngle > 120 ? 'behind' : 'side';

  const lines: string[] = [];
  lines.push(`Park so the awning opens to the ${compassWords(facing)}.`);
  if (pm && pmTime && pm.elevation > 0) {
    if (g === 'shade') {
      lines.push(diff(facing, idealFacing) > 50
        ? `That puts the wind first: the ${timeText(pmTime)} sun from the ${compassWords(pm.azimuth)} will reach under the awning for part of the afternoon.`
        : `The van blocks the afternoon sun (${compassWords(pm.azimuth)} at ${timeText(pmTime)}), so you sit in its shade.`);
    } else {
      lines.push(diff(facing, idealFacing) > 50
        ? 'That puts the wind first, so you’ll get less sun under the awning.'
        : 'Facing north lets the low morning and evening sun in while the awning keeps the midday sun off.');
    }
  }
  const windText = `Afternoon wind from the ${compassWords(w.afternoonFrom)}, about ${Math.round(w.afternoonWind)} km/h, gusts to ${Math.round(w.gustMax)}`;
  lines.push(windRelation === 'behind' ? `${windText}: the van takes it.` : windRelation === 'side' ? `${windText}: it comes from the side, so peg the windward guy ropes well.` : `${windText}: it blows straight into the awning, so keep it low and pegged, or leave it rolled up.`);
  if (w.windyFrom) lines.push(`Gusts pick up to ${Math.round(w.gustMax)} km/h from about ${timeText(new Date(w.windyFrom))}. If the awning is flapping loudly and it’s not comfy to sit under, wind it in.`);
  else lines.push('Gusts stay under “windy” all day. If it starts flapping loudly and isn’t comfy to sit under, wind it in.');
  return { facing, goal: g, goalAuto, afternoonSun: pm && pmTime ? { azimuth: pm.azimuth, elevation: pm.elevation, time: pmTime } : null, idealFacing, windFrom: w.afternoonFrom, windRelation, lines };
}
