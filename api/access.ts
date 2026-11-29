// GET /api/access?lat=&lon=: what kind of public access land is at this point?
// Checks the Herenga ā Nuku Public Access Areas layers. If the point isn't inside a large area, looks on or
// within 20 m for narrow roads, easements and strips, which are easy to miss with a finger tap.
// Also answers "can I camp here?" and "can I hunt here?" from DOC's freedom camping and hunting areas.

import { arcQueryAll, badRequest, DAY, json, NZ_BOUNDS, numberParam, upstreamError } from './_lib/http.js';
import { ACCESS_LAYERS, ACCESS_SERVICE, noteFor } from '../shared/access.js';
import type { AccessAnswer } from '../shared/types.js';
import {
  campingAnswer, DOC_FREEDOM_CAMPING, DOC_HUNTING, huntingAnswer, type FreedomCampingRecord, type HuntingRecord,
} from '../shared/camping.js';
import { DOC_MARINE_PROTECTIONS, DOC_TAUPO_FISHERY, fishingAnswer, isHighProtection, MARINE_WHERE } from '../shared/fishing.js';

async function firstAt<T>(layerUrl: string, lat: number, lon: number, outFields: string): Promise<T | null> {
  const fs = await arcQueryAll<{ attributes: T }>(layerUrl, {
    geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: 4326, spatialRel: 'esriSpatialRelIntersects',
    outFields, returnGeometry: 'false', resultRecordCount: 5, f: 'json',
  }, 1);
  return fs[0]?.attributes ?? null;
}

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
    // Big areas first (quick); the road layer has 300,000 parcels and is slow, so only check it if needed.
    // DOC's camping and hunting layers are small and fast, so ask them at the same time.
    const [areaHit, fc, hunt, marine, taupo] = await Promise.all([
      lookup(la, lo, ACCESS_LAYERS.filter((l) => l.tier === 'area').map((l) => l.id), 0),
      firstAt<FreedomCampingRecord>(DOC_FREEDOM_CAMPING, la, lo, 'Name,Site_Category_Type,Condition_1,Condition_2,Condition_3,Condition_4').catch(() => null),
      firstAt<HuntingRecord>(DOC_HUNTING, la, lo, 'HuntBlockName,HuntStatus,BlockType,HuntingWebPage').catch(() => null),
      arcQueryAll<{ attributes: { Name: string; Section: string } }>(DOC_MARINE_PROTECTIONS, {
        where: MARINE_WHERE, geometry: `${lo},${la}`, geometryType: 'esriGeometryPoint', inSR: 4326,
        spatialRel: 'esriSpatialRelIntersects', outFields: 'Name,Section', returnGeometry: 'false', f: 'json',
      }, 1).then((fs) => fs.map((f) => f.attributes)).catch(() => []),
      firstAt<{ NAME: string }>(DOC_TAUPO_FISHERY, la, lo, 'NAME').catch(() => null),
    ]);
    let found = areaHit;
    let nearby = false;
    if (!found) {
      // One check for narrow roads, easements and marginal strips on or within 20 m of the tap.
      found = await lookup(la, lo, ACCESS_LAYERS.filter((l) => l.tier === 'fine' || l.id === 4).map((l) => l.id), 20);
      nearby = !!found;
    }
    const land = found
      ? { public: true, group: found.layer.group, managedBy: tidy(found.attrs.managed_by) }
      : { public: false };
    const extra = { camping: campingAnswer(fc, land), hunting: huntingAnswer(hunt, land), fishing: fishingAnswer(
      marine.find((x) => !isHighProtection(x.Section))?.Name ?? null,
      !!taupo,
      marine.find((x) => isHighProtection(x.Section))?.Name ?? null,
    ) };
    const answer: AccessAnswer = found
      ? {
          public: true,
          type: tidy(found.attrs.paa_type) ?? found.layer.group,
          group: found.layer.group,
          name: tidy(found.attrs.common_name),
          managedBy: tidy(found.attrs.managed_by),
          note: noteFor(found.attrs.paa_type ?? ''),
          nearby,
          ...extra,
        }
      : { public: false, ...extra };
    return json(answer, { browser: DAY, edge: 7 * DAY });
  } catch (err) {
    return upstreamError('the public access data', err);
  }
}
