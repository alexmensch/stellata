// Which resolved pairs are relations, each one's parent, and what became of every pair. See README.md.

import { hasRenderableOrbit } from '../../../../src/catalog-format/binaries/binaries-format';
import { compoundContains, relatedHier } from '../../../binaries/component-tokens-pure';
import type { MultiplesPair } from '../../../binaries/pairs-pure';
import { distinctEnds, type PairEnds, type PairRelation } from '../record-index/pair-ends-pure';
import type { ResolvedPair } from '../record-index/pair-resolution-pure';
import { topologicalWalkOrder } from '../record-index/parent-relations-pure';

/** README.md#runtime-pairs-lineage. `kept` is the index of the pair that won the relation. */
export type PairFate =
  | { readonly kind: 'emitted'; readonly primary: number; readonly secondary: number }
  | { readonly kind: 'primary-unresolved' | 'secondary-unresolved' | 'degenerate-idx' }
  | { readonly kind: 'same-relation-alias' | 'duplicate-relation'; readonly kept: number };

/** README.md#shared-slots-and-duplicate-relations */
export function sameRelationAlias(a: MultiplesPair, b: MultiplesPair): boolean {
  const alias = (x: string, y: string): boolean => relatedHier(x, y) || compoundContains(x, y);
  return alias(a.primaryComp, b.primaryComp) && alias(a.secondaryComp, b.secondaryComp);
}

const relationKey = (ends: PairEnds): string => `${ends.primary},${ends.secondary}`;

/** The pair each relation keeps, by its two records: README.md#shared-slots-and-duplicate-relations. */
function relationWinners(resolved: readonly ResolvedPair[], walk: readonly number[]): Map<string, number> {
  const winners = new Map<string, number>();
  const onOrbit = (i: number): boolean => hasRenderableOrbit(resolved[i].pair.elements);
  for (const i of walk) {
    const { rendered } = resolved[i];
    if (!distinctEnds(rendered)) continue;
    const incumbent = winners.get(relationKey(rendered));
    if (incumbent === undefined || (onOrbit(i) && !onOrbit(incumbent))) winners.set(relationKey(rendered), i);
  }
  return winners;
}

function pairFate(resolved: readonly ResolvedPair[], i: number, winners: ReadonlyMap<string, number>): PairFate {
  const { pair, rendered } = resolved[i];
  if (rendered.primary === null) return { kind: 'primary-unresolved' };
  if (rendered.secondary === null) return { kind: 'secondary-unresolved' };
  if (!distinctEnds(rendered)) return { kind: 'degenerate-idx' };
  const kept = winners.get(relationKey(rendered));
  if (kept === undefined || kept === i) return { kind: 'emitted', primary: rendered.primary, secondary: rendered.secondary };
  return { kind: sameRelationAlias(pair, resolved[kept].pair) ? 'same-relation-alias' : 'duplicate-relation', kept };
}

/** `relations` runs outer before inner; `fates` is in `resolved`'s order. */
export function decideRelations(
  resolved: readonly ResolvedPair[],
): { readonly relations: readonly PairRelation[]; readonly fates: readonly PairFate[] } {
  const walk = topologicalWalkOrder(resolved.map((r) => r.parent));
  const winners = relationWinners(resolved, walk);
  const fates = resolved.map((_, i) => pairFate(resolved, i, winners));
  const relations = walk.flatMap((i): PairRelation[] => {
    const fate = fates[i];
    if (fate.kind !== 'emitted') return [];
    const { pair, parent } = resolved[i];
    return [{
      systemId: pair.systemId, primary: fate.primary, secondary: fate.secondary,
      parent: parent !== null && fates[parent].kind === 'emitted' ? resolved[parent].pair.systemId : null,
    }];
  });
  return { relations, fates };
}
