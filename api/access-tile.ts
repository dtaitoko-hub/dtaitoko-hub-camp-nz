// GET /api/access-tile?tier=overview|area|fine&z=&x=&y=: public access land for one map tile, as GeoJSON.
// Herenga ā Nuku don't publish map tiles for this data, so we cut it by tile, simplify it to the
// tile's resolution and cache it at the edge for a week (the data is updated monthly).

import { arcQueryAll, badRequest, DAY, json, upstreamError } from './_lib/http.js';
import { ACCESS_LAYERS, ACCESS_SERVICE, OVERVIEW_MIN_AREA, TIER_ZOOM } from '../shared/access.js';
import { tileBounds } from '../shared/geo.js';
import { DOC_FREEDOM_CAMPING, FC_PROHIBITED, FC_RESTRICTED } from '../shared/camping.js';

interface GeoFeature { type: 'Feature'; geometry: unknown; properties: Record<string, unknown> }

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const tier = url.searchParams.get('tier');
  if (tier !== 'area' && tier !== 'fine' && tier !== 'overview') return badRequest('tier must be overview, area or fine');
  const z = Number(url.searchParams.get('z'));
  const x = Number(url.searchParams.get('x'));
  const y = Number(url.searchParams.get('y'));
  const n = 2 ** z;
  if (z !== TIER_ZOOM[tier] || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) {
    return badRequest(`z must be ${TIER_ZOOM[tier]} for ${tier}, with x and y inside it`);
  }
  const [w, s, e, nth] = tileBounds(z, x, y);
  // Roughly the size of one screen pixel when the tile is shown at its own zoom plus one.
  // The overview is drawn up to three zooms past its own, but only as a rough guide: simplify harder.
  const tolerance = (e - w) / (tier === 'overview' ? 256 : 512);
  try {
    const layers = tier === 'overview' ? ACCESS_LAYERS.filter((l) => l.overview) : ACCESS_LAYERS.filter((l) => l.tier === tier);
    const parts = await Promise.all(
      layers.map((layer) =>
        arcQueryAll<GeoFeature>(`${ACCESS_SERVICE}/${layer.id}`, {
          // Formed roads are obvious on the ground and would cover the map; only shade unformed ("paper") roads.
          where: layer.id === 1 ? "paa_type = 'Unformed Legal Road Parcel'"
            : tier === 'overview' ? `Shape__Area > ${OVERVIEW_MIN_AREA}` : '1=1',
          geometry: `${w},${s},${e},${nth}`,
          geometryType: 'esriGeometryEnvelope',
          inSR: 4326,
          outSR: 4326,
          spatialRel: 'esriSpatialRelIntersects',
          outFields: 'OBJECTID,paa_type',
          maxAllowableOffset: tolerance,
          geometryPrecision: 5,
          resultRecordCount: 2000,
          f: 'geojson',
        }, 8).then((fs) =>
          fs.filter((f) => f.geometry).map((f) => ({ type: 'Feature' as const, geometry: f.geometry, properties: { l: layer.id, id: f.properties?.OBJECTID ?? null, t: f.properties?.paa_type ?? null } })),
        ),
      ),
    );
    // DOC's freedom camping bans and restrictions, drawn on top of the area shading.
    const fc = tier === 'area'
      ? await arcQueryAll<GeoFeature>(DOC_FREEDOM_CAMPING, {
          geometry: `${w},${s},${e},${nth}`, geometryType: 'esriGeometryEnvelope', inSR: 4326, outSR: 4326,
          spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID,Name,Site_Category_Type',
          maxAllowableOffset: tolerance / 4, geometryPrecision: 5, f: 'geojson',
        }, 2).catch(() => [] as GeoFeature[])
      : [];
    const fcFeatures = fc.filter((f) => f.geometry).map((f) => ({
      type: 'Feature' as const,
      geometry: f.geometry,
      properties: {
        l: /prohibit/i.test(String(f.properties?.Site_Category_Type)) ? FC_PROHIBITED : FC_RESTRICTED,
        id: f.properties?.OBJECTID ?? null,
        t: f.properties?.Name ?? null,
      },
    }));
    return json({ type: 'FeatureCollection', features: [...parts.flat(), ...fcFeatures] }, { browser: DAY, edge: 7 * DAY });
  } catch (err) {
    return upstreamError('the public access data', err);
  }
}
