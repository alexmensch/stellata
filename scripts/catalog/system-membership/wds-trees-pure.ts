// Each WDS system's tree of catalogue records, nested by component token, with records claimed by several WDS ids
// resolved first. See README.md#wds-trees.

import { angularSeparationArcsec, unitVectorFromRaDec, type UnitVector } from '../../../src/astro-core/equatorial-basis';
import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';
import type { GroupNode, SystemNode } from '../../../src/catalog-format/system-membership/system-membership-format';
import {
  compoundContains, isComponentToken, parentComponentToken, relatedHier, tokenLetters,
} from '../../binaries/component-tokens-pure';
import type { MultiplesPair } from '../../binaries/pairs-pure';
import { wdsIdPosition } from '../../wds/wds-pure';
import type { PairEnds } from '../companions/record-index/pair-ends-pure';

/** A record claimed by several WDS ids leaves each whose own coordinates lie farther than this from it. */
export const WDS_IDENTITY_MAX_ARCMIN = 30;

export interface WdsPairEnds {
  readonly pair: Pick<MultiplesPair, 'wdsId' | 'origin' | 'primaryComp' | 'secondaryComp'>;
  readonly rendered: PairEnds;
}

/** Where one WDS system puts a record: the component token it sits at, null for the root, and the rows of the pairs naming it. */
export interface WdsPlacement {
  readonly component: string | null;
  readonly pairs: readonly string[];
}

export interface WdsTree {
  readonly wdsId: string;
  readonly root: GroupNode;
  readonly placements: ReadonlyMap<number, WdsPlacement>;
}

/** What a WDS system says of a record that a gate set aside: the whole id, or one component token of it. README.md#wds-trees. */
export type WdsRefusal = {
  readonly record: number;
  readonly wdsId: string;
  /** The rows of the pairs naming the record under it. */
  readonly pairs: readonly string[];
} & (
  /** `wds-alone`: no other record of the system is left for it to join. */
  | { readonly kind: 'wds-identity' | 'wds-ambiguous' | 'wds-alone' }
  | { readonly kind: 'wds-token-conflict'; readonly component: string }
);

export function group(component: string | null, children: readonly SystemNode[]): GroupNode {
  return { kind: 'group', component, children };
}

/** Empty groups dropped and one-child groups replaced by the child; null when nothing is left. */
export function normalized(node: SystemNode): SystemNode | null {
  if (node.kind === 'record') return node;
  const children = node.children.map(normalized).filter((c): c is SystemNode => c !== null);
  if (children.length === 0) return null;
  if (children.length === 1) return children[0];
  return group(node.component, children);
}

/** Where a record standing for both ends of a pair sits: their nearest shared token, or the root (null). */
function sharedToken(a: string, b: string): string | null {
  if (!isComponentToken(a) || !isComponentToken(b)) return compoundContains(a, b) ? a : compoundContains(b, a) ? b : null;
  const ancestors = (t: string) => {
    const out: string[] = [];
    for (let p: string | null = t; p !== null; p = parentComponentToken(p)) out.push(p);
    return out;
  };
  const ofB = ancestors(b);
  return ancestors(a).find((t) => ofB.includes(t)) ?? null;
}

function tokenRank(a: string | null, b: string | null): number {
  if (a === null || b === null) return ascending(Number(a === null), Number(b === null));
  const compound = (t: string) => Number(!isComponentToken(t));
  return ascending(compound(a), compound(b)) || ascending(b.length, a.length) || compareCodeUnits(a, b);
}

function related(a: string | null, b: string | null): boolean {
  return a === null || b === null || relatedHier(a, b) || compoundContains(a, b) || compoundContains(b, a);
}

function smallestEnclosingCompound(token: string, tokens: readonly string[]): string | null {
  const letters = tokenLetters(token);
  const enclosing = tokens.filter((c) => {
    if (c === token || isComponentToken(c)) return false;
    const outer = tokenLetters(c);
    return outer.size > letters.size && [...letters].every((l) => outer.has(l));
  });
  enclosing.sort((a, b) => ascending(tokenLetters(a).size, tokenLetters(b).size) || compareCodeUnits(a, b));
  return enclosing[0] ?? null;
}

function parentToken(token: string, tokens: readonly string[], present: ReadonlySet<string>): string | null {
  if (isComponentToken(token)) {
    for (let p = parentComponentToken(token); p !== null; p = parentComponentToken(p)) if (present.has(p)) return p;
  }
  return smallestEnclosingCompound(token, tokens);
}

interface SystemTree {
  readonly root: SystemNode | null;
  readonly tokenOf: ReadonlyMap<number, string | null>;
  /** Each token a record is also reached under that is unrelated to the one it sits at. */
  readonly conflicts: readonly { readonly record: number; readonly component: string }[];
}

function systemTree(tokenRecords: ReadonlyMap<string | null, ReadonlySet<number>>): SystemTree {
  const tokens = [...tokenRecords.keys()].filter((t): t is string => t !== null).sort(compareCodeUnits);
  const present = new Set(tokens);
  const recordTokens = new Map<number, (string | null)[]>();
  for (const [t, rs] of tokenRecords) for (const r of rs) recordTokens.set(r, [...(recordTokens.get(r) ?? []), t]);

  const leaves = new Map<string | null, number[]>();
  const tokenOf = new Map<number, string | null>();
  const conflicts: { record: number; component: string }[] = [];
  for (const [r, ts] of [...recordTokens].sort((a, b) => ascending(a[0], b[0]))) {
    const at = [...ts].sort(tokenRank)[0];
    for (const t of ts) if (t !== null && !related(at, t)) conflicts.push({ record: r, component: t });
    leaves.set(at, [...(leaves.get(at) ?? []), r]);
    tokenOf.set(r, at);
  }
  const children = new Map<string | null, string[]>();
  for (const t of tokens) {
    const p = parentToken(t, tokens, present);
    children.set(p, [...(children.get(p) ?? []), t]);
  }
  const node = (t: string | null): GroupNode => group(t, [
    ...(leaves.get(t) ?? []).map((record): SystemNode => ({ kind: 'record', record })),
    ...(children.get(t) ?? []).map(node),
  ]);
  return { root: normalized(node(null)), tokenOf, conflicts };
}

/** Every WDS system with two or more records, in WDS-id order. `direction` is a record's unit vector from Sol. */
export function wdsTrees(
  pairs: readonly WdsPairEnds[],
  direction: (record: number) => UnitVector,
): { trees: WdsTree[]; refusals: WdsRefusal[] } {
  const bySystem = new Map<string, Map<string | null, Set<number>>>();
  /** Each record's claiming WDS ids, each with the rows of the pairs naming it there. */
  const claims = new Map<number, Map<string, string[]>>();
  for (const { pair, rendered } of pairs) {
    let tokens = bySystem.get(pair.wdsId);
    if (!tokens) bySystem.set(pair.wdsId, (tokens = new Map()));
    const tokenSet = (t: string | null) => {
      let set = tokens.get(t);
      if (!set) tokens.set(t, (set = new Set()));
      return set;
    };
    const ends = [[pair.primaryComp, rendered.primary], [pair.secondaryComp, rendered.secondary]] as const;
    const placed = rendered.primary !== null && rendered.primary === rendered.secondary
      ? [[sharedToken(pair.primaryComp, pair.secondaryComp), rendered.primary] as const]
      : ends;
    for (const [token] of ends) tokenSet(token);
    for (const [token, record] of placed) {
      if (record === null) continue;
      tokenSet(token).add(record);
      let ids = claims.get(record);
      if (!ids) claims.set(record, (ids = new Map()));
      ids.set(pair.wdsId, [...(ids.get(pair.wdsId) ?? []), pair.origin]);
    }
  }

  const pairsOf = (record: number, wdsId: string): readonly string[] => {
    const pairs = claims.get(record)?.get(wdsId);
    if (pairs === undefined) throw new Error(`system membership: no pair of ${wdsId} names record ${record}`);
    return pairs;
  };
  const refusals: WdsRefusal[] = [];
  const evicted = new Map<string, Set<number>>();
  const evict = (kind: 'wds-identity' | 'wds-ambiguous', wdsId: string, record: number) => {
    evicted.set(wdsId, (evicted.get(wdsId) ?? new Set()).add(record));
    refusals.push({ kind, record, wdsId, pairs: pairsOf(record, wdsId) });
  };
  for (const [record, ids] of claims) {
    if (ids.size < 2) continue;
    const kept = [...ids.keys()].filter((id) => {
      const at = wdsIdPosition(id);
      if (at === null) throw new Error(`system membership: WDS id ${id} has no parsable coordinates`);
      return angularSeparationArcsec(direction(record), unitVectorFromRaDec(at.raDeg, at.decDeg)) <= WDS_IDENTITY_MAX_ARCMIN * 60;
    });
    for (const id of ids.keys()) if (!kept.includes(id)) evict('wds-identity', id, record);
    if (kept.length > 1) for (const id of kept) evict('wds-ambiguous', id, record);
  }

  const trees: WdsTree[] = [];
  for (const [wdsId, system] of [...bySystem].sort((x, y) => compareCodeUnits(x[0], y[0]))) {
    const gone = evicted.get(wdsId);
    const tokens = new Map([...system].map(([t, rs]) => [t, new Set([...rs].filter((r) => !gone?.has(r)))]));
    const { root, tokenOf, conflicts } = systemTree(tokens);
    for (const { record, component } of conflicts) {
      refusals.push({ kind: 'wds-token-conflict', record, wdsId, component, pairs: pairsOf(record, wdsId) });
    }
    if (root === null) continue;
    if (root.kind === 'record') {
      refusals.push({ kind: 'wds-alone', record: root.record, wdsId, pairs: pairsOf(root.record, wdsId) });
      continue;
    }
    const placements = new Map([...tokenOf].map(([record, component]): [number, WdsPlacement] =>
      [record, { component, pairs: pairsOf(record, wdsId) }]));
    trees.push({ wdsId, root, placements });
  }
  return { trees, refusals };
}
