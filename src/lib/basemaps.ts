/* Base maps for the map's style switcher: Topo, Aerial and Hillshade from LINZ Basemaps.
   Without a LINZ key (local development) there is one OpenTopoMap base instead. */

export const LINZ_TILES = 'https://basemaps.linz.govt.nz/v1/tiles';

/** LINZ Basemaps licence is CC BY 4.0 and asks for the credit "Toitū Te Whenua LINZ". */
export const LINZ_CREDIT = '© <a href="https://www.linz.govt.nz/" target="_blank" rel="noreferrer">Toitū Te Whenua LINZ</a> CC BY 4.0';
export const OSM_TOPO_CREDIT =
  'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors, SRTM | Map style © <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a> (CC BY-SA)';

export interface BaseDef { id: string; label: string; tiles: string[]; maxzoom: number; attribution: string }

export function baseMaps(key: string): BaseDef[] {
  if (!key) {
    return [{
      id: 'osm-topo', label: 'Topo',
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`), maxzoom: 17, attribution: OSM_TOPO_CREDIT,
    }];
  }
  const linz = (id: string, label: string, set: string, maxzoom: number): BaseDef => ({
    id, label, tiles: [`${LINZ_TILES}/${set}/WebMercatorQuad/{z}/{x}/{y}.webp?api=${encodeURIComponent(key)}`], maxzoom, attribution: LINZ_CREDIT,
  });
  return [
    linz('topo', 'Topo', 'topo-raster', 17), // NZ Topo50/250 maps: tracks, huts, contours
    linz('aerial', 'Aerial', 'aerial', 19), // aerial photos: shade, access and ground at a site
    linz('hillshade', 'Hillshade', 'hillshade', 16), // terrain relief from the NZ elevation model: how exposed or sheltered a site is
  ];
}

/** The base to show first: the saved one if it still exists, otherwise the first (Topo). */
export function pickBase(bases: BaseDef[], saved: string): string {
  return bases.some((b) => b.id === saved) ? saved : bases[0].id;
}
