// The identity propagations: one letter one star across a system's rows, ρ = 0 blends, synthesized-pair seeds, parent stars, downward re-homing. See README.md.

import {
  canonicalCompLetter, componentKey, isComponentToken, parentComponentToken, primaryLine, subcomponentTopLetter, type ComponentKey,
} from '../component-tokens-pure';
import type { WdsPair } from '../../wds/wds-pure';
import {
  componentSourceLetters, findOwningPair, inheritAs, ownGaia, pairsByDiscoverer, priorityOf, working,
  type Bound, type DecomposedPair, type Draft, type DraftPair, type GaiaBinding, type RefusalSite, type ResolvedComponent,
} from './components-pure';
import { inheritedFrom, type IdOrigin, type InheritanceKind } from '../multiples-record-pure';
import type { StarAssignment } from './assignment/star-assignment-pure';
import { viaOfRank, type StarBinder } from './star-value-pure';

/** Each draft with the pair row that produced it, the site a refusal cites. */
function sited(pairs: readonly DraftPair[]): { c: Draft; site: RefusalSite }[] {
  return pairs.flatMap(({ pair, primary, secondary }) => [
    { c: primary, site: { pair, component: primary.component } },
    { c: secondary, site: { pair, component: secondary.component } },
  ]);
}

/** Each donor's strongest-tier source and first HIP, grouped under `donorKey`
 *  (null: no donor), filled into every heir's gaps under its own key; `origin`
 *  is what an heir records for an identifier the donor holds. */
function inheritWithin(
  pairs: readonly DraftPair[], donorKey: (c: Draft) => ComponentKey | null, isHeir: (c: Draft) => boolean,
  origin: (donor: Draft, held: IdOrigin) => IdOrigin, binder: StarBinder,
): void {
  const sources = new Map<ComponentKey, GaiaBinding>();
  const hips = new Map<ComponentKey, Bound<number>>();
  const all = sited(pairs);
  for (const { c } of all) {
    const key = donorKey(c);
    if (key === null) continue;
    const cur = sources.get(key);
    if (c.gaia !== null && (cur === undefined || priorityOf(c.gaia.via) < priorityOf(cur.via))) {
      sources.set(key, inheritAs(c.gaia, origin(c, c.gaia.origin)));
    }
    if (c.hip !== null && !hips.has(key)) hips.set(key, inheritAs(c.hip, origin(c, c.hip.origin)));
  }
  for (const { c, site } of all) {
    if (!isHeir(c)) continue;
    const key = componentKey(c.wdsId, c.component);
    const gaia = c.gaia === null ? sources.get(key) ?? null : null;
    const hip = c.hip === null ? hips.get(key) ?? null : null;
    if (gaia !== null) binder.inherit(c, { gaia, hip: null }, gaia.origin, site);
    if (hip !== null && c.hip === null) binder.inherit(c, { gaia: null, hip }, hip.origin, site);
  }
}

export function propagateWithinSystem(pairs: readonly DecomposedPair[], binder: StarBinder): readonly DecomposedPair[] {
  const w = working(pairs);
  inheritWithin(w.pairs, (c) => componentKey(c.wdsId, c.component), () => true, (_, held) => held, binder);
  inheritWithin(
    w.pairs,
    (c) => {
      const top = subcomponentTopLetter(c.component);
      return top !== null && primaryLine(top, c.component) ? componentKey(c.wdsId, top) : null;
    },
    (c) => c.component === c.component.toUpperCase() && c.component.length === 1,
    (donor) => inheritedFrom(donor.component, 'letter'),
    binder,
  );
  return w.pairs;
}

export function propagateBlendIdentity(
  pairs: readonly DecomposedPair[], binder: StarBinder,
): { pairs: readonly DecomposedPair[]; seeded: readonly ResolvedComponent[] } {
  const w = working(pairs);
  const seeded: Draft[] = [];
  for (const { pair, primary: p, secondary: s } of w.pairs) {
    if (pair.rhoLast === null || pair.rhoLast > 0) continue;
    if (s.gaia !== null || s.hip !== null || s.athyg !== null) continue;
    if (copyBinding(s, p, 'blend', { pair, component: s.component }, binder)) seeded.push(s);
  }
  return { pairs: w.pairs, seeded };
}

/** Gaia, then HIP, then AT-HYG row: what an in-system donor is ranked by. */
function strength(c: ResolvedComponent): number {
  return (c.gaia !== null ? 4 : 0) + (c.hip !== null ? 2 : 0) + (c.athyg !== null ? 1 : 0);
}

/** Fills only what `dst` lacks, each copy inherited from `src` by `how`; true when anything moved. */
function copyBinding(dst: Draft, src: ResolvedComponent, how: InheritanceKind, site: RefusalSite, binder: StarBinder): boolean {
  const origin = inheritedFrom(src.component, how);
  let changed = binder.inherit(dst, src, origin, site);
  if (dst.athyg === null && src.athyg !== null) {
    dst.athyg = inheritAs(src.athyg, origin);
    changed = true;
  }
  return changed;
}

/** A donor is read as the pass has left it: one seeded earlier in the walk donates what it was just given. */
export function seedSynthesizedComponentBindings(
  pairs: readonly DecomposedPair[], synthesizedPairs: readonly WdsPair[], binder: StarBinder,
): { pairs: readonly DecomposedPair[]; seeded: readonly ResolvedComponent[] } {
  const w = working(pairs);
  const all = sited(w.pairs);
  const out = w.components;
  const seeded: Draft[] = [];
  if (synthesizedPairs.length === 0) return { pairs: w.pairs, seeded };
  const index = pairsByDiscoverer(synthesizedPairs);

  const donors = new Map<ComponentKey, Draft>();
  for (const c of out) {
    if (strength(c) === 0) continue;
    const key = componentKey(c.wdsId, c.component);
    const cur = donors.get(key);
    if (cur === undefined || strength(c) > strength(cur)) donors.set(key, c);
  }
  const primaryByPair = new Map<WdsPair, Draft>();
  for (const { c, site } of all) {
    if (!c.isPrimary) continue;
    const pair = findOwningPair(c, index);
    if (pair === null) continue;
    if (c.gaia === null) {
      const parent = parentComponentToken(c.component);
      const donor = parent === null ? undefined : donors.get(componentKey(c.wdsId, parent));
      if (donor !== undefined && copyBinding(c, donor, 'parent', site, binder)) seeded.push(c);
    }
    primaryByPair.set(pair, c);
  }
  for (const { c, site } of all) {
    if (c.isPrimary) continue;
    const pair = findOwningPair(c, index);
    if (pair === null || c.gaia !== null) continue;
    const primary = primaryByPair.get(pair);
    if (primary !== undefined && copyBinding(c, primary, 'partner', site, binder)) seeded.push(c);
  }
  return { pairs: w.pairs, seeded };
}

/** A sub-letter left unbound inherits its parent token's binding (20312's
 *  Aa/Ab follow A, not sibling BC). Only over `onlyWdsIds`, the systems
 *  enforcement touched: across untouched systems it would seat siblings on
 *  one source, which the writer cannot place twice. */
export function inheritDownwardParentBindings(
  pairs: readonly DecomposedPair[], onlyWdsIds: ReadonlySet<string>, binder: StarBinder,
): { pairs: readonly DecomposedPair[]; seeded: readonly ResolvedComponent[] } {
  const w = working(pairs);
  const bound = new Map<ComponentKey, { gaia: GaiaBinding; hip: Bound<number> | null }>();
  const canon: { token: string; c: Draft; site: RefusalSite }[] = [];
  for (const { pair, primary: p, secondary: s } of w.pairs) {
    if (!onlyWdsIds.has(pair.wdsId)) continue;
    for (const [token, c] of [[p.component, p], [canonicalCompLetter(p.component, s.component), s]] as const) {
      canon.push({ token, c, site: { pair, component: c.component } });
      const key = componentKey(pair.wdsId, token);
      if (c.gaia !== null && !bound.has(key)) bound.set(key, { gaia: c.gaia, hip: c.hip });
    }
  }
  const seeded: Draft[] = [];
  for (const { token, c, site } of canon) {
    if (c.gaia !== null || !isComponentToken(token)) continue;
    const parent = parentComponentToken(token);
    if (parent === null) continue;
    const binding = bound.get(componentKey(c.wdsId, parent));
    if (binding === undefined) continue;
    if (binder.inherit(c, binding, inheritedFrom(parent, 'parent'), site)) seeded.push(c);
  }
  return { pairs: w.pairs, seeded };
}

/** README.md#the-order-of-the-passes. Holders are read before the pass binds, so unbound siblings all take the source. */
export function inheritParentStars(
  pairs: readonly DecomposedPair[], assignment: Pick<StarAssignment, 'starOf'>, binder: StarBinder,
): { pairs: readonly DecomposedPair[]; seeded: readonly ResolvedComponent[] } {
  const holders = componentSourceLetters(pairs);
  const w = working(pairs);
  const seeded: Draft[] = [];
  for (const { c, site } of sited(w.pairs)) {
    if (c.gaia !== null || !isComponentToken(c.component)) continue;
    const parent = parentComponentToken(c.component);
    if (parent === null) continue;
    const star = assignment.starOf(c.wdsId, parent);
    if (star === null) continue;
    const held = holders.get(c.wdsId)?.get(star.source) ?? [];
    if (held.some((t) => t !== c.component && parentComponentToken(t) === parent)) continue;
    const origin = inheritedFrom(parent, 'parent');
    if (binder.inherit(c, { gaia: inheritAs(ownGaia(star.source, viaOfRank(star.rank)), origin), hip: null }, origin, site)) seeded.push(c);
  }
  return { pairs: w.pairs, seeded };
}

/** Re-spreads within each system when a seeding pass moved anything. */
export function smearIfSeeded(
  result: { pairs: readonly DecomposedPair[]; seeded: readonly ResolvedComponent[] }, binder: StarBinder,
): readonly DecomposedPair[] {
  return result.seeded.length > 0 ? propagateWithinSystem(result.pairs, binder) : result.pairs;
}

/** One letter one star across each system, then the ρ = 0 blend convention. */
export function propagateIdentities(pairs: readonly DecomposedPair[], binder: StarBinder): readonly DecomposedPair[] {
  return smearIfSeeded(propagateBlendIdentity(propagateWithinSystem(pairs, binder), binder), binder);
}
