import { describe, expect, it } from 'vitest';
import { awningAdvice, candidates, isIsland, dayWeather, describeDay, gridDays, rankPicks, siteHas, weatherScore, windWord, type DayWeather } from './wheretogo.js';
import { readBatch, WIND_HOURS, type WindGrid } from './wind-grid.js';
import type { Facilities, Site } from './types.js';

const noFac: Facilities = {
  toilets: null, drinkingWater: null, water: null, power: null, showers: null,
  dumpStation: null, cookingShelter: null, heating: null, mattresses: null,
};
function site(p: Partial<Site> & { id: string; name: string }): Site {
  return {
    kind: 'campsite', place: null, region: null, lat: -40.6, lon: 175.3, category: null, intro: null, docUrl: null,
    bookable: null, free: null, dogs: null, access: [], facilities: noFac, facilityList: [], status: 'open',
    bunks: null, poweredSites: null, unpoweredSites: null, ...p,
  };
}

// 9 am NZ daylight time on Mon 14 Dec 2026 is 20:00 UTC on the 13th.
const START = Date.UTC(2026, 11, 13, 20);
type Hourly = { wind: number; gust: number; direction: number; temp?: number; rain?: number; cloud?: number };

/** A 2 × 2 grid around Levin with the same weather everywhere; `at` gives each hour's weather. */
function grid(at: (h: number) => Hourly, weather = true): WindGrid {
  const hours = Array.from({ length: WIND_HOURS }, (_, h) => at(h));
  const pt = (lat: number, lon: number) => ({
    lat, lon,
    wind: hours.map((x) => x.wind), gust: hours.map((x) => x.gust), direction: hours.map((x) => x.direction),
    ...(weather ? { temp: hours.map((x) => x.temp ?? 20), rain: hours.map((x) => x.rain ?? 0), cloud: hours.map((x) => x.cloud ?? 0) } : {}),
  });
  return {
    area: 'lower-north', name: 'Test', fetchedAt: new Date(START).toISOString(), rows: 2, columns: 2, step: 1,
    bounds: [-41, 175, -40, 176],
    times: Array.from({ length: WIND_HOURS }, (_, h) => new Date(START + h * 3600e3).toISOString()),
    points: [pt(-41, 175), pt(-41, 176), pt(-40, 175), pt(-40, 176)],
  };
}
const nzHour = (h: number) => (h + 9) % 24;

describe('what people are after', () => {
  it('reads facilities and access', () => {
    const s = site({ id: '1', name: 'A', access: ['Caravan'], facilities: { ...noFac, power: true }, dogs: 'permit', free: true });
    expect(siteHas(s, 'caravan')).toBe(true);
    expect(siteHas(s, 'driveIn')).toBe(true);
    expect(siteHas(s, 'power')).toBe(true);
    expect(siteHas(s, 'dogs')).toBe(true);
    expect(siteHas(s, 'free')).toBe(true);
    expect(siteHas(s, 'showers')).toBe(false);
  });
  it('counts serviced and standard campsites as drive in when DOC lists no access', () => {
    expect(siteHas(site({ id: 's', name: 'S', category: 'Standard' }), 'driveIn')).toBe(true);
    expect(siteHas(site({ id: 'b', name: 'B', category: 'Backcountry' }), 'driveIn')).toBe(false);
    expect(siteHas(site({ id: 'h', name: 'H', kind: 'hut', category: 'Standard' }), 'driveIn')).toBe(false);
    expect(siteHas(site({ id: 'f', name: 'F', category: 'Standard', access: ['Foot'] }), 'driveIn')).toBe(false);
  });
  it('reads beach, lake, river, walks and fishing from the description as whole words', () => {
    const s = site({ id: '2', name: 'Waikawa Campsite', intro: 'A grassy site beside the river, close to the beach. Good trout fishing and short walks.' });
    expect(siteHas(s, 'river')).toBe(true);
    expect(siteHas(s, 'beach')).toBe(true);
    expect(siteHas(s, 'fishing')).toBe(true);
    expect(siteHas(s, 'walks')).toBe(true);
    expect(siteHas(s, 'lake')).toBe(false);
    expect(siteHas(site({ id: '3', name: 'Seaview Hut' }), 'beach')).toBe(false); // "sea" inside a word doesn't count
  });
  it('keeps closed and far-away sites out', () => {
    const sites = [site({ id: 'a', name: 'Near' }), site({ id: 'b', name: 'Shut', status: 'closed' }), site({ id: 'c', name: 'Far', lat: -45, lon: 169 })];
    const got = candidates(sites, { wants: [], from: { lat: -40.62, lon: 175.28 }, maxKm: 100 });
    expect(got.map((r) => r.site.id)).toEqual(['a']);
  });
});

describe('day weather', () => {
  it('covers today from 9 am and the next two days', () => {
    expect(gridDays(grid(() => ({ wind: 10, gust: 15, direction: 270 })))).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
  });
  it('sums daytime rain, finds the gust peak and when it first gets windy', () => {
    const g = grid((h) => ({ wind: 10, gust: nzHour(h) >= 14 && h < 24 ? 45 : 18, direction: 225, temp: 15 + (nzHour(h) === 15 ? 6 : 0), rain: nzHour(h) === 10 && h < 24 ? 2 : 0, cloud: 50 }));
    const w = dayWeather(g, -40.6, 175.3, '2026-12-14')!;
    expect(w.hours).toBe(11); // 9 am to 7 pm
    expect(w.rainMm).toBe(2);
    expect(w.wetHours).toBe(1);
    expect(w.tempMax).toBe(21);
    expect(w.gustMax).toBe(45);
    expect(new Date(w.windyFrom!).getUTCHours()).toBe(1); // 2 pm NZ
    expect(Math.round(w.afternoonFrom)).toBe(225);
    expect(describeDay(w)).toBe('A few showers, some sun, windy (gusts 45 km/h), up to 21°');
  });
  it('still works on an older grid with wind only', () => {
    const w = dayWeather(grid(() => ({ wind: 10, gust: 15, direction: 90 }), false), -40.6, 175.3, '2026-12-15')!;
    expect(w.rainMm).toBeNull();
    expect(describeDay(w)).toBe('Light wind (gusts 15 km/h)');
  });
  it('reads a grid with the new fields from Open-Meteo', () => {
    const times = Array.from({ length: WIND_HOURS }, (_, h) => 1_700_000_000 + h * 3600);
    const row = (v: number) => Array.from({ length: WIND_HOURS }, () => v);
    const got = readBatch({ hourly: { time: times, wind_speed_10m: row(10), wind_gusts_10m: row(20), wind_direction_10m: row(180), temperature_2m: row(18.4), precipitation: row(0.27), cloud_cover: row(40) } }, [{ lat: -41, lon: 175 }]);
    expect(got.points[0].temp![0]).toBe(18);
    expect(got.points[0].rain![0]).toBe(0.3);
    expect(got.points[0].cloud![0]).toBe(40);
  });
});

describe('ranking', () => {
  const day = (p: Partial<DayWeather>): DayWeather => ({
    date: '2026-12-14', hours: 12, windMax: 10, gustMax: 15, gustPeakAt: '', gustPeakFrom: 270, windyFrom: null,
    afternoonWind: 10, afternoonFrom: 270, tempMax: 24, rainMm: 0, wetHours: 0, cloud: 10, ...p,
  });
  it('takes points off for what was asked for only', () => {
    expect(weatherScore(day({}), ['dry', 'sunny', 'calm', 'warm'])).toBe(100);
    expect(weatherScore(day({ rainMm: 10, wetHours: 5 }), ['dry'])).toBe(50);
    expect(weatherScore(day({ rainMm: 10, wetHours: 5 }), ['calm'])).toBe(100);
    expect(weatherScore(day({ gustMax: 50 }), ['calm'])).toBe(67);
  });
  it('puts the drier, calmer site first and picks its best day', () => {
    const wet = grid((h) => ({ wind: 10, gust: 15, direction: 270, rain: h < 24 ? 1 : 0 }));
    const calm = grid(() => ({ wind: 5, gust: 10, direction: 270 }));
    const sites = [site({ id: 'wet', name: 'Wet' }), site({ id: 'dry', name: 'Dry', lat: -40.5 })];
    const picks = rankPicks(sites, { wants: [], prefs: ['dry', 'calm'], dates: ['2026-12-14', '2026-12-15'], from: null, maxKm: null, gridFor: (s) => (s.id === 'wet' ? wet : calm) });
    expect(picks.map((p) => p.site.id)).toEqual(['dry', 'wet']);
    expect(picks[1].weather.date).toBe('2026-12-15'); // the wet site's dry day
  });
  it('uses plain wind words', () => {
    expect([10, 25, 45, 70].map(windWord)).toEqual(['light wind', 'breezy', 'windy', 'strong gusts']);
  });
});

describe('awning parking', () => {
  // Levin in mid-December: the sun at 4 pm is in the west-north-west.
  const base = (p: Partial<DayWeather>): DayWeather => ({
    date: '2026-12-14', hours: 12, windMax: 5, gustMax: 8, gustPeakAt: '', gustPeakFrom: 0, windyFrom: null,
    afternoonWind: 5, afternoonFrom: 0, tempMax: 24, rainMm: 0, wetHours: 0, cloud: 10, ...p,
  });
  it('puts the van between you and the afternoon sun on a calm warm day', () => {
    const a = awningAdvice(-40.62, 175.28, base({}));
    expect(a.goal).toBe('shade');
    expect(a.goalAuto).toBe(true);
    expect(a.afternoonSun!.azimuth).toBeGreaterThan(270);
    expect(a.afternoonSun!.azimuth).toBeLessThan(300);
    expect(a.facing).toBeCloseTo((a.afternoonSun!.azimuth + 180) % 360, 5);
    expect(a.lines[0]).toMatch(/^Park so the awning opens to the (east|south-east)\.$/);
    expect(a.lines[1]).toMatch(/van blocks the afternoon sun/);
  });
  it('opens to the north for sun on a cool day', () => {
    const a = awningAdvice(-40.62, 175.28, base({ tempMax: 14 }));
    expect(a.goal).toBe('sun');
    expect(a.facing).toBe(0);
  });
  it('turns away from a strong wind that would blow into the awning', () => {
    // Strong easterly: the shade side (east-ish) would face straight into it.
    const a = awningAdvice(-40.62, 175.28, base({ gustMax: 55, afternoonWind: 35, afternoonFrom: 100, windyFrom: '2026-12-14T01:00:00.000Z' }));
    expect(a.windRelation).not.toBe('into');
    expect(a.lines.join(' ')).toMatch(/wind first/);
    expect(a.lines.at(-1)).toBe('Gusts pick up to 55 km/h from about 2 pm. If the awning is flapping loudly and it’s not comfy to sit under, wind it in.');
  });
  it('says the van takes a wind from behind', () => {
    const a = awningAdvice(-40.62, 175.28, base({ gustMax: 30, afternoonWind: 18, afternoonFrom: 290 }));
    expect(a.windRelation).toBe('behind');
    expect(a.lines[2]).toMatch(/the van takes it\.$/);
  });
});

describe('islands', () => {
  const at = (name: string, place: string | null, lat: number, lon: number) => ({ name, place, lat, lon });
  it('knows the big islands by where they are, and the rest by name', () => {
    expect(isIsland(at('Whangapoua Campsite', 'Great Barrier Island/Aotea', -36.14, 175.42))).toBe(true);
    expect(isIsland(at('Some Campsite', null, -36.14, 175.42))).toBe(true);
    expect(isIsland(at('Mason Bay Campsite', 'Rakiura', -46.92, 167.78))).toBe(true);
    expect(isIsland(at('Home Bay, Motutapu Island Campsite', 'Auckland', -36.77, 174.92))).toBe(true);
  });
  it('leaves the mainland alone, including Bay of Islands and Island Bay', () => {
    expect(isIsland(at('Port Jackson Campsite', 'Northern Coromandel', -36.48, 175.34))).toBe(false);
    expect(isIsland(at('Russell Forest Campsite', 'Bay of Islands', -35.35, 174.2))).toBe(false);
    expect(isIsland(at('Owhiro Bay', 'Island Bay, Wellington', -41.34, 174.77))).toBe(false);
    expect(isIsland(at('Totara Flats Hut', 'Tararua Forest Park', -41.08, 175.4))).toBe(false);
  });
});
