import { describe, expect, it } from 'vitest';

import type { PairDisposition } from '../pair-review-dispositions-pure';
import { A, B, links, ON_B, SEPARATIONS } from '../merge-derivation/merge-links-fixture';
import { placeHips, type HipPlacement } from './hip-placement-pure';
import { printedGl, rosterSeeds, seedHds, seedPlaces, type SeedLinks, type SpineRoster } from './seed-records-pure';

const pairLinks = (position = ON_B as typeof ON_B | null) => ({
  links: links({}), hipEntries: new Map([[10, [A, B]], [20, ['2-2-2']]]), positionWitness: () => position,
});
const seedLinks = (): SeedLinks => ({
  ...pairLinks(), hdHr: new Map(), cns5ByHip: new Map(), v70aByHd: new Map(), cns5BySource: new Map(), cns5ByGj: new Map(),
});
const disposition = (keepEntry: string, entries: readonly string[] = [A, B]) =>
  ({ hip: 10, entries, keepEntry, basis: 'hip2_position', evidence: 'x' }) as unknown as PairDisposition;
const roster = (tycs: Record<string, number>, hips: Record<number, number>): SpineRoster => ({
  lineOfTyc: (tyc) => tycs[tyc] ?? null, lineOfHip: (hip) => hips[hip] ?? null,
});

describe('placeHips', () => {
  it('takes the only entry, the witnessed one of a pair, and no entry for a HIP Tycho-2 lacks', () => {
    const placed = placeHips([10, 20, 30], pairLinks(), new Map());
    expect(placed.get(10)).toEqual({ kind: 'witnessed', entry: B, witness: { by: 'position', separations: SEPARATIONS } });
    expect(placed.get(20)).toEqual({ kind: 'sole', entry: '2-2-2' });
    expect(placed.get(30)).toEqual({ kind: 'no-entry' });
  });

  it('queues a pair nothing decides, on no entry', () => {
    const queued = placeHips([10], pairLinks(null), new Map()).get(10)!;
    expect(queued.kind).toBe('queued');
    expect(seedPlaces([], new Map([[10, queued]]))).toEqual([{ tyc: null, hip: 10 }]);
  });

  it('lets a disposition decide over the witness, and refuses one restating another pair', () => {
    expect(placeHips([10], pairLinks(), new Map([[10, disposition(A)]])).get(10)).toMatchObject({ kind: 'disposed', entry: A });
    expect(() => placeHips([10], pairLinks(), new Map([[10, disposition(A, [A, '9-9-9'])]]))).toThrow(/review it again/);
  });

  it('refuses two HIPs on one entry, and a disposition for a HIP that is not listed', () => {
    const shared = { ...pairLinks(), hipEntries: new Map([[20, ['2-2-2']], [21, ['2-2-2']]]) };
    expect(() => placeHips([20, 21], shared, new Map())).toThrow(/HIP 20 and HIP 21 both sit on Tycho-2 entry 2-2-2/);
    expect(() => placeHips([20], pairLinks(), new Map([[10, disposition(A)]]))).toThrow(/does not list: 10/);
  });
});

describe('rosterSeeds', () => {
  const seedsOf = (placed: Map<number, HipPlacement>, r: SpineRoster) =>
    rosterSeeds(seedPlaces([A, B], placed), r, placed);

  it('carries a line with its HIP onto the other entry of the pair', () => {
    const placed = placeHips([10], pairLinks(), new Map());
    expect([...seedsOf(placed, roster({ [A]: 0 }, { 10: 0 }))]).toEqual([[0, { tyc: B, hip: 10 }]]);
  });

  it('leaves a line on its own entry where a disposition gives the HIP to a star of its own', () => {
    const placed = placeHips([10], pairLinks(), new Map([[10, disposition(B)]]));
    expect([...seedsOf(placed, roster({ [A]: 0 }, { 10: 0 }))]).toEqual([[0, { tyc: A, hip: null }]]);
  });

  it('keeps two lines on their own entries when the HIP moves between them', () => {
    const placed = placeHips([10], pairLinks(), new Map());
    expect([...seedsOf(placed, roster({ [A]: 0, [B]: 1 }, { 10: 0 }))])
      .toEqual(expect.arrayContaining([[0, { tyc: A, hip: null }], [1, { tyc: B, hip: 10 }]]));
  });
});

describe('a seed\'s cells', () => {
  it('takes IV/25\'s HD for the entry over the HIP\'s, and the HIP\'s where IV/25 has none', () => {
    expect(seedHds({ tyc: '2-2-2', hip: 10 }, seedLinks(), new Set())).toEqual([300]);
    expect(seedHds({ tyc: A, hip: 10 }, seedLinks(), new Set())).toEqual([100]);
  });

  it('leaves out a HIP\'s HD that an entry with no HIP holds', () => {
    expect(seedHds({ tyc: A, hip: 10 }, seedLinks(), new Set([100]))).toEqual([]);
  });

  it('spells a V/70A entry with its own prefix and its first component', () => {
    expect(printedGl({ name: 'Gl 25', comp: 'AB' })).toBe('Gl 25A');
    expect(printedGl({ name: 'NN 3417', comp: '' })).toBe('GJ 3417');
    expect(printedGl({ name: 'Wo 9722', comp: 'B' })).toBe('GJ 9722B');
  });
});
