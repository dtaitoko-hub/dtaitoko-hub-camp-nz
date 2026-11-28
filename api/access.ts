// GET /api/access?lat=&lon=: what kind of public access land is at this point?
// Checks all Herenga ā Nuku Public Access Areas layers. If the point isn't inside one, looks within
// 20 m for narrow roads, easements and strips that are easy to miss with a finger tap.

import { arcQueryAll, badRequest, DAY, json, NZ_BOUNDS, numberParam, upstreamError } from './_lib/http.js';
import { ACCESS_LAYERS, ACCESS_SERVICE, noteFor } from '../shared/access.js';
import type { AccessAnswer } from '../shared/types.js';

interface Attrs { paa_type: string | null; common_name: string | null; managed_by: string | null }

async function lookup(lat: number, lon: number, layerIds: number[], distanceM: number) {
  const results = await Promise.all(
    layerIds.map((id) =>
      arcQueryAll<{ attributes: Attrs }>(`${ACCESS_SERVICE}/${id}`, {
        geometry: `${lon},${lat}`,
        geometryType: 'esriGeometryPoint',
        inSR: 4326,
        spatialRel: 'esriSpatialRelIntersects',
        ...(distanceM ? { distance: distanceM, units: 'esriSRUnit_Meter' } : {}),
        outFields: 'paa_type,common_name,managed_by',
        returnGeometry: 'false',
        resultRecordCount: 5,
        f: 'json',
      }, 1).then((fs) => ({ id, attrs: fs[0]?.attributes })),
    ),
  );
  // ACCESS_LAYERS is in priority order: conservation land and reserves before roads.
  for (const layer of ACCESS_LAYERS) {
    const hit = results.find((r) => r.id === layer.id && r.attrs);
    if (hit?.attrs) return { layer, attrs: hit.attrs };
  }
  return null;
}

function tidy(s: string | null | undefined): string | null {
  const t = s?.trim();
  return t ? t.replace(/\bOf\b/g, 'of') : null;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const lat = numberParam(url, 'lat', NZ_BOUNDS.minLat, NZ_BOUNDS.maxLat);
  const lon = numberParam(url, 'lon', NZ_BOUNDS.minLon, NZ_BOUNDS.maxLon);
  if (lat == null || lon == null) return badRequest('lat and lon must be a place in New Zealand');
  const la = Math.round(lat * 1e5) / 1e5; // about 1 m
  const lo = Math.round(lon * 1e5) / 1e5;
  try {
    let found = await lookup(la, lo, ACCESS_LAYERS.map((l) => l.id), 0);
    let nearby = false;
    if (!found) {
      found = await lookup(la, lo, ACCESS_LAYERS.filter((l) => l.tier === 'fine' || l.id === 4).map((l) => l.id), 20);
      nearby = !!found;
    }
    const answer: AccessAnswer = found
      ? {
          public: true,
          type: tidy(found.attrs.paa_type) ?? found.layer.group,
          group: found.layer.group,
          name: tidy(found.attrs.common_name),
          managedBy: tidy(found.attrs.managed_by),
          note: noteFor(found.attrs.paa_type ?? ''),
          nearby,
        }
      : { public: false };
    return json(answer, { browser: DAY, edge: 7 * DAY });
  } catch (err) {
    return upstreamError('the public access data', err);
  }
}
