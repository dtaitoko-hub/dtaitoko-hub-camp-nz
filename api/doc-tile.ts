// GET /api/doc-tile?layer=hunting|tracks&z=&x=&y=: DOC hunting areas or tracks for one map tile, as GeoJSON.
// Simplified to the tile's resolution and cached at the edge for a week (DOC updates these weekly or less).

import { arcQueryAll, badRequest, DAY, json, upstreamError } from './_lib/http.js';
import { tileBounds } from '../shared/geo.js';
import { DOC_HUNTING, DOC_TRACKS, huntStatus, OVERLAY_ZOOM, trackProps, type OverlayKind } from '../shared/doclayers.js';

interface GeoFeature { type: 'Feature'; geometry: unknown; properties: Record<string, unknown> }

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const layer = url.searchParams.get('layer') as OverlayKind | null;
  if (layer !== 'hunting' && layer !== 'tracks') return badRequest('layer must be hunting or tracks');
  const z = Number(url.searchParams.get('z'));
  const x = Number(url.searchParams.get('x'));
  const y = Number(url.searchParams.get('y'));
  const n = 2 ** z;
  if (z !== OVERLAY_ZOOM[layer] || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) {
    return badRequest(`z must be ${OVERLAY_ZOOM[layer]}, with x and y inside it`);
  }
  const [w, s, e, nth] = tileBounds(z, x, y);
  // About a pixel at the zoom it's drawn at; tracks get finer detail because they're thin lines.
  const tolerance = (e - w) / (layer === 'tracks' ? 1024 : 512);
  try {
    const fs = await arcQueryAll<GeoFeature>(layer === 'hunting' ? DOC_HUNTING : DOC_TRACKS, {
      where: '1=1',
      geometry: `${w},${s},${e},${nth}`,
      geometryType: 'esriGeometryEnvelope',
      inSR: 4326,
      outSR: 4326,
      spatialRel: 'esriSpatialRelIntersects',
      outFields: layer === 'hunting' ? 'OBJECTID,HuntBlockName,HuntStatus,BlockType,HuntingWebPage' : '*',
      maxAllowableOffset: tolerance,
      geometryPrecision: 5,
      resultRecordCount: 2000,
      f: 'geojson',
    }, 6);
    const features = fs.filter((f) => f.geometry).flatMap((f): GeoFeature[] => {
      const a = f.properties ?? {};
      if (layer === 'hunting') {
        return [{
          type: 'Feature' as const, geometry: f.geometry,
          properties: { k: 'h' as const, id: Number(a.OBJECTID), s: huntStatus(a.HuntStatus), n: (a.HuntBlockName as string) ?? null, b: (a.BlockType as string) ?? null, w: (a.HuntingWebPage as string) || null },
        }];
      }
      const p = trackProps(a);
      return p ? [{ type: 'Feature' as const, geometry: f.geometry, properties: { ...p } }] : [];
    });
    return json({ type: 'FeatureCollection', features }, { browser: DAY, edge: 7 * DAY });
  } catch (err) {
    return upstreamError(layer === 'hunting' ? 'DOC hunting areas' : 'DOC tracks', err);
  }
}
