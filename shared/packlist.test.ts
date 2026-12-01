import { describe, expect, it } from 'vitest';
import { PACK_ITEM_IDS, PACK_LIST } from './packlist.js';

describe('pack list', () => {
  it('has unique ids, since ticks are saved by id', () => {
    expect(new Set(PACK_ITEM_IDS).size).toBe(PACK_ITEM_IDS.length);
    const sections = PACK_LIST.map((s) => s.id);
    expect(new Set(sections).size).toBe(sections.length);
  });

  it('only links products over https', () => {
    for (const s of PACK_LIST) for (const i of s.items) if (i.product) expect(i.product.url).toMatch(/^https:\/\//);
  });
});
