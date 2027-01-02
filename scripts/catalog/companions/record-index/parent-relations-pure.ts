// Each pair's parent pair and the outer-before-inner walk over them. See README.md#the-parent-re-home.

import { hasRenderableOrbit } from '../../../../src/catalog-format/binaries/binaries-format';
import { parentComponentToken } from '../../../binaries/component-tokens-pure';
import type { MultiplesPair } from '../../../binaries/pairs-pure';

function parentRank(pair: MultiplesPair): readonly [number, number] {
  return [hasRenderableOrbit(pair.elements) ? 0 : 1, pair.elements.sepArcsec ?? Infinity];
}

function ranksBefore(a: readonly [number, number], b: readonly [number, number]): boolean {
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
}

/** Each pair's parent: the best-ranked other pair of its WDS system that
 *  lists its primary token's parent (Algol Aa1,Aa2 → the pair naming Aa),
 *  as an index into `pairs`; null for none. */
export function assignParentRelations(pairs: readonly MultiplesPair[]): (number | null)[] {
  const bySystem = new Map<string, Map<string, number[]>>();
  pairs.forEach((pair, i) => {
    let bucket = bySystem.get(pair.wdsId);
    if (!bucket) bySystem.set(pair.wdsId, (bucket = new Map()));
    for (const tok of [pair.primaryComp, pair.secondaryComp]) {
      const list = bucket.get(tok);
      if (list) list.push(i);
      else bucket.set(tok, [i]);
    }
  });

  return pairs.map((pair, i) => {
    const parentTok = parentComponentToken(pair.primaryComp);
    if (parentTok === null) return null;
    const candidates = (bySystem.get(pair.wdsId)?.get(parentTok) ?? []).filter((j) => j !== i);
    if (candidates.length === 0) return null;
    return candidates.reduce((best, j) =>
      (ranksBefore(parentRank(pairs[j]), parentRank(pairs[best])) ? j : best));
  });
}

/** Outer-before-inner: each root in input order, then its subtree depth
 *  first; pairs whose parent link points nowhere come last. */
export function topologicalWalkOrder(parents: readonly (number | null)[]): number[] {
  const children = new Map<number, number[]>();
  parents.forEach((p, i) => {
    if (p === null) return;
    const list = children.get(p);
    if (list) list.push(i);
    else children.set(p, [i]);
  });
  const order: number[] = [];
  const visited = new Array<boolean>(parents.length).fill(false);
  const visit = (i: number): void => {
    if (visited[i]) return;
    visited[i] = true;
    order.push(i);
    for (const c of children.get(i) ?? []) visit(c);
  };
  parents.forEach((p, i) => { if (p === null) visit(i); });
  parents.forEach((_, i) => visit(i));
  return order;
}
