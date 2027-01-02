import { describe, expect, it } from 'vitest';

import { ORBIT, pair } from '../../../binaries/pair-fixture';
import type { MultiplesPair } from '../../../binaries/pairs-pure';
import type { CatalogRowIndexMap } from '../record-index/catalog-row-index-map-pure';
import { resolvePairs } from '../record-index/pair-resolution-pure';
import { decideRelations, sameRelationAlias, type PairFate } from './relations-pure';

function map(over: Partial<CatalogRowIndexMap> = {}): CatalogRowIndexMap {
  return { byGaia: { 1: 100, 2: 200, 3: 300, 4: 400 }, byHip: {}, bySynth: {}, ...over };
}

/** Decides pairs nested as `parents` says, top-level by default. */
function decide(pairs: MultiplesPair[], m: CatalogRowIndexMap = map(), parents: (number | null)[] = pairs.map(() => null)) {
  return decideRelations(resolvePairs(pairs, m).map((r, i) => ({ ...r, parent: parents[i] })));
}

function kinds(decided: { readonly fates: readonly PairFate[] }): string[] {
  return decided.fates.map((f) => f.kind);
}

describe('decideRelations', () => {
  it('drops a pair whose primary or secondary resolves to no record', () => {
    expect(kinds(decide([pair(undefined, { primaryGaia: '999' })]))).toEqual(['primary-unresolved']);
    expect(kinds(decide([pair(undefined, { secondaryGaia: '999' })]))).toEqual(['secondary-unresolved']);
  });

  it('drops a pair whose two ends resolve to one record, by gaia or by a shared HIP', () => {
    expect(kinds(decide([pair(undefined, { secondaryGaia: '1' })]))).toEqual(['degenerate-idx']);
    const sharedHip = { primaryGaia: null, primaryHip: 36850, secondaryGaia: null, secondaryHip: 36850 };
    expect(kinds(decide([pair(undefined, sharedHip)], map({ byGaia: {}, byHip: { 36850: 100 } }))))
      .toEqual(['degenerate-idx']);
  });

  it('a secondary sharing the primary’s id retries its synth record before reading as degenerate', () => {
    const synth = { bySynth: { 'synth-00000+0000-B': 555 } };
    expect(kinds(decide([pair(undefined, { secondaryGaia: '1' })], map(synth)))).toEqual(['emitted']);
    const sharedHip = { primaryGaia: null, primaryHip: 36850, secondaryGaia: null, secondaryHip: 36850 };
    expect(kinds(decide([pair(undefined, sharedHip)], map({ byGaia: {}, byHip: { 36850: 100 }, ...synth }))))
      .toEqual(['emitted']);
  });

  it('re-homes a pair-mate-inherited secondary onto its own synth record (04049-3527 BC)', () => {
    // C carries A's source (an AC pair-mate), not the pair primary B's.
    const { relations } = decide(
      [pair('00000+0000-BC', { primaryGaia: '2', secondaryGaia: '1' })],
      map({ bySynth: { 'synth-00000+0000-C': 340 } }),
    );
    expect(relations[0]).toMatchObject({ primary: 200, secondary: 340 });
  });

  it('re-homes a blended wide-pair primary onto its own synth record (Castor BC)', () => {
    const { relations } = decide(
      [pair('00000+0000-BC')],
      map({ byGaia: { 1: 100, 2: 320 }, bySynth: { 'synth-00000+0000-B': 179 } }),
    );
    expect(relations[0]).toMatchObject({ primary: 179, secondary: 320 });
  });

  it('keeps a primary whose synth record is its own id-first resolve', () => {
    const { relations } = decide(
      [pair('00000+0000-BC')],
      map({ byGaia: { 1: 179, 2: 320 }, bySynth: { 'synth-00000+0000-B': 179 } }),
    );
    expect(relations[0].primary).toBe(179);
  });

  it('a duplicate relation of disjoint letters is a collapse, of related ones an alias, each naming the kept pair', () => {
    const m = map({ byGaia: { 1: 100, 2: 320 } });
    expect(decide([pair('00000+0000-AC'), pair('00000+0000-BC')], m).fates)
      .toEqual([{ kind: 'emitted', primary: 100, secondary: 320 }, { kind: 'duplicate-relation', kept: 0 }]);
    // 18025+4414: AB and Aa,B name one link at two granularities.
    expect(decide([pair('00000+0000-AB'), pair('00000+0000-Aa,B')], m).fates)
      .toEqual([{ kind: 'emitted', primary: 100, secondary: 320 }, { kind: 'same-relation-alias', kept: 0 }]);
  });

  it('a duplicate relation keeps the orbit-bearing member over an earlier element-less one', () => {
    const { relations, fates } = decide(
      [pair('00000+0000-AC'), pair('00000+0000-BC', ORBIT)],
      map({ byGaia: { 1: 100, 2: 320 } }),
    );
    expect(fates).toEqual([{ kind: 'duplicate-relation', kept: 1 }, { kind: 'emitted', primary: 100, secondary: 320 }]);
    expect(relations.map((r) => r.systemId)).toEqual(['00000+0000-BC']);
  });

  it('lists a parent before its child, whatever the input order', () => {
    const { relations } = decide([
      pair('A-EF', { primaryGaia: '4', secondaryGaia: '3' }),
      pair('A-CD', { primaryGaia: '3', secondaryGaia: '4' }),
      pair('A-AB'),
    ], map(), [1, 2, null]);
    expect(relations.map((r) => [r.systemId, r.parent])).toEqual([['A-AB', null], ['A-CD', 'A-AB'], ['A-EF', 'A-CD']]);
  });

  it('nests by the parents the pair resolution finds (Algol)', () => {
    const resolved = resolvePairs(
      [pair('03082+4057-Aa1,Aa2', { secondaryGaia: '3' }), pair('03082+4057-Aa,Ab')], map(),
    );
    expect(decideRelations(resolved).relations).toEqual([
      { systemId: '03082+4057-Aa,Ab', primary: 100, secondary: 200, parent: null },
      { systemId: '03082+4057-Aa1,Aa2', primary: 100, secondary: 300, parent: '03082+4057-Aa,Ab' },
    ]);
  });

  it('a child whose parent was dropped is top-level', () => {
    const decided = decide(
      [pair('A-AB', { secondaryGaia: '999' }), pair('A-CD', { primaryGaia: '2', secondaryGaia: '3' })], map(), [null, 0],
    );
    expect(kinds(decided)).toEqual(['secondary-unresolved', 'emitted']);
    expect(decided.relations).toEqual([{ systemId: 'A-CD', primary: 200, secondary: 300, parent: null }]);
  });

  it('a WDS-truncated secondary resolves through its canonical synth key (Algol Aa1,2)', () => {
    const decided = decide(
      [pair('03082+4057-Aa1,2', { primaryGaia: null, primaryHip: 14576, secondaryGaia: null })],
      { byGaia: {}, byHip: { 14576: 100 }, bySynth: { 'synth-03082+4057-Aa2': 200 } },
    );
    expect(kinds(decided)).toEqual(['emitted']);
  });

  it('an identifier-less secondary resolves through its synthetic id (Algol Aa,Ab)', () => {
    const { relations } = decide(
      [pair('03082+4057-Aa,Ab', { primaryGaia: null, primaryHip: 14576, secondaryGaia: null })],
      { byGaia: {}, byHip: { 14576: 100 }, bySynth: { 'synth-03082+4057-Ab': 200 } },
    );
    expect(relations[0]).toMatchObject({ primary: 100, secondary: 200 });
  });
});

describe('sameRelationAlias', () => {
  const comps = (primaryComp: string, secondaryComp: string): MultiplesPair =>
    pair(undefined, { primaryComp, secondaryComp });

  it('equal tokens, a hierarchy ancestor, or compound containment alias', () => {
    expect(sameRelationAlias(comps('A', 'B'), comps('A', 'B'))).toBe(true);
    expect(sameRelationAlias(comps('A', 'B'), comps('Aa', 'B'))).toBe(true);
    // Tegmine 08122+1739: AC vs AB,C; 18443+3940: BC vs AB,CD.
    expect(sameRelationAlias(comps('A', 'C'), comps('AB', 'C'))).toBe(true);
    expect(sameRelationAlias(comps('B', 'C'), comps('AB', 'CD'))).toBe(true);
  });

  it('disjoint letters on either side are a real collapse', () => {
    // θ¹ Ori: Bb,Bc vs Ba,Bc.
    expect(sameRelationAlias(comps('Bb', 'Bc'), comps('Ba', 'Bc'))).toBe(false);
    expect(sameRelationAlias(comps('A', 'C'), comps('A', 'E'))).toBe(false);
  });
});
