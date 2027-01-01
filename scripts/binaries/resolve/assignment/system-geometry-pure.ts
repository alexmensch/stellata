// Where each letter of a WDS system sits, which letters one star stands for, and which letter a position decides. See README.md.

import { pyMod } from '../../../../src/astro-core/angles';
import { ARCSEC_PER_DEG } from '../../../../src/astro-core/astronomy-constants';
import {
  angularSeparationArcsec, tangentToPolar, unitVectorFromRaDec, type SkyPosition, type UnitVector,
} from '../../../../src/astro-core/equatorial-basis';
import { compareAnchorRank, pairComponentTokens, primaryLine, tokenLetters } from '../../component-tokens-pure';
import { predictSecondaryPosition, tangentOffset } from '../../sky-geometry-pure';
import { UnionFind } from '../../../util/union-find-pure';
import { measuredOffset, type MeasuredOffset, type WdsPair } from '../../../wds/wds-pure';
import { POSITION_RUNNERUP_FACTOR } from '../../../catalog/membership/positional-witness/positional-witness-pure';
import { POSITION_TOLERANCE_ARCSEC } from '../identifier-position-pure';
import { holdsAsOwn, isSingleLetterToken, primaryLetter } from './letters-pure';

const moreCanonical = (a: string, b: string): boolean => compareAnchorRank(a, b) <= 0;

export type StarId = 'gaia' | 'hip';

/** Letter → the most canonical letter of the group no survey entry of this kind splits. */
type BlendGroups = ReadonlyMap<string, string>;

export interface SystemGeometry {
  readonly positions: ReadonlyMap<string, SkyPosition>;
  readonly blends: Readonly<Record<StarId, BlendGroups>>;
  readonly rows: readonly WdsPair[];
}

/** Letters two measured stars placed: README.md#where-gaia-splits-a-pair */
export type Seats = ReadonlyMap<string, SeatedStar>;

export interface SeatedStar {
  readonly source: string;
  /** At the letters' epoch, J2000. */
  readonly at: SkyPosition;
}

export interface PlacedSystem extends SystemGeometry {
  /** Gaia blend groups two stars or more sit on, none of them told apart: README.md#where-gaia-splits-a-pair */
  readonly crowded: ReadonlySet<string>;
  readonly seats: Seats;
  /** Those of `seats` the Gliese catalogue's letters decided. */
  readonly lettered: Seats;
}

/** The primary of the group whose letters no entry of survey `id` splits. */
export const blendOf = (geo: SystemGeometry, letter: string, id: StarId): string => geo.blends[id].get(letter) ?? letter;

const sharesItsStar = (geo: SystemGeometry, letter: string, id: StarId): boolean => {
  const group = blendOf(geo, letter, id);
  return [...geo.blends[id]].some(([t, g]) => g === group && !holdsAsOwn(t, letter) && !holdsAsOwn(letter, t));
};

function arcsecBetween(a: SkyPosition, b: SkyPosition): number {
  return angularSeparationArcsec(unitVectorFromRaDec(a.raDeg, a.decDeg), unitVectorFromRaDec(b.raDeg, b.decDeg));
}

function reversed(o: MeasuredOffset): MeasuredOffset {
  return { rhoArcsec: o.rhoArcsec, thetaDeg: pyMod(o.thetaDeg + 180, 360) };
}

/** Under Gaia's resolution, or never measured. A θ with no ρ is WDS's overflow: wider than 999.9″. */
function isUnresolved({ rhoLast, thetaLast }: WdsPair): boolean {
  return rhoLast === null ? thetaLast === null : rhoLast <= POSITION_TOLERANCE_ARCSEC;
}

/** Rows naming two letters before rows naming a compound: a compound's measure stands in for its primary's only where none is its own. */
function ownRowsFirst(rows: readonly WdsPair[]): { row: WdsPair; tokens: readonly [string, string] }[] {
  const split = rows.flatMap((row) => {
    const tokens = pairComponentTokens(row.components);
    return tokens === null ? [] : [{ row, tokens }];
  });
  const own = (r: (typeof split)[number]) => r.tokens.every(isSingleLetterToken);
  return [...split.filter(own), ...split.filter((r) => !own(r))];
}

/** README.md#where-a-letter-sits. `seats` are letters two measured stars placed, over any row's coordinate. */
export function systemGeometry(rows: readonly WdsPair[], seats: Seats): SystemGeometry {
  const adj = new Map<string, Map<string, MeasuredOffset>>();
  const unsplit: Record<StarId, UnionFind> = { gaia: new UnionFind(moreCanonical), hip: new UnionFind(moreCanonical) };
  const seated = [...seats.keys()];
  const seatOf = (t: string) => seated.find((l) => holdsAsOwn(t, l));
  const splitByGaia = (a: string, b: string) => {
    const [x, y] = [seatOf(a), seatOf(b)];
    return x !== undefined && y !== undefined && x !== y;
  };
  const link = (a: string, b: string, o: MeasuredOffset) => {
    for (const [x, y, v] of [[a, b, o], [b, a, reversed(o)]] as const) {
      let n = adj.get(x);
      if (!n) adj.set(x, (n = new Map()));
      if (!n.has(y)) n.set(y, v);
    }
  };
  const measured: { token: string; at: SkyPosition }[] = [];
  for (const { row, tokens } of ownRowsFirst(rows)) {
    const [p, s] = tokens.map(primaryLetter);
    for (const sets of Object.values(unsplit)) for (const t of [p, s]) sets.add(t);
    for (const t of [p, s]) {
      for (let anc = t.slice(0, -1); anc.length > 0; anc = anc.slice(0, -1)) {
        if (primaryLine(anc, t)) {
          for (const sets of Object.values(unsplit)) sets.union(anc, t);
          link(anc, t, { rhoArcsec: 0, thetaDeg: 0 });
        }
      }
    }
    if (p === s) continue;
    const offset = measuredOffset(row);
    if (isUnresolved(row)) {
      unsplit.hip.union(p, s);
      if (!splitByGaia(p, s)) unsplit.gaia.union(p, s);
    }
    if (offset !== null) link(p, s, offset);
    if (row.precise !== null) measured.push({ token: p, at: row.precise });
  }
  measured.sort((a, b) => compareAnchorRank(a.token, b.token));
  const positions = new Map([...seats].map(([letter, star]) => [letter, star.at]));
  const near = (a: SkyPosition, b: SkyPosition) => arcsecBetween(a, b) <= POSITION_TOLERANCE_ARCSEC;
  for (const { token, at } of measured) {
    if (positions.has(token) || seated.some((t) => holdsAsOwn(t, token))) continue;
    if ([...positions].some(([t, p]) => !holdsAsOwn(t, token) && !holdsAsOwn(token, t) && near(p, at))) continue;
    positions.set(token, at);
  }
  const queue = [...positions.keys()];
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head];
    const nbrs = [...(adj.get(at) ?? [])].sort(([a], [b]) => compareAnchorRank(a, b));
    for (const [nbr, o] of nbrs) {
      if (positions.has(nbr)) continue;
      positions.set(nbr, o.rhoArcsec === 0 ? positions.get(at)! : predictSecondaryPosition(positions.get(at)!, o));
      queue.push(nbr);
    }
  }
  const groupsOf = (sets: UnionFind): BlendGroups => new Map([...sets.nodes()].map((t) => [t, sets.find(t)]));
  return { positions, blends: { gaia: groupsOf(unsplit.gaia), hip: groupsOf(unsplit.hip) }, rows };
}

export type PositionVerdict =
  /** `unsplit`: another star's letter shares the one Gaia star, so the letter is only the nearest of them. */
  | { readonly kind: 'letter'; readonly letter: string; readonly unsplit: boolean }
  | { readonly kind: 'blend'; readonly letter: string }
  | { readonly kind: 'none' };

export function positionVerdict(dir: UnitVector | null, geo: SystemGeometry, id: StarId): PositionVerdict {
  if (dir === null) return { kind: 'none' };
  const near = [...geo.positions]
    .map(([t, p]) => ({ t, d: angularSeparationArcsec(dir, unitVectorFromRaDec(p.raDeg, p.decDeg)) }))
    .filter((x) => x.d <= POSITION_TOLERANCE_ARCSEC)
    .sort((a, b) => a.d - b.d || compareAnchorRank(a.t, b.t));
  if (near.length === 0) return { kind: 'none' };
  const [first, ...rest] = near;
  const rivals = rest.filter((x) => !holdsAsOwn(x.t, first.t) && !holdsAsOwn(first.t, x.t));
  if (rivals.length === 0 || first.d <= POSITION_RUNNERUP_FACTOR * rivals[0].d) {
    return { kind: 'letter', letter: first.t, unsplit: sharesItsStar(geo, first.t, id) };
  }
  const groups = new Set(near.map((x) => blendOf(geo, x.t, id)));
  return groups.size === 1 ? { kind: 'blend', letter: [...groups][0] } : { kind: 'none' };
}

function angleDiffDeg(a: number, b: number): number {
  return Math.abs(pyMod(a - b + 180, 360) - 180);
}

/** A measured offset between two stars matches a WDS pair's within these. */
export const PAIR_OFFSET_RHO_ARCSEC = 0.15;
export const PAIR_OFFSET_RHO_FRACTION = 0.3;
export const PAIR_OFFSET_THETA_DEG = 20;

/** Whether `measured` runs the way a pair's `expected` offset does, or from its secondary to its primary. */
export function offsetSense(measured: MeasuredOffset, expected: MeasuredOffset): 'straight' | 'reversed' | null {
  const { rhoArcsec, thetaDeg } = measured;
  if (Math.abs(expected.rhoArcsec - rhoArcsec) > Math.max(PAIR_OFFSET_RHO_ARCSEC, PAIR_OFFSET_RHO_FRACTION * rhoArcsec)) return null;
  if (angleDiffDeg(expected.thetaDeg, thetaDeg) <= PAIR_OFFSET_THETA_DEG) return 'straight';
  return angleDiffDeg(expected.thetaDeg, thetaDeg + 180) <= PAIR_OFFSET_THETA_DEG ? 'reversed' : null;
}

function offsetBetween(from: SkyPosition, to: SkyPosition): MeasuredOffset {
  const { sepArcsec, paDeg } = tangentToPolar(tangentOffset(to, from));
  return { rhoArcsec: sepArcsec, thetaDeg: paDeg };
}

export interface MeasuredStar extends SeatedStar {
  /** At Gaia's epoch: a WDS row's last measures are far nearer it than J2000. */
  readonly measuredAt: SkyPosition;
  /** Its owner before any seat. */
  readonly letter: string | null;
}

/** The letter a pair token's star is seated as: a compound's is its primary's, where one star stands for all its letters. */
function seatLetter(token: string, blend: BlendGroups): string | null {
  if (isSingleLetterToken(token)) return token;
  return new Set([...tokenLetters(token)].map((l) => blend.get(l) ?? l)).size === 1 ? primaryLetter(token) : null;
}

/** README.md#where-gaia-splits-a-pair */
export function seatMeasuredPairs(geo: SystemGeometry, stars: readonly MeasuredStar[]): Seats {
  const seats = new Map<string, SeatedStar>();
  const nearLetter = (star: MeasuredStar, letter: string): boolean => {
    const p = geo.positions.get(letter);
    return p !== undefined && arcsecBetween(star.at, p) <= POSITION_TOLERANCE_ARCSEC;
  };
  for (const row of geo.rows) {
    const tokens = pairComponentTokens(row.components);
    const offset = measuredOffset(row);
    if (tokens === null || offset === null) continue;
    const [primary, secondary] = tokens.map((t) => seatLetter(t, geo.blends.gaia));
    if (primary === null || secondary === null || primary === secondary) continue;
    const on = (letter: string) => stars.filter((s) => s.letter !== null && holdsAsOwn(letter, s.letter));
    const wide = offset.rhoArcsec > POSITION_TOLERANCE_ARCSEC;
    if (wide && on(primary).length > 0 && on(secondary).length > 0) continue;
    const held = wide ? [...on(primary), ...on(secondary)] : stars.filter((s) => nearLetter(s, primary) || nearLetter(s, secondary));
    const seatable = (letter: string, s: MeasuredStar) => (seats.get(letter)?.source ?? s.source) === s.source;
    const matches = held.flatMap((from) => held
      .filter((to) => to !== from && seatable(primary, from) && seatable(secondary, to)
        && offsetSense(offsetBetween(from.measuredAt, to.measuredAt), offset) === 'straight')
      .map((to) => [from, to] as const));
    if (matches.length !== 1) continue;
    const [[from, to]] = matches;
    if ([...seats].some(([l, { source }]) => (source === from.source && l !== primary) || (source === to.source && l !== secondary))) continue;
    seats.set(primary, from).set(secondary, to);
  }
  return seats;
}

/** The Gliese numbers' letters, both ways. */
export interface GlieseLetters {
  /** A source's number, without its letter. */
  readonly numberOf: (source: string) => string | null;
  readonly starOf: (number: string, letter: string) => SeatedStar | null;
}

/** README.md#where-the-gliese-catalogue-letters-a-pair */
export function seatGliesePairs(geo: SystemGeometry, stars: readonly SeatedStar[], gliese: GlieseLetters, measured: Seats): Seats {
  const seats = new Map<string, SeatedStar>();
  const numbers = [...new Set(stars.flatMap(({ source }) => gliese.numberOf(source) ?? []))];
  const taken = (letter: string) => [...measured.keys(), ...seats.keys()].some((l) => holdsAsOwn(l, letter) || holdsAsOwn(letter, l));
  for (const row of geo.rows) {
    const tokens = pairComponentTokens(row.components);
    if (tokens === null || !isUnresolved(row) || !tokens.every(isSingleLetterToken) || tokens[0] === tokens[1] || tokens.some(taken)) continue;
    const named = numbers.flatMap((n) => {
      const [primary, secondary] = tokens.map((t) => gliese.starOf(n, t));
      return primary === null || secondary === null ? [] : [[primary, secondary] as const];
    });
    if (named.length !== 1) continue;
    const held = new Set([...measured.values()].map(({ source }) => source));
    if (named[0].some(({ source }) => held.has(source))) continue;
    seats.set(tokens[0], named[0][0]).set(tokens[1], named[0][1]);
  }
  return seats;
}

/** Every star of `stars` within a radius of a position. */
export function neighbourSearch<T extends { readonly at: SkyPosition }>(stars: readonly T[]): (pos: SkyPosition, radiusArcsec: number) => T[] {
  const byDec = [...stars].sort((a, b) => a.at.decDeg - b.at.decDeg);
  return (pos, radiusArcsec) => {
    const reach = radiusArcsec / ARCSEC_PER_DEG;
    let lo = 0;
    for (let hi = byDec.length; lo < hi;) {
      const mid = (lo + hi) >> 1;
      if (byDec[mid].at.decDeg < pos.decDeg - reach) lo = mid + 1;
      else hi = mid;
    }
    const found: T[] = [];
    for (let i = lo; i < byDec.length && byDec[i].at.decDeg <= pos.decDeg + reach; i++) {
      if (arcsecBetween(byDec[i].at, pos) <= radiusArcsec) found.push(byDec[i]);
    }
    return found;
  };
}
