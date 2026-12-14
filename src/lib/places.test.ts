import { describe, expect, it } from 'vitest';
import { searchPlaces } from './places';

describe('choose a town', () => {
  it('finds smaller towns, not just the main list', () => {
    for (const t of ['Waikanae', 'Paraparaumu', 'Foxton', 'Martinborough', 'Ngunguru']) {
      expect(searchPlaces(t).map((p) => p.name)).toContain(t);
    }
  });
  it('ignores macrons and case, and keeps our spelling', () => {
    expect(searchPlaces('otaki')[0].name).toMatch(/^[OŌ]taki/);
    expect(searchPlaces('whangarei')[0].name).toBe('Whangārei');
  });
  it('does not list a town twice', () => {
    expect(searchPlaces('levin').filter((p) => p.name === 'Levin')).toHaveLength(1);
    expect(searchPlaces('taupo').filter((p) => p.name.startsWith('Taup'))).toHaveLength(1);
  });
  it('puts names that start with the text first', () => {
    expect(searchPlaces('wai')[0].name.toLowerCase().startsWith('wai')).toBe(true);
  });
});
