import { describe, expect, it } from 'vitest';
import { closesSite, isClosure, keyWord, parseDocAlerts, stripHtml } from './alerts.js';
import { compassPoint, describeSymbol, nzDateHour, summariseDays, type MetTimestep } from './weather.js';
import { distanceKm, tileBounds, tileFor } from './geo.js';

describe('alerts', () => {
  it('spots closures in headings, not reopenings', () => {
    expect(isClosure('Campsite closed due to flooding', '')).toBe(true);
    expect(isClosure('Track closure', '')).toBe(true);
    expect(isClosure('Campsite reopened', 'It was closed last week')).toBe(false);
    expect(isClosure('Water supply', 'The track to the campsite is closed.')).toBe(false);
    expect(isClosure('Water supply', 'This campsite is closed until further notice.')).toBe(true);
    expect(isClosure('Toilets out of order', 'Bring your own.')).toBe(false);
  });
  it('turns DOC API alerts into plain text keyed by site', () => {
    const out = parseDocAlerts([
      { assetId: 123, alerts: [{ displayDate: '2026-11-20', heading: '<p>Hut closed</p>', detail: '<p>Slip&nbsp;on the track.</p><p>Do not go.</p>' }] },
      { assetId: 456, alerts: [] },
    ]);
    expect(Object.keys(out)).toEqual(['123']);
    expect(out['123'][0]).toEqual({ heading: 'Hut closed', detail: 'Slip on the track.\nDo not go.', date: '2026-11-20', closure: true });
  });
  it('copes with other likely field names and a wrapped list', () => {
    const out = parseDocAlerts({ items: [{ id: 9, alerts: [{ title: 'Flooding', description: 'Road closed at the ford.', date: '2026-11-01' }] }] });
    expect(out['9'][0]).toMatchObject({ heading: 'Flooding', detail: 'Road closed at the ford.', date: '2026-11-01', closure: false });
    expect(parseDocAlerts(null)).toEqual({});
    expect(parseDocAlerts([{ alerts: [{ heading: 'No id' }] }])).toEqual({});
  });
  it('strips html', () => expect(stripHtml('a<br/>b &amp; c')).toBe('a\nb & c'));
});

describe('closesSite (real DOC headings, 29 Nov 2026)', () => {
  const camp = (name: string) => ({ name, kind: 'campsite' as const });
  const hut = (name: string) => ({ name, kind: 'hut' as const });
  it.each([
    [camp('Boundary Creek Campsite'), 'Boundary Creek Campsite closed', true],
    [camp('Sunset Bay Campsite'), 'Sunset Bay and Urupukapuka Bay campsites closed', true],
    [camp('Motuora Island Campsite'), 'Motuora Campsite is closed', true],
    [hut('Anderson’s Hut'), 'Anderson\'s Hut closed', true],
    [hut('Mangakahika Hut'), 'Mangakahika Hut temporary closure', true],
    [hut('Rogers Hut (Te Wairoa)'), 'Mangakahika Hut temporary closure', false],
    [camp('Oturere Campsite'), 'Oturere Hut closed till mid December', false],
    [camp('Boielles Campsite'), 'Fenceline Walk closed but access to Pukeatua Track still possible', false],
    [hut('Big Hut'), 'Kinvara Road closed for fawning', false],
    [hut('Cameron Hut'), 'Track towards Cameron Hut closed', false],
    [hut('Dynamo Hut'), 'Skippers road and bridge closure', false],
    [camp('Catchpool Valley Campsite'), 'Maire zone at Catchpool Valley Campsite closed', false],
    [camp('Putangirua Pinnacles Campsite'), 'Putangirua Pinnacles car park closed', false],
    [hut('Upper Makaroro Hut'), 'Gwavas Forest access closed', false],
    [camp('Glenfalls Campsite'), 'Glenfalls Campsite reopened', false],
    [camp('Home Bay, Motutapu Island Campsite'), 'Home Bay, Motutapu Island Campsite toilet block and southern end closed', false],
  ])('%o: %s -> %s', (site, heading, want) => expect(closesSite({ heading }, site)).toBe(want));
  it('picks a distinctive word from the name', () => {
    expect(keyWord('Upper Makaroro Hut')).toBe('makaroro');
    expect(keyWord('Big Hut')).toBe('big');
    expect(keyWord('Ōtaki Forks Campsite')).toBe('otaki');
  });
});

describe('weather', () => {
  const step = (time: string, temp: number, wind: number, rain1?: number, rain6?: number, sym = 'cloudy'): MetTimestep => ({
    time,
    data: {
      instant: { details: { air_temperature: temp, wind_speed: wind, wind_from_direction: 270 } },
      ...(rain1 != null ? { next_1_hours: { summary: { symbol_code: sym }, details: { precipitation_amount: rain1 } } } : {}),
      ...(rain6 != null ? { next_6_hours: { summary: { symbol_code: sym }, details: { precipitation_amount: rain6 } } } : {}),
    },
  });

  it('uses NZ dates (UTC+13 in summer)', () => {
    expect(nzDateHour('2026-11-28T23:00:00Z')).toEqual({ date: '2026-11-29', hour: 12 });
  });

  it('groups by NZ day, converts m/s to km/h and does not double count rain', () => {
    const series = [
      // 29 Nov NZ: hourly steps, each also carrying a 6-hour total that must be ignored
      step('2026-11-28T11:00:00Z', 12, 2, 0.5, 3),
      step('2026-11-28T12:00:00Z', 14, 5, 1.0, 3),
      step('2026-11-28T23:00:00Z', 19, 10, 0, 1),
      // 30 Nov NZ: 6-hourly steps
      step('2026-11-29T12:00:00Z', 10, 3, undefined, 2),
      step('2026-11-29T18:00:00Z', 16, 4, undefined, 4.25),
    ];
    const days = summariseDays(series, 3, new Date('2026-11-28T11:30:00Z'));
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ date: '2026-11-29', tempMin: 12, tempMax: 19, rain: 1.5, windMax: 36, windDir: 270, gustMax: null });
    expect(days[1]).toMatchObject({ date: '2026-11-30', rain: 6.3, windMax: 14 });
  });

  it('words and compass points', () => {
    expect(describeSymbol('partlycloudy_day')).toBe('Partly cloudy');
    expect(describeSymbol('heavyrainandthunder')).toBe('Thunderstorms');
    expect(compassPoint(270)).toBe('W');
    expect(compassPoint(350)).toBe('N');
  });
});

describe('geo', () => {
  it('distance Levin to Wellington is about 80 km', () => {
    expect(distanceKm(-40.62, 175.28, -41.29, 174.78)).toBeGreaterThan(80);
    expect(distanceKm(-40.62, 175.28, -41.29, 174.78)).toBeLessThan(90);
  });
  it('tile maths round-trips', () => {
    const t = tileFor(-40.62, 175.28, 14);
    const [w, s, e, n] = tileBounds(14, t.x, t.y);
    expect(175.28).toBeGreaterThanOrEqual(w);
    expect(175.28).toBeLessThan(e);
    expect(-40.62).toBeGreaterThanOrEqual(s);
    expect(-40.62).toBeLessThan(n);
  });
});

describe('sunTimes', () => {
  it('Levin on 29 November 2026 is about 5:50 am to 8:30 pm NZDT', async () => {
    const { sunTimes } = await import('./sun.js');
    const t = sunTimes('2026-11-29', -40.62, 175.28)!;
    const nz = (d: Date) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
    expect(nz(t.sunrise)).toMatch(/^29, 05:(4\d|5\d)$/);
    expect(nz(t.sunset)).toMatch(/^29, 20:(2\d|3\d)$/);
  });
});
