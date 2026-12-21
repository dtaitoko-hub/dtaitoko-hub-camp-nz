import { describe, expect, it } from 'vitest';
import { campingAnswer, cleanConditions, huntingAnswer } from './camping.js';

const docLand = { public: true, group: 'Conservation land', managedBy: 'Department of Conservation' };
const councilReserve = { public: true, group: 'Reserve', managedBy: 'Horowhenua District Council' };
const road = { public: true, group: 'Legal road', managedBy: null };
const privateLand = { public: false };

describe('campingAnswer', () => {
  it('DOC prohibited areas win over everything', () => {
    const a = campingAnswer({ Name: 'Riwaka Resurgence', Site_Category_Type: 'Prohibited' }, docLand);
    expect(a.rule).toBe('prohibited');
    expect(a.detail).toContain('Riwaka Resurgence');
  });
  it('DOC restricted areas list cleaned conditions', () => {
    const a = campingAnswer({
      Name: 'Lake Poaka',
      Site_Category_Type: 'Restricted',
      Condition_1: 'Restricted to Self Contained vehicles only',
      Condition_2: 'The duration of a stay may be no more than 4 nights in any single calendar month',
      Condition_3: '200',
      Condition_4: ' ',
    }, docLand);
    expect(a.rule).toBe('restricted');
    expect(a.conditions).toEqual([
      'Restricted to Self Contained vehicles only.',
      'The duration of a stay may be no more than 4 nights in any single calendar month.',
    ]);
  });
  it('other conservation land: usually allowed', () => expect(campingAnswer(null, docLand).rule).toBe('doc-land'));
  it('council land and roads: self-contained default, naming the council', () => {
    const a = campingAnswer(null, councilReserve);
    expect(a.rule).toBe('council-land');
    expect(a.detail).toContain('Horowhenua District Council');
    expect(campingAnswer(null, road).detail).toContain('the local council');
  });
  it('known councils add their note and link', () => {
    const a = campingAnswer(null, { public: true, group: 'Reserve', managedBy: 'Taupo District Council' });
    expect(a.detail).toContain('Reids Farm');
    expect(a.link).toBe('https://www.taupodc.govt.nz/recreation/freedom-camping');
    expect(campingAnswer(null, { public: true, group: 'Reserve', managedBy: 'Kapiti Coast District Council' }).link).toBeNull();
    expect(campingAnswer(null, councilReserve).link).toContain('horowhenua.govt.nz');
  });
  it('private land: ask the landowner', () => {
    expect(campingAnswer(null, privateLand)).toMatchObject({ rule: 'ask', title: 'Ask the landowner' });
  });
  it('drops repeated conditions that differ only in capitals', () => {
    expect(cleanConditions({ Condition_1: 'Self contained only', Condition_2: 'self contained only.' })).toHaveLength(1);
  });
});

describe('huntingAnswer', () => {
  it('permitted blocks need a permit; roar blocks mention the ballot', () => {
    const a = huntingAnswer({ HuntBlockName: 'Tararua Forest Park', HuntStatus: 'Permitted', BlockType: 'Roar', HuntingWebPage: 'https://www.doc.govt.nz/link/x' }, docLand)!;
    expect(a.status).toBe('permitted');
    expect(a.detail).toContain('permit');
    expect(a.detail).toContain('ballot');
    expect(a.link).toBe('https://www.doc.govt.nz/link/x');
  });
  it('restricted and prohibited', () => {
    expect(huntingAnswer({ HuntStatus: 'Restricted' }, docLand)!.status).toBe('restricted');
    expect(huntingAnswer({ HuntStatus: 'Prohibited' }, docLand)!.title).toBe('No hunting');
  });
  it('DOC land with no hunting block says so; other land says nothing', () => {
    expect(huntingAnswer(null, docLand)!.status).toBe('none');
    expect(huntingAnswer(null, councilReserve)).toBeNull();
    expect(huntingAnswer(null, privateLand)).toBeNull();
  });
});

describe('DOC tracks', () => {
  it('reads track details and leaves out non-public tracks', async () => {
    const { trackProps, describeTrack } = await import('./doclayers.js');
    const p = trackProps({
      OBJECTID: 7, TechObjectName: 'The Sisters Track',
      CharName2: 'USER_STATUS', CharValue2: 'OPEN', CharName3: 'WEB_CATEGORY_TRACK', CharValue3: 'Tramping track',
      CharName4: 'WEB_WALKING_DURATION', CharValue4: '1-4 hours', CharName6: 'WEB_DOGS_ALLOWED', CharValue6: 'Dogs with DOC permit -hunting',
      CharName7: 'WEB_TRACK_TYPE', CharValue7: 'One way', CharName14: 'PUBLIC_USE', CharValue14: 'Yes',
    })!;
    expect(p).toMatchObject({ n: 'The Sisters Track', open: true, c: 'Tramping track' });
    expect(describeTrack(p)).toBe('Tramping track · walking time 1-4 hours · one way · Dogs with DOC permit (hunting)');
    expect(trackProps({ OBJECTID: 8, TechObjectName: 'x', CharName2: 'USER_STATUS', CharValue2: 'CLSD' })!.open).toBe(false);
    expect(trackProps({ OBJECTID: 9, CharName14: 'PUBLIC_USE', CharValue14: 'No' })).toBeNull();
  });
});

describe('fishingAnswer', () => {
  it('marine reserve, Taupō fishery, and the general rules', async () => {
    const { fishingAnswer } = await import('./fishing.js');
    expect(fishingAnswer('Poor Knights Islands Marine Reserve', false)).toMatchObject({ status: 'no-fishing' });
    expect(fishingAnswer('Poor Knights Islands Marine Reserve', false).detail).toContain('Poor Knights');
    expect(fishingAnswer(null, true).status).toBe('taupo');
    expect(fishingAnswer(null, false, 'The Noises High Protection Area').status).toBe('high-protection');
    expect(fishingAnswer('Some Marine Reserve', false, 'Some HPA').status).toBe('no-fishing');
    expect(fishingAnswer(null, false).links.map((l) => l.label)).toEqual(['Fish & Game', 'MPI fishing rules', 'Tides and sea conditions (Tight Lines)']);
  });
});
