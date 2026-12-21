// GET /api/sites: every DOC campsite and hut, normalised, plus council-listed freedom camping spots. Cached at the edge for a day.

import { arcQueryAll, DAY, json, upstreamError } from './_lib/http.js';
import { COUNCIL_SITES } from '../shared/councils.js';
import { buildSites, compactJson, type ArcFeature, type DetailRecord, type OpenRecord } from '../shared/normalise.js';

const DOC = 'https://services1.arcgis.com/3JjYDyG3oajxU6HO/ArcGIS/rest/services';
const params = { where: '1=1', outFields: '*', outSR: 4326, resultRecordCount: 1000, f: 'json' };

export async function GET(): Promise<Response> {
  try {
    const [campOpen, hutOpen, campDetail, hutDetail] = await Promise.all([
      arcQueryAll<ArcFeature<OpenRecord>>(`${DOC}/DOC_Campsites_Open_Data/FeatureServer/0`, params),
      arcQueryAll<ArcFeature<OpenRecord>>(`${DOC}/DOC_Huts_Open_Data/FeatureServer/0`, params),
      arcQueryAll<ArcFeature<DetailRecord>>(`${DOC}/DOC_Campsites/FeatureServer/0`, { ...params, returnGeometry: 'false' }),
      arcQueryAll<ArcFeature<DetailRecord>>(`${DOC}/DOC_Huts/FeatureServer/0`, { ...params, returnGeometry: 'false' }),
    ]);
    const sites = buildSites({ campOpen, hutOpen, campDetail, hutDetail });
    if (sites.length < 100) throw new Error(`only ${sites.length} sites returned`);
    sites.push(...COUNCIL_SITES);
    const body = compactJson({
      sites,
      fetched: new Date().toISOString(),
      source: 'Department of Conservation: DOC Campsites and DOC Huts open data (CC BY 4.0); council camping spots from Taupō, Manawatū, Horowhenua, Palmerston North, Whanganui, Tararua, Wellington region and Hawke’s Bay councils',
    });
    return json(body, { raw: true, browser: 3600, edge: DAY });
  } catch (err) {
    return upstreamError('DOC’s campsite and hut data', err);
  }
}
