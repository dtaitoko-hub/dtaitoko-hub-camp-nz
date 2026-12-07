import { describe, expect, it } from 'vitest';
import { appleMapsUrl, formatWhen, googleMapsUrl, parseSpot, parseTrip, spotMessage, spotPath, tripHeadline, tripMessage, tripPath, type Trip } from './spots.js';

// Thu 3 Dec 2026, 10am NZ time
const NOW = new Date('2026-12-02T21:00:00Z');

describe('spot links', () => {
  it('round-trips a spot through its link, keeping the exact position', () => {
    const s = { lat: -39.123456789, lon: 175.987654321, name: 'Truck parked', note: 'Gate code 1234', acc: 12.4, at: '2026-12-03T00:00:00.000Z' };
    const path = spotPath(s);
    expect(path.startsWith('/spot?')).toBe(true);
    expect(parseSpot(path.slice(path.indexOf('?')))).toEqual({ lat: -39.123456789, lon: 175.987654321, name: 'Truck parked', note: 'Gate code 1234', acc: 12, at: s.at });
  });

  it('rejects links without a usable position', () => {
    expect(parseSpot('?lat=abc&lon=175')).toBeNull();
    expect(parseSpot('?lat=-39')).toBeNull();
    expect(parseSpot('?lat=-120&lon=175')).toBeNull();
  });

  it('caps long text and ignores bad times', () => {
    const s = parseSpot(`?lat=-41&lon=174&n=${'x'.repeat(500)}&at=nonsense`)!;
    expect(s.name.length).toBe(80);
    expect(s.at).toBe('');
  });
});

describe('trip links', () => {
  const trip: Trip = { to: 'Mangahuia Campsite', lat: -39.1567, lon: 175.4612, site: '100-AB', leave: '2026-12-04T04:00:00.000Z', back: '2026-12-06T03:00:00.000Z', who: 'Dan, Sam & the dog', note: 'Taking the ute' };

  it('round-trips', () => {
    const p = tripPath(trip);
    expect(parseTrip(p.slice(p.indexOf('?')))).toEqual(trip);
  });

  it('drops a site id that is not a plain id', () => {
    expect(parseTrip('?to=x&lat=-41&lon=174&site=<script>')!.site).toBeUndefined();
  });

  it('writes the headline in NZ time', () => {
    // 04:00Z on Fri 4 Dec is 5pm NZDT
    expect(tripHeadline(trip, NOW)).toBe('Heading to Mangahuia Campsite — leaving Fri 5pm, back Sun 4pm');
    expect(tripHeadline({ to: 'Spot', lat: 0, lon: 0 }, NOW)).toBe('Heading to Spot');
  });

  it('builds a message with a maps link and the overdue line', () => {
    const m = tripMessage(trip, NOW);
    expect(m).toContain('Who: Dan, Sam & the dog');
    expect(m).toContain('https://www.google.com/maps/search/?api=1&query=-39.1567,175.4612');
    expect(m).toContain('not back by Sun 4pm');
    expect(tripMessage({ ...trip, back: undefined }, NOW)).not.toContain('111');
  });
});

describe('times', () => {
  it('shows the date when it is more than a week out', () => {
    expect(formatWhen('2026-12-20T04:30:00Z', NOW)).toBe('Sun 20 Dec 5:30pm');
  });
});

describe('plain maps links', () => {
  it('builds Google and Apple links', () => {
    expect(googleMapsUrl(-41.2, 174.7)).toBe('https://www.google.com/maps/search/?api=1&query=-41.2,174.7');
    expect(appleMapsUrl(-41.2, 174.7, 'Hut')).toBe('https://maps.apple.com/?ll=-41.2%2C174.7&q=Hut');
  });

  it('spot message names the place and links both maps', () => {
    const m = spotMessage({ lat: -41.2, lon: 174.7, name: 'Trailhead', note: '', at: '' });
    expect(m.split('\n')[0]).toBe('Trailhead');
    expect(m).toContain('Apple Maps:');
    expect(spotMessage({ lat: -41.2, lon: 174.7, name: '', note: '', acc: 8, at: '2026-12-02T21:00:00Z' }, { here: true, now: NOW })).toMatch(/^I'm here \(Thu 10am\)\n.*within about 8 m/);
  });
});
