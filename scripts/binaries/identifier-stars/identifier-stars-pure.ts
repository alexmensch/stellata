// Whose star a component's Gaia source and HIP name, each copy followed to the component that earned it. See README.md.

import { canonicalCompLetter, compareAnchorRank, componentKey, compoundContains, primaryLine, wdsRootOf } from '../component-tokens-pure';
import type { GaiaFields, HipFields, IdOrigin, InheritanceKind, MultiplesRecordFields, OrbitRole } from '../multiples-record-pure';
import type { DecomposedPair, ResolvedComponent } from '../resolve/components-pure';

/** The star an identifier names. */
export interface NamedByIdentifier {
  /** The component that earned it, or the last donor a row names. */
  readonly owner: string;
  /** `own`, the component's own star; `copied`, its donor's; `contested`, both marked owners', given to the more canonical. */
  readonly claim: 'own' | 'copied' | 'contested';
}

/** Null where the component carries no such identifier. */
export interface IdentifierStars {
  readonly gaia: NamedByIdentifier | null;
  readonly hip: NamedByIdentifier | null;
}

/** `mine` names its own component's star, and `theirs` is not a copy of it: an entry both ends of a pair trace to one owner holds both stars. */
export function isApartFrom(mine: NamedByIdentifier | null, theirs: NamedByIdentifier | null): boolean {
  return mine?.claim === 'own' && mine.owner !== theirs?.owner;
}

/** The pair's two ends answer to one entry: `theirs` copied it, or both are marked its owner. */
export function sharesEntry(mine: NamedByIdentifier | null, theirs: NamedByIdentifier | null): boolean {
  return theirs?.claim === 'copied' || (theirs?.claim === 'contested' && theirs.owner === mine?.owner);
}

/** A row beside whose star each of its identifiers names. */
export interface IdentifiedByStar {
  readonly gaiaSourceId: string | null;
  readonly hip: number | null;
  readonly stars: IdentifierStars;
}

/** The row's Gaia source where it names the row's own star, not one it copied it from. */
export function ownStarGaia(row: IdentifiedByStar): string | null {
  return row.stars.gaia?.claim === 'own' ? row.gaiaSourceId : null;
}

/** `ownStarGaia`, for the HIP. */
export function ownStarHip(row: IdentifiedByStar): number | null {
  return row.stars.hip?.claim === 'own' ? row.hip : null;
}

export function carriesOwnId(row: IdentifiedByStar): boolean {
  return ownStarGaia(row) !== null || ownStarHip(row) !== null;
}

/** Every identifier the row carries names another star, so what was read through them is that star's. */
export function carriesOthersIdsAlone(row: IdentifiedByStar): boolean {
  return (row.stars.gaia !== null || row.stars.hip !== null) && !carriesOwnId(row);
}

/** Whether a copy of each kind names a star other than its donor's: a letter smear is one star, a parent's is its primary line's alone. */
const NAMES_ANOTHER_STAR: Record<InheritanceKind, (from: string, token: string) => boolean> = {
  blend: () => true,
  partner: () => true,
  letter: () => false,
  parent: (from, token) => !primaryLine(from, token),
};

interface Held {
  readonly value: string | number;
  readonly origin: IdOrigin;
}

/** One component on one row; `token` canonical (`Aa2`, never `2`). */
interface Holding {
  readonly wdsId: string;
  readonly token: string;
  readonly gaia: Held | null;
  readonly hip: Held | null;
}

const IDENTIFIERS = ['gaia', 'hip'] as const;
type Identifier = (typeof IDENTIFIERS)[number];

/** Two tokens one star answers to: a letter and its primary line, a compound and a letter in it. */
export const nameOneStar = (a: string, b: string): boolean => a === b || primaryLine(a, b) || primaryLine(b, a) || compoundContains(a, b);

/** README.md#following-a-copy */
function traceHoldings(holdings: readonly Holding[]): (h: Holding) => IdentifierStars {
  const originOf = new Map<string, IdOrigin>();
  /** Per system and value, the most canonical component marked its own. */
  const claimant = new Map<string, string>();
  const keyOf = (id: Identifier, wdsId: string, token: string, value: Held['value']) => `${id}\t${componentKey(wdsId, token)}\t${value}`;
  for (const h of holdings) {
    for (const id of IDENTIFIERS) {
      const held = h[id];
      if (held === null) continue;
      originOf.set(keyOf(id, h.wdsId, h.token, held.value), held.origin);
      if (held.origin.kind !== 'own') continue;
      const inSystem = keyOf(id, h.wdsId, '', held.value);
      const incumbent = claimant.get(inSystem);
      if (incumbent === undefined || compareAnchorRank(h.token, incumbent) < 0) claimant.set(inSystem, h.token);
    }
  }
  const trace = (id: Identifier, { wdsId, token, [id]: held }: Holding): NamedByIdentifier | null => {
    if (held === null) return null;
    let owner = token;
    let claim: NamedByIdentifier['claim'] = 'own';
    const seen = new Set<string>();
    for (let origin: IdOrigin | undefined = held.origin; origin?.kind === 'inherited'; origin = originOf.get(keyOf(id, wdsId, owner, held.value))) {
      if (seen.has(owner)) throw new Error(`${wdsId} ${token}: the copies of ${id} ${held.value} lead back to ${owner}`);
      seen.add(owner);
      if (NAMES_ANOTHER_STAR[origin.how](origin.from, owner)) claim = 'copied';
      owner = origin.from;
    }
    const first = claimant.get(keyOf(id, wdsId, '', held.value));
    return first === undefined || nameOneStar(first, owner) ? { owner, claim } : { owner: first, claim: claim === 'own' ? 'contested' : claim };
  };
  return (h) => ({ gaia: trace('gaia', h), hip: trace('hip', h) });
}

export type IdentifiedRow = Pick<MultiplesRecordFields, 'systemId' | 'comp'> & { orbitRole: OrbitRole } & GaiaFields & HipFields;

/** Each multiples.tsv row's; the whole file's rows, or a copy's donor is missed. */
export function rowIdentifierStars<R extends IdentifiedRow>(rows: readonly R[]): (row: R) => IdentifierStars {
  const primaryComp = new Map(rows.filter((r) => r.orbitRole === 'primary').map((r) => [r.systemId, r.comp]));
  const tokenOf = (r: IdentifiedRow): string => {
    if (r.orbitRole !== 'secondary') return r.comp;
    const primary = primaryComp.get(r.systemId);
    if (primary === undefined) throw new Error(`multiples.tsv: system ${r.systemId} has no primary row`);
    return canonicalCompLetter(primary, r.comp);
  };
  const wdsIdOf = (r: IdentifiedRow): string => {
    const wdsId = wdsRootOf(r.systemId);
    if (wdsId === null) throw new Error(`multiples.tsv: system ${r.systemId} names no WDS id`);
    return wdsId;
  };
  const holding = (r: IdentifiedRow): Holding => ({
    wdsId: wdsIdOf(r),
    token: tokenOf(r),
    gaia: r.gaiaSourceId === null ? null : { value: r.gaiaSourceId, origin: r.gaiaOrigin },
    hip: r.hip === null ? null : { value: r.hip, origin: r.hipOrigin },
  });
  const trace = traceHoldings(rows.map(holding));
  return (row) => trace(holding(row));
}

/** The same for components no row is written for yet. */
export function componentIdentifierStars(
  pairs: readonly DecomposedPair[],
): (c: ResolvedComponent, pair: DecomposedPair) => IdentifierStars {
  const holding = (c: ResolvedComponent, { tokens }: DecomposedPair): Holding => (
    { wdsId: c.wdsId, token: c.isPrimary ? tokens[0] : canonicalCompLetter(...tokens), gaia: c.gaia, hip: c.hip }
  );
  const trace = traceHoldings(pairs.flatMap((p) => [holding(p.primary, p), holding(p.secondary, p)]));
  return (c, pair) => trace(holding(c, pair));
}
