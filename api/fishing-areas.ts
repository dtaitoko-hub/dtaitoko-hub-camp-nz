// GET /api/fishing-areas: DOC marine reserves (no fishing), Hauraki Gulf high protection areas and the Taupō Fishery, for the whole country.
// Small enough (about 50 KB compressed) to send in one go; cached at the edge for a week.

import { arcQueryAll, DAY, json, upstreamError } from './_lib/http.js';
import { DOC_MARINE_PROTECTIONS, DOC_TAUPO_FISHERY, isHighProtection, MARINE_WHERE } from '../shared/fishing.js';

interface GeoFeature { type: 'Feature'; geometry: unknown; properties: Record<string, unknown> }
const params = { where: '1=1', outSR: 4326, maxAllowableOffset: 0.0006, geometryPrecision: 5, f: 'geojson' };

export async function GET(): Promise<Response> {
  try {
    const [reserves, taupo] = await Promise.all([
      arcQueryAll<GeoFeature>(DOC_MARINE_PROTECTIONS, { ...params, where: MARINE_WHERE, outFields: 'OBJECTID,Name,Section' }, 2),
      arcQueryAll<GeoFeature>(DOC_TAUPO_FISHERY, { ...params, outFields: 'OBJECTID,NAME' }, 1),
    ]);
    const features = [
      ...reserves.filter((f) => f.geometry).map((f) => ({ type: 'Feature', geometry: f.geometry, properties: { k: isHighProtection(f.properties.Section) ? 'hpa' : 'mr', id: f.properties.OBJECTID, n: f.properties.Name } })),
      ...taupo.filter((f) => f.geometry).map((f) => ({ type: 'Feature', geometry: f.geometry, properties: { k: 'tf', id: f.properties.OBJECTID, n: f.properties.NAME } })),
    ];
    return json({ type: 'FeatureCollection', features }, { browser: DAY, edge: 7 * DAY });
  } catch (err) {
    return upstreamError('DOC marine reserve data', err);
  }
}
