// Stage 2's per-component binding and the DecomposedPair every pass reads and returns. See README.md.

import { compoundContains, discovererKey, relatedHier, type DiscovererKey } from '../component-tokens-pure';
import type { AthygRow } from '../load/athyg-pure';
import { splitComponents, type WdsPair } from '../../wds/wds-pure';
import { OWN, RESOLVE_VIA, type GaiaVia, type IdOrigin, type ResolveVia } from '../multiples-record-pure';
import { groupBy, pushTo } from '../../util/map-buckets-pure';
import type { StarOwner } from './assignment/star-assignment-pure';
import type { StarRoute } from './star-value-pure';

export const STAGE2_GATES = ['orb6_hip_off_coord', 'star_of_other_letter'] as const;
export type Stage2Gate = (typeof STAGE2_GATES)[number];

export interface RefusalSite {
  readonly pair: WdsPair;
  /** As the components field writes it. */
  readonly component: string;
}

/** An ORB6 HIP whose position refutes it before any route runs. */
export type HipRefusal = RefusalSite & { readonly gate: 'orb6_hip_off_coord'; readonly hip: number };

/** A star a route or propagation found that the assignment gives another letter. */
export type StarRefusal = RefusalSite & {
  readonly gate: 'star_of_other_letter';
  readonly gaia: string | null;
  readonly hip: number | null;
  readonly owner: StarOwner;
  readonly route: StarRoute;
};

/** A candidate a Stage 2 gate refused for one side of one pair row. */
export type Stage2Refusal = HipRefusal | StarRefusal;

/** Lower is stronger evidence. */
export const RESOLVE_VIA_PRIORITY: ReadonlyMap<ResolveVia, number> = new Map(RESOLVE_VIA.map((tag, i) => [tag, i]));

export function priorityOf(via: ResolveVia): number {
  return RESOLVE_VIA_PRIORITY.get(via) as number;
}

/** An identifier and where the component came by it. */
export interface Bound<T> {
  readonly value: T;
  readonly origin: IdOrigin;
}

export function own<T>(value: T): Bound<T> {
  return { value, origin: OWN };
}

/** The same identifier, now held under `origin`. */
export function inheritAs<B extends Bound<unknown>>(b: B, origin: IdOrigin): B {
  return { ...b, origin };
}

/** A Gaia source, where the component came by it, and the tier that found it. */
export interface GaiaBinding extends Bound<string> {
  readonly via: GaiaVia;
}

export function ownGaia(value: string, via: GaiaVia): GaiaBinding {
  return { value, origin: OWN, via };
}

export function resolveViaOf(c: { readonly gaia: GaiaBinding | null }): GaiaVia | 'unresolved' {
  return c.gaia === null ? 'unresolved' : c.gaia.via;
}

export function valueOf<T>(b: Bound<T> | null): T | null {
  return b === null ? null : b.value;
}

/** The value only where the component earned it, not copied from a sibling. */
export function ownValue<T>(b: Bound<T> | null): T | null {
  return b !== null && b.origin.kind === 'own' ? b.value : null;
}

/** One side of one decomposing pair row, as Stage 2 bound it. */
export interface ResolvedComponent {
  readonly wdsId: string;
  readonly discoverer: string;
  /** As the components field writes it: a truncated secondary stays `"2"`. */
  readonly component: string;
  readonly isPrimary: boolean;
  readonly gaia: GaiaBinding | null;
  readonly hip: Bound<number> | null;
  /** The position-matched AT-HYG row, for a row whose identifiers no index reaches. */
  readonly athyg: Bound<AthygRow> | null;
}

/** A pass's working component. Its star — `gaia`, `hip` — changes only through `./star-value-pure.ts`. */
export type Draft = { -readonly [K in Exclude<keyof ResolvedComponent, StarField>]: ResolvedComponent[K] }
  & { readonly [K in StarField]: ResolvedComponent[K] };

type StarField = 'gaia' | 'hip';

export function unresolvedComponent(pair: WdsPair, component: string, isPrimary: boolean): ResolvedComponent {
  return {
    wdsId: pair.wdsId, discoverer: pair.discoverer, component, isPrimary,
    gaia: null, hip: null, athyg: null,
  };
}

export type PairsByDiscoverer = ReadonlyMap<DiscovererKey, readonly WdsPair[]>;

export function pairsByDiscoverer(pairs: readonly WdsPair[]): PairsByDiscoverer {
  return groupBy(pairs, (p) => discovererKey(p.wdsId, p.discoverer));
}

/** Not necessarily the row that produced `c`: README.md#choices-the-outputs-rest-on */
export function findOwningPair(c: ResolvedComponent, index: PairsByDiscoverer): WdsPair | null {
  const slot = c.isPrimary ? 0 : 1;
  for (const p of index.get(discovererKey(c.wdsId, c.discoverer)) ?? []) {
    const split = splitComponents(p.components);
    if (split !== null && split[slot] === c.component) return p;
  }
  return null;
}

/** One decomposing pair row and its two bound components: the record every
 *  stage keys its results on, Stage 2's own passes included. */
export interface DecomposedPair {
  readonly pair: WdsPair;
  /** The components field split as written. */
  readonly tokens: readonly [string, string];
  readonly primary: ResolvedComponent;
  readonly secondary: ResolvedComponent;
}

export interface DraftPair {
  readonly pair: WdsPair;
  readonly tokens: readonly [string, string];
  readonly primary: Draft;
  readonly secondary: Draft;
}

/** A pass's working copy: every component copied, so the input stays as it
 *  was. `components` views the same drafts, primary then secondary, in pair
 *  order: a pass reaches each through its pair, never by position. */
export interface Working {
  readonly pairs: readonly DraftPair[];
  readonly components: readonly Draft[];
}

/** wds_id → Gaia source → the letter tokens holding it. */
export type SourceLetters = ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>;

export function sourceLetters(holdings: Iterable<SourceHolding>): SourceLetters {
  const out = new Map<string, Map<string, string[]>>();
  for (const { wdsId, source, token } of holdings) {
    let bySource = out.get(wdsId);
    if (!bySource) out.set(wdsId, (bySource = new Map()));
    pushTo(bySource, source, token);
  }
  return out;
}

/** Each system's bound Gaia sources and the components holding them, in component order. */
export interface SourceHolding {
  readonly wdsId: string;
  readonly source: string;
  readonly token: string;
}

export function componentSourceHoldings(pairs: readonly DecomposedPair[]): readonly SourceHolding[] {
  return componentSides(pairs).flatMap(({ component: c }) => (
    c.gaia === null ? [] : [{ wdsId: c.wdsId, source: c.gaia.value, token: c.component }]
  ));
}

export function componentSourceLetters(pairs: readonly DecomposedPair[]): SourceLetters {
  return sourceLetters(componentSourceHoldings(pairs));
}

/** Whether a star other than `token`'s own, or its own parts, holds `source` in the system. */
export function heldByAnotherStar(letters: SourceLetters, wdsId: string, source: string, token: string): boolean {
  return (letters.get(wdsId)?.get(source) ?? []).some((t) => !relatedHier(t, token) && !compoundContains(t, token));
}

export function working(pairs: readonly DecomposedPair[]): Working {
  const out = pairs.map((p): DraftPair => ({ pair: p.pair, tokens: p.tokens, primary: { ...p.primary }, secondary: { ...p.secondary } }));
  return { pairs: out, components: componentsOf(out) as Draft[] };
}

/** A component with the pair row that produced it. */
export interface ComponentSide {
  readonly row: WdsPair;
  readonly component: ResolvedComponent;
}

/** Every component, primary then secondary, in pair order: the one order
 *  `componentsOf` and every index into it follow. */
export function componentSides(pairs: readonly DecomposedPair[]): readonly ComponentSide[] {
  return pairs.flatMap((p) => [{ row: p.pair, component: p.primary }, { row: p.pair, component: p.secondary }]);
}

export function componentsOf(pairs: readonly DecomposedPair[]): readonly ResolvedComponent[] {
  return componentSides(pairs).map((s) => s.component);
}

export function pairRows(pairs: readonly DecomposedPair[]): readonly WdsPair[] {
  return pairs.map((p) => p.pair);
}

/** Every pair row that splits, each side bound by `bind`. */
export function decompose(
  rows: readonly WdsPair[], bind: (pair: WdsPair, token: string, isPrimary: boolean) => ResolvedComponent,
): DecomposedPair[] {
  const out: DecomposedPair[] = [];
  for (const pair of rows) {
    const tokens = splitComponents(pair.components);
    if (tokens !== null) out.push({ pair, tokens, primary: bind(pair, tokens[0], true), secondary: bind(pair, tokens[1], false) });
  }
  return out;
}

export function freezePairs(pairs: readonly DecomposedPair[]): readonly DecomposedPair[] {
  return Object.freeze(pairs.map((p) => Object.freeze({
    pair: p.pair, tokens: p.tokens, primary: Object.freeze({ ...p.primary }), secondary: Object.freeze({ ...p.secondary }),
  })));
}
