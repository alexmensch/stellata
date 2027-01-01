import { describe, expect, it } from 'vitest';

import type { Flamsteed } from '../../../../src/catalog-format/record/catalog-pure';
import { designationConstellation, inheritedDesignationCon, NO_DESIGNATION_CON } from './designation-constellation-pure';

describe('designationConstellation', () => {
  const index = { byHd: new Map([[216956, 5]]), byHip: new Map([[113368, 7]]) };
  const star = (hd: number | null, hip: number | null, flam: Flamsteed | null = null) => ({ hd, hip, flam });

  it('answers IV/27A\'s constellation sourced to IV/27A, by HD then HIP, and none for a record it does not reach', () => {
    expect(designationConstellation(index, star(216956, null))).toEqual({ via: 'iv27a', index: 5 });
    expect(designationConstellation(index, star(null, 113368))).toEqual({ via: 'iv27a', index: 7 });
    expect(designationConstellation(index, star(1, null))).toEqual(NO_DESIGNATION_CON);
  });

  it('falls to the constellation of the record\'s own Flamsteed number', () => {
    expect(designationConstellation(index, star(1352, 1427, { number: 39, conIndex: 61 }))).toEqual({ via: 'flamsteed', index: 61 });
    expect(designationConstellation(index, star(216956, null, { number: 24, conIndex: 61 }))).toEqual({ via: 'iv27a', index: 5 });
  });
});

describe('inheritedDesignationCon', () => {
  it('takes the anchor\'s constellation, sourced to the anchor', () => {
    expect(inheritedDesignationCon({ via: 'iv27a', index: 3 })).toEqual({ via: 'anchor', index: 3 });
    expect(inheritedDesignationCon({ via: 'wgsn-bayer', index: 5, displaced: 3 })).toEqual({ via: 'anchor', index: 5 });
  });

  it('inherits nothing from an anchor with none', () => {
    expect(inheritedDesignationCon(NO_DESIGNATION_CON)).toEqual(NO_DESIGNATION_CON);
  });
});
