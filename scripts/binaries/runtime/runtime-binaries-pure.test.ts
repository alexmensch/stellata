import { describe, expect, it } from 'vitest';

import {
  FLAG_ECLIPSES, FLAG_HAS_INCLINATION, FLAG_HAS_ORBIT, FLAG_IS_INNER_OF_HIERARCHY, NO_PARENT, decodeBinaries,
  type BinaryElements, type PairEnd,
} from '../../../src/catalog-format/binaries/binaries-format';
import { multiplesRow } from '../../catalog/companions/multiples-fixture';
import type { EclipsingPairs, PairRelation } from '../../catalog/companions/record-index/pair-ends-pure';
import { ORBIT } from '../pair-fixture';
import { encodeRuntimeBinaries, multiplesHandshake } from './runtime-binaries-pure';

const AB = '00000+0000-AB';
const CD = '00000+0000-CD';

const relation = (systemId: string, primary: number, secondary: number, parent: string | null = null): PairRelation =>
  ({ systemId, primary, secondary, parent });

function rowsOf(systemId: string, elements: Partial<BinaryElements> = {}) {
  return [
    multiplesRow({ systemId, comp: 'A', orbitRole: 'primary', ...elements }),
    multiplesRow({ systemId, comp: 'B', orbitRole: 'secondary', ...elements }),
  ];
}

function encode(rows: ReturnType<typeof rowsOf>, relations: PairRelation[], eclipsing: EclipsingPairs = new Map()) {
  const { bytes, counts } = encodeRuntimeBinaries(rows, { relations, eclipsing });
  return { records: decodeBinaries(bytes.slice().buffer), counts };
}

describe('encodeRuntimeBinaries', () => {
  it('writes one record per relation, in their order, and none for a pair that is no relation', () => {
    const { records } = encode([...rowsOf(AB), ...rowsOf(CD), ...rowsOf('00000+0000-EF')], [relation(CD, 3, 4), relation(AB, 1, 2)]);
    expect(records.map((r) => [r.primaryIdx, r.secondaryIdx])).toEqual([[3, 4], [1, 2]]);
  });

  it('points a nested relation at its parent’s record', () => {
    const { records, counts } = encode([...rowsOf(AB), ...rowsOf(CD)], [relation(AB, 1, 2), relation(CD, 2, 3, AB)]);
    expect(records.map((r) => [r.parentRelation, r.flags])).toEqual([[NO_PARENT, 0], [0, FLAG_IS_INNER_OF_HIERARCHY]]);
    expect(counts.pairs_inner_of_hierarchy).toBe(1);
  });

  it('sets has_orbit only with all six elements, and has_inclination only with it', () => {
    const flags = (elements: Partial<BinaryElements>) => encode(rowsOf(AB, elements), [relation(AB, 1, 2)]).records[0].flags;
    expect(flags(ORBIT)).toBe(FLAG_HAS_ORBIT);
    expect(flags({ ...ORBIT, iRad: 1 })).toBe(FLAG_HAS_ORBIT | FLAG_HAS_INCLINATION);
    for (const missing of ['pDays', 'tJd', 'e', 'aAU', 'omegaRad', 'q'] as const) {
      expect(flags({ ...ORBIT, iRad: 1, [missing]: null }), missing).toBe(0);
    }
  });

  it('flags the end the catalogue says eclipses', () => {
    const eclipsing = new Map([[CD, new Set<PairEnd>(['secondary'])]]);
    const { records, counts } = encode([...rowsOf(AB), ...rowsOf(CD)], [relation(AB, 1, 2), relation(CD, 3, 4)], eclipsing);
    expect(records.map((r) => r.flags)).toEqual([0, FLAG_ECLIPSES.secondary]);
    expect(counts.pairs_eclipsing).toBe(1);
  });

  it('refuses a relation multiples.tsv has no row for, or whose parent is no relation', () => {
    expect(() => encode([], [relation(AB, 1, 2)])).toThrow(/no primary row for 00000\+0000-AB/);
    expect(() => encode(rowsOf(CD), [relation(CD, 1, 2, AB)])).toThrow(/parent 00000\+0000-AB is no relation/);
  });
});

describe('multiplesHandshake', () => {
  it('passes on the same multiples.tsv and refuses another', () => {
    expect(multiplesHandshake('a'.repeat(40), 'a'.repeat(40)).kind).toBe('pass');
    expect(multiplesHandshake('a'.repeat(40), 'b'.repeat(40))).toMatchObject({
      kind: 'fail', message: expect.stringMatching(/build:catalog/),
    });
  });
});
