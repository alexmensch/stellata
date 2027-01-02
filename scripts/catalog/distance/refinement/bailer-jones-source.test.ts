import { describe, expect, it } from 'vitest';

import { BAILER_JONES, parseBailerJonesTsv } from './bailer-jones-source';

const parse = (tsv: string, dustDimmed: readonly string[] = []) => parseBailerJonesTsv(tsv, BAILER_JONES, new Map(dustDimmed.map((s) => [s, { published: {} }]))).distPc;

describe('parseBailerJonesTsv', () => {
  it('parses source_id as string and prefers r_med_photogeo', () => {
    const tsv =
      'source_id\tr_med_geo\tr_lo_geo\tr_hi_geo\tr_med_photogeo\tr_lo_photogeo\tr_hi_photogeo\tflag\n' +
      '204531088580182016\t6366.668\t6300\t6420\t6244.791\t6200\t6280\t10033\n' +
      '4773096563064098432\t93.528\t92\t94\t92.871\t92\t93\t10023\n';
    const map = parse(tsv);
    expect(map.size).toBe(2);
    expect(map.get('204531088580182016')).toBe(6244.791);
    expect(map.get('4773096563064098432')).toBe(92.871);
  });

  it('falls back to r_med_geo when r_med_photogeo is empty', () => {
    const tsv =
      'source_id\tr_med_geo\tr_lo_geo\tr_hi_geo\tr_med_photogeo\tr_lo_photogeo\tr_hi_photogeo\tflag\n' +
      '123\t250.0\t245\t255\t\t\t\t33333\n';
    const map = parse(tsv);
    expect(map.get('123')).toBe(250.0);
  });

  it('reads a dust-dimmed star\'s geometric median, and never its photogeometric one', () => {
    const tsv =
      'source_id\tr_med_geo\tr_lo_geo\tr_hi_geo\tr_med_photogeo\tr_lo_photogeo\tr_hi_photogeo\tflag\n' +
      '1\t735.740\t592\t882\t953.266\t640\t1238\t10133\n' +
      '2\t\t\t\t900\t890\t910\t10033\n' +
      '3\t100\t99\t101\t98\t97\t99\t10033\n';
    expect(parse(tsv, ['1', '2'])).toEqual(new Map([['1', 735.74], ['3', 98]]));
  });

  it('throws on missing required columns', () => {
    expect(() => parse('source_id\tr_med_geo\n1\t10\n'))
      .toThrow(/r_med_photogeo/);
  });

  it('skips rows with non-positive distance and blank source_ids', () => {
    const tsv =
      'source_id\tr_med_geo\tr_lo_geo\tr_hi_geo\tr_med_photogeo\tr_lo_photogeo\tr_hi_photogeo\tflag\n' +
      '\t10\t9\t11\t10\t9\t11\t1\n' +
      '999\t-1\t-1\t-1\t\t\t\t1\n' +
      '111\t100\t99\t101\t99\t98\t100\t1\n';
    const map = parse(tsv);
    expect(map.size).toBe(1);
    expect(map.get('111')).toBe(99);
  });
});
