import { describe, expect, it } from 'vitest';

import { glieseTsv } from '../../gliese-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { indexCns5 } from '../../primaries/primaries-index-pure';
import { ORIGIN_KEYS } from '../origin-keys';
import { seedOrigins } from './seed-origin-pure';

const cns5 = (id: number, gj: string, gjComp: string | null) => ({ cns5: id, gj, gjComp, gaiaSourceId: null, hip: null, astrometry: null });
const originOf = seedOrigins(
  { gliese: parseGlieseTsv(glieseTsv('NN 1001\t\t9.0\t\t\t\t\t\t', 'Gl 165\tAB\t9.0\t\t\t\t\t\t'), GLIESE) },
  indexCns5([cns5(7, '1002', null), cns5(8, '1001', 'A')]),
  ORIGIN_KEYS,
);
const star = { tyc: '', hip: '', gl: '', by: 'tycho2' } as const;

describe('seedOrigins', () => {
  it('founds a record on its Tycho-2 entry, else its HIP, else its Gliese row, and the Sun on CNS5\'s row for it', () => {
    expect(originOf({ ...star, tyc: '1-381-1', hip: '1', gl: 'GJ 1002' })).toBe('i259:1-381-1');
    expect(originOf({ ...star, hip: '1', gl: 'GJ 1002' })).toBe('i239:1');
    expect(originOf({ ...star, gl: 'GJ 1002' })).toBe('cns5:7');
    expect(originOf({ ...star, by: 'sun' })).toBe('cns5:0');
  });

  it('takes V/70A\'s row where CNS5 numbers only the system\'s components', () => {
    expect(originOf({ ...star, gl: 'GJ 1001' })).toBe('v70a:1001');
    expect(originOf({ ...star, gl: 'Gl 165A' })).toBe('v70a:165AB');
  });

  it('refuses a Gliese number neither catalogue lists', () => {
    expect(() => originOf({ ...star, gl: 'GJ 9999' })).toThrow(/no primary row founds/);
  });
});
