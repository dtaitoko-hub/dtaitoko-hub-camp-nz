import { describe, expect, it } from 'vitest';
import { baseMaps, pickBase, LINZ_CREDIT } from './basemaps';

describe('baseMaps', () => {
  it('offers Topo, Aerial and Hillshade from LINZ when there is a key', () => {
    const b = baseMaps('abc');
    expect(b.map((x) => x.label)).toEqual(['Topo', 'Aerial', 'Hillshade']);
    expect(b[0].tiles[0]).toBe('https://basemaps.linz.govt.nz/v1/tiles/topo-raster/WebMercatorQuad/{z}/{x}/{y}.webp?api=abc');
    expect(b[1].tiles[0]).toContain('/aerial/');
    expect(b[2].tiles[0]).toContain('/hillshade/');
    for (const x of b) expect(x.attribution).toBe(LINZ_CREDIT);
    expect(LINZ_CREDIT).toContain('Toitū Te Whenua LINZ');
    expect(LINZ_CREDIT).toContain('CC BY 4.0');
  });

  it('falls back to one OpenTopoMap base without a key', () => {
    const b = baseMaps('');
    expect(b).toHaveLength(1);
    expect(b[0].tiles[0]).toContain('opentopomap.org');
  });
});

describe('pickBase', () => {
  it('keeps a saved choice that still exists, otherwise starts on the first', () => {
    const b = baseMaps('k');
    expect(pickBase(b, 'hillshade')).toBe('hillshade');
    expect(pickBase(b, 'shaded')).toBe('topo'); // the old OpenTopoMap "Shaded" choice
    expect(pickBase(b, '')).toBe('topo');
  });
});
