// Each multiples.tsv pair's two ends as catalog records, resolved once for every post-sort reader. See README.md.

import { composeSyntheticId, parentComponentToken } from '../../../binaries/component-tokens-pure';
import type { MultiplesPair } from '../../../binaries/pairs-pure';
import { resolveMultiplesIdx, type CatalogRowIndexMap } from './catalog-row-index-map-pure';
import type { PairEnds } from './pair-ends-pure';
import { assignParentRelations, topologicalWalkOrder } from './parent-relations-pure';

export interface ResolvedPair {
  readonly pair: MultiplesPair;
  /** Each end through its own row's identifiers. */
  readonly own: PairEnds;
  /** README.md#the-parent-re-home. */
  readonly rendered: PairEnds;
  /** The pair it nests inside, as an index into the resolved pairs; null for none. */
  readonly parent: number | null;
}

function resolveEnd(
  systemId: string, gaia: string | null, hip: number | null, comp: string, map: CatalogRowIndexMap,
): number | null {
  return resolveMultiplesIdx(gaia, hip, composeSyntheticId(systemId, comp), map);
}

/** Walked outer-first, so a deeper nest takes its parent's re-homed slot. */
function reHomeInnerPrimaries(
  pairs: readonly MultiplesPair[],
  parents: readonly (number | null)[],
  own: readonly PairEnds[],
  map: CatalogRowIndexMap,
): PairEnds[] {
  const primary = own.map((e) => e.primary);
  for (const i of topologicalWalkOrder(parents)) {
    const parentI = parents[i];
    const { systemId, primaryComp, primaryOwnGaia, primaryOwnHip } = pairs[i];
    if (parentI === null || resolveEnd(systemId, primaryOwnGaia, primaryOwnHip, primaryComp, map) !== null) continue;
    const parentTok = parentComponentToken(primaryComp);
    const pp = pairs[parentI];
    let slot: number | null;
    if (parentTok !== null && pp.primaryComp === parentTok) slot = primary[parentI];
    else if (parentTok !== null && pp.secondaryComp === parentTok) slot = own[parentI].secondary;
    else throw new Error(`pair ${systemId}: parent pair ${pp.systemId} names no end ${parentTok ?? '(none)'}`);
    if (slot !== null) primary[i] = slot;
  }
  return own.map((e, i) => ({ primary: primary[i], secondary: e.secondary }));
}

export function resolvePairs(
  pairs: readonly MultiplesPair[],
  map: CatalogRowIndexMap,
): ResolvedPair[] {
  const own = pairs.map((p): PairEnds => ({
    primary: resolveEnd(p.systemId, p.primaryGaia, p.primaryHip, p.primaryComp, map),
    secondary: resolveEnd(p.systemId, p.secondaryGaia, p.secondaryHip, p.secondaryComp, map),
  }));
  const parents = assignParentRelations(pairs);
  const rendered = reHomeInnerPrimaries(pairs, parents, own, map);
  return pairs.map((pair, i) => ({ pair, own: own[i], rendered: rendered[i], parent: parents[i] }));
}
