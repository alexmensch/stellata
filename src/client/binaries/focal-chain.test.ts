import { describe, expect, it } from 'vitest';
import { type BinariesData } from './binaries-loader';
import { NO_PARENT } from '../../catalog-format/binaries/binaries-format';
import { makeBinaries, makeRelation } from './binary-relation-fixture';
import { focalChainRelationSet, slotDependencyRelationSet } from './focal-chain';

// Hierarchy: outer pair 0↔2 (relation 0), inner pair 0↔1 (relation 1,
// child of 0). Star 3 is an unrelated control.
const HIERARCHY: BinariesData = {
  version: 1,
  relations: [
    makeRelation({ primaryIdx: 0, secondaryIdx: 2, parentRelation: NO_PARENT }),
    makeRelation({ primaryIdx: 0, secondaryIdx: 1, parentRelation: 0 }),
  ],
  primaryIdxToRelations: new Map([[0, [0, 1]]]),
  secondaryIdxToRelations: new Map([[1, [1]], [2, [0]]]),
};

describe('focalChainRelationSet', () => {
  it('is empty for a null focal or no membership', () => {
    expect(focalChainRelationSet(HIERARCHY, null).size).toBe(0);
    expect(focalChainRelationSet(HIERARCHY, 3).size).toBe(0);
  });

  it('collects every relation writing the focal slot', () => {
    expect(focalChainRelationSet(HIERARCHY, 0)).toEqual(new Set([0, 1]));
  });

  it('walks parentRelation ancestors from a focused inner secondary', () => {
    // Star 1 is the inner secondary (relation 1); its parent is relation 0.
    expect(focalChainRelationSet(HIERARCHY, 1)).toEqual(new Set([1, 0]));
  });

  it('a focused outer secondary pulls only its own relation', () => {
    expect(focalChainRelationSet(HIERARCHY, 2)).toEqual(new Set([0]));
  });
});

describe('slotDependencyRelationSet', () => {
  // Two siblings share primary 0: pair 0↔1 walks before pair 0↔2, so the
  // walk has already moved 0 by pair 0↔1's split when it places 2.
  const SIBLINGS = makeBinaries([
    makeRelation({ primaryIdx: 0, secondaryIdx: 1 }),
    makeRelation({ primaryIdx: 0, secondaryIdx: 2 }),
  ]);

  it('agrees with focalChainRelationSet on a pure hierarchy', () => {
    for (const idx of [0, 1, 2, 3]) {
      expect(slotDependencyRelationSet(HIERARCHY, [0, 1], idx))
        .toEqual(focalChainRelationSet(HIERARCHY, idx));
    }
  });

  it('adds the earlier sibling that moves a shared primary', () => {
    expect(focalChainRelationSet(SIBLINGS, 2)).toEqual(new Set([1]));
    expect(slotDependencyRelationSet(SIBLINGS, [0, 1], 2)).toEqual(new Set([0, 1]));
  });

  it('drops a later sibling, which writes the primary only after the star is placed', () => {
    expect(slotDependencyRelationSet(SIBLINGS, [0, 1], 1)).toEqual(new Set([0]));
    expect(slotDependencyRelationSet(SIBLINGS, [0, 1], 0)).toEqual(new Set([0, 1]));
  });

  it('only follows relations the walk runs', () => {
    expect(slotDependencyRelationSet(SIBLINGS, [1], 2)).toEqual(new Set([1]));
    expect(slotDependencyRelationSet(SIBLINGS, [], 2).size).toBe(0);
  });
});
