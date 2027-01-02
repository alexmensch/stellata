import { describe, expect, it } from 'vitest';

import { distinctEnds, parseCatalogPairEnds, serializeCatalogPairEnds } from './pair-ends-pure';

const SHA1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
const PAIRS = new Map([
  ['03082+4057-Aa,Ab', { primary: 300, secondary: 400 }],
  ['03082+4057-Aa1,Aa2', { primary: 300, secondary: 500 }],
  ['03082+4057-AB', { primary: 300, secondary: null }],
]);
const RELATIONS = [
  { systemId: '03082+4057-Aa,Ab', primary: 300, secondary: 400, parent: null },
  { systemId: '03082+4057-Aa1,Aa2', primary: 300, secondary: 500, parent: '03082+4057-Aa,Ab' },
];
const ENDS = { multiplesSha1: SHA1, pairs: PAIRS, relations: RELATIONS, eclipsing: new Map([['03082+4057-Aa,Ab', new Set(['primary' as const])]]) };
const FILE = { multiplesSha1: SHA1, pairs: { 'X-AB': [1, 2], 'X-CD': [3, null] }, relations: [['X-AB', null]], eclipsing: {} };

describe('parseCatalogPairEnds', () => {
  it('reads back what the serializer writes', () => {
    expect(parseCatalogPairEnds(serializeCatalogPairEnds(ENDS))).toEqual(ENDS);
  });

  it('throws on a missing section or a missing or malformed sha1', () => {
    expect(() => parseCatalogPairEnds(JSON.stringify({ multiplesSha1: SHA1 }))).toThrow(/pairs is missing/);
    expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, relations: undefined }))).toThrow(/relations is missing/);
    expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, eclipsing: undefined }))).toThrow(/eclipsing is missing/);
    expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, multiplesSha1: undefined }))).toThrow(/multiplesSha1/);
    expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, multiplesSha1: 'x' }))).toThrow(/multiplesSha1/);
  });

  it('throws on a relation that is malformed, no pair of two records, repeated or listed before its parent', () => {
    const parse = (relations: unknown) => () => parseCatalogPairEnds(JSON.stringify({ ...FILE, relations }));
    expect(parse([['X-AB']])).toThrow(/is not a pair and its parent/);
    expect(parse([['X-EF', null]])).toThrow(/is no pair of two records/);
    expect(parse([['X-CD', null]])).toThrow(/is no pair of two records/);
    expect(parse([['X-AB', null], ['X-AB', null]])).toThrow(/is listed twice/);
    expect(parse([['X-AB', 'X-CD']])).toThrow(/comes before its parent/);
  });

  it('writes no file it would refuse to read', () => {
    const write = (relations: typeof RELATIONS) => () => serializeCatalogPairEnds({ ...ENDS, relations, eclipsing: new Map() });
    expect(write([...RELATIONS].reverse())).toThrow(/comes before its parent/);
    expect(write([RELATIONS[0], RELATIONS[0]])).toThrow(/is listed twice/);
    expect(write([{ systemId: '03082+4057-AB', primary: 300, secondary: 400, parent: null }])).toThrow(/is no pair of two records/);
  });

  it('neither writes nor reads an eclipsing pair that is no relation, and refuses one naming no end', () => {
    expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, eclipsing: { 'X-CD': ['primary'] } }))).toThrow(/eclipsing names X-CD/);
    expect(() => serializeCatalogPairEnds({ ...ENDS, relations: [] })).toThrow(/eclipsing names 03082\+4057-Aa,Ab/);
    for (const stars of [[], ['third'], 'primary']) {
      expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, eclipsing: { 'X-AB': stars } })))
        .toThrow(/eclipsing\[X-AB\]/);
    }
  });

  it('throws on a cell that is not two record indices or nulls', () => {
    for (const cell of [[1], [1, 2, 3], [-1, 2], ['1', 2], 5]) {
      expect(() => parseCatalogPairEnds(JSON.stringify({ ...FILE, pairs: { 'X-AB': cell } })))
        .toThrow(/pairs\[X-AB\]/);
    }
  });
});

describe('distinctEnds', () => {
  it('holds only for two resolved, different records', () => {
    expect(distinctEnds({ primary: 1, secondary: 2 })).toBe(true);
    expect(distinctEnds({ primary: 1, secondary: 1 })).toBe(false);
    expect(distinctEnds({ primary: null, secondary: 2 })).toBe(false);
    expect(distinctEnds({ primary: 1, secondary: null })).toBe(false);
  });
});
