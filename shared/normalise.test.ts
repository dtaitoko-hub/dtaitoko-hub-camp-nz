import { describe, expect, it } from 'vitest';
import {
  buildSites, freeFromCategory, mapFacilities, parseDogs, parseStatus, splitFacilityList, tidyCategory,
  type ArcFeature, type DetailRecord, type OpenRecord,
} from './normalise.js';

const butchersFacilities =
  'Non-powered/tent sites, Water from tap - not treated, boil before use, Toilets - non-flush, Toilets, Water supply';

describe('splitFacilityList', () => {
  it('keeps "boil before use" with its water line', () => {
    expect(splitFacilityList(butchersFacilities)).toEqual([
      'Non-powered/tent sites',
      'Water from tap - not treated, boil before use',
      'Toilets - non-flush',
      'Toilets',
      'Water supply',
    ]);
  });
  it('drops one-letter scraps and handles empty input', () => {
    expect(splitFacilityList('Toilets, W')).toEqual(['Toilets']);
    expect(splitFacilityList(null)).toEqual([]);
  });
});

describe('mapFacilities', () => {
  it('treats untreated tap water as water but not drinking water', () => {
    const f = mapFacilities(splitFacilityList(butchersFacilities));
    expect(f.toilets).toBe(true);
    expect(f.water).toBe(true);
    expect(f.drinkingWater).toBe(false);
    expect(f.power).toBe(false);
    expect(f.showers).toBe(false);
  });
  it('recognises treated water, showers, power and dump stations', () => {
    const f = mapFacilities(splitFacilityList(
      'Powered sites, Shower - hot, Water from tap - treated, suitable for drinking, Dump station, Toilets - flush, Toilets',
    ));
    expect(f).toMatchObject({ drinkingWater: true, showers: true, power: true, dumpStation: true, toilets: true });
  });
  it('does not mistake non-powered sites for power', () => {
    expect(mapFacilities(['Non-powered/tent sites']).power).toBe(false);
  });
  it('uses the powered site count when facilities are missing', () => {
    expect(mapFacilities([], 4).power).toBe(true);
  });
  it('returns unknown rather than "no" when DOC lists nothing', () => {
    expect(mapFacilities([]).toilets).toBeNull();
  });
});

describe('parseDogs', () => {
  it.each([
    ['No dogs. <a href="https://www.doc.govt.nz/">Pets</a>', 'no'],
    ['Dogs on a leash only. <a href="x">more</a>', 'yes'],
    ['Dogs allowed. Keep dog under control at all times', 'yes'],
    ['Dogs with a DOC permit only. Contact closest <a href="#contacts">DOC office</a>', 'permit'],
    ['Dogs with DOC permit only', 'permit'],
    ['Not Applicable', null],
    ['', null],
    [null, null],
  ])('%s -> %s', (raw, want) => expect(parseDogs(raw)).toBe(want));
});

describe('parseStatus', () => {
  it.each([['OPEN', 'open'], ['OPEN TSI', 'open'], ['CLSD', 'closed'], ['INIT', 'unknown'], [undefined, 'unknown']])(
    '%s -> %s', (raw, want) => expect(parseStatus(raw)).toBe(want),
  );
});

describe('categories and fees', () => {
  it('tidies hut types and drops internal codes', () => {
    expect(tidyCategory('Standard Hut')).toBe('Standard');
    expect(tidyCategory('Basic/Bivvy Hut')).toBe('Basic/Bivvy');
    expect(tidyCategory('BUIIN-BUIN')).toBeNull();
  });
  it('works out free from DOC categories', () => {
    expect(freeFromCategory('campsite', 'Basic')).toBe(true);
    expect(freeFromCategory('campsite', 'Standard')).toBe(false);
    expect(freeFromCategory('campsite', 'Backcountry')).toBeNull();
    expect(freeFromCategory('hut', 'Basic/Bivvy')).toBe(true);
    expect(freeFromCategory('hut', 'Serviced-Alpine')).toBe(false);
  });
  it('lets an explicit DOC value win', () => {
    expect(freeFromCategory('campsite', 'Standard', 'Yes')).toBe(true);
  });
});

describe('buildSites', () => {
  const open = (id: number, name: string, status: string, x: number, y: number, extra: Record<string, string> = {}): ArcFeature<OpenRecord> => ({
    attributes: {
      TechObjectName: name, SortField: id, SubObjectType: 'Standard',
      CharName2: 'USER_STATUS', CharValue2: status, CharName14: 'PUBLIC_USE', CharValue14: 'Yes',
      ...Object.fromEntries(Object.entries(extra).flatMap(([k, v], i) => [[`CharName${5 + i}`, k], [`CharValue${5 + i}`, v]])),
    },
    geometry: { x, y },
  });
  const detail: ArcFeature<DetailRecord> = {
    attributes: {
      name: 'Butchers Flat Campsite', place: 'Mount Richmond Forest Park', region: 'Marlborough',
      introduction: 'A grassy, flat camping area.', campsiteCategory: 'Standard', numberOfPoweredSites: 0,
      numberOfUnpoweredSites: 20, bookable: 'Yes', free: null, facilities: butchersFacilities,
      dogsAllowed: 'Dogs with a DOC permit only.', access: 'Campervan, Car', staticLink: 'https://www.doc.govt.nz/link/abc.aspx',
      assetId: 100066095,
    },
  };

  const sites = buildSites({
    campOpen: [
      open(100066095, 'Butchers Flat Campsite', 'OPEN', 173.594303, -41.376303),
      open(100000001, 'New Campsite Not In Old Layer', 'CLSD', 173.6, -41.38),
      open(100066095, 'Butchers Flat Campsite', 'OPEN', 173.594303, -41.376303), // duplicate row
    ],
    hutOpen: [open(200, 'Washpool Hut', 'OPEN', 175.29, -41.47, { WEB_HUT_BUNKS: '6 each' })],
    campDetail: [detail],
    hutDetail: [],
  });

  it('keeps one record per DOC asset', () => {
    expect(sites.filter((s) => s.id === '100066095')).toHaveLength(1);
    expect(sites).toHaveLength(3);
  });
  it('fills details from the older layer when the asset matches', () => {
    const s = sites.find((x) => x.id === '100066095')!;
    expect(s).toMatchObject({
      kind: 'campsite', region: 'Marlborough', bookable: true, free: false, dogs: 'permit',
      access: ['Campervan', 'Car'], status: 'open', unpoweredSites: 20, docUrl: 'https://www.doc.govt.nz/link/abc.aspx',
    });
    expect(s.lat).toBeCloseTo(-41.3763, 3);
  });
  it('keeps sites only in the current data, borrowing the nearest region', () => {
    const s = sites.find((x) => x.id === '100000001')!;
    expect(s.status).toBe('closed');
    expect(s.region).toBe('Marlborough');
    expect(s.facilities.toilets).toBeNull();
  });
  it('reads hut bunks', () => {
    expect(sites.find((x) => x.kind === 'hut')!.bunks).toBe(6);
  });
  it('skips assets DOC marks as not for public use', () => {
    const f = open(300, 'Staff Hut', 'OPEN', 170, -43);
    f.attributes.CharValue14 = 'No';
    expect(buildSites({ campOpen: [], hutOpen: [f], campDetail: [], hutDetail: [] })).toHaveLength(0);
  });
});

describe('compact wire format', () => {
  it('round-trips the fields the app relies on', async () => {
    const { compactJson, hydrateSite } = await import('./normalise.js');
    const s = buildSites({
      campOpen: [{ attributes: { TechObjectName: 'A', SortField: 1, CharName2: 'USER_STATUS', CharValue2: 'OPEN' }, geometry: { x: 175, y: -41 } }],
      hutOpen: [], hutDetail: [],
      campDetail: [{ attributes: { name: 'A', assetId: 1, bookable: 'No', facilities: 'Toilets', campsiteCategory: 'Basic' } }],
    })[0];
    const back = hydrateSite(JSON.parse(compactJson(s)));
    expect(back.bookable).toBe(false);
    expect(back.free).toBe(true);
    expect(back.facilities.toilets).toBe(true);
    expect(back.facilities.showers).toBe(false);
    expect(back.status).toBe('open');
  });
});
