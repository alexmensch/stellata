// Which letter of a WDS system each HIP and Gaia source is, decided from the catalogues alone before any route binds. See README.md.

import { pyMod } from '../../../../src/astro-core/angles';
import { ARCSEC_PER_DEG, HIPPARCOS_EPOCH_JYEAR } from '../../../../src/astro-core/astronomy-constants';
import {
  angularSeparationArcsec, directionAtEpoch, raDecFromUnitVector, tangentToPolar, unitVectorFromRaDec,
  type SkyPosition, type UnitVector,
} from '../../../../src/astro-core/equatorial-basis';
import { jdOfJulianYear } from '../../../../src/astro-core/precession';
import { HIP2_REF_EPOCH } from '../../../catalog/distance/direction-cascade';
import {
  compareAnchorRank, compoundContains, pairComponentTokens, pairRowKey, tokenLetters,
  type ComponentKey, type PairRowKey,
} from '../../component-tokens-pure';
import type { HipparcosReference, IdentifierIndices } from '../../load/indices-pure';
import type { SimbadWdsXid } from '../../load/simbad-pure';
import { ORB6_VISUAL_GRADES, orb6OffsetAt, pickBestOrb6 } from '../../orbits/catalog-elements-pure';
import { WDS_PRECISE_COORD_EPOCH, predictSecondaryPosition, tangentOffset } from '../../sky-geometry-pure';
import { groupBy } from '../../../util/map-buckets-pure';
import { measuredOffset, type MeasuredOffset, type Orb6Entry, type WdsPair } from '../../../wds/wds-pure';

/** A star within this of a letter's position is that letter's; two letters
 *  closer than it are one star to Gaia (the position tier's tolerance). */
export const STAR_POSITION_TOLERANCE_ARCSEC = 2.0;
/** The nearest letter decides only at half the runner-up's distance or less. */
export const STAR_POSITION_RUNNERUP_FACTOR = 0.5;
/** Hipparcos's reference component is the one its cross-match lands on within this. */
export const HIPPARCOS_MATCH_ARCSEC = 0.1;
/** A measured offset between two stars matches a WDS pair's within these. */
export const PAIR_OFFSET_RHO_ARCSEC = 0.15;
export const PAIR_OFFSET_RHO_FRACTION = 0.3;
export const PAIR_OFFSET_THETA_DEG = 20;

/** How the owner was decided, strongest evidence first (/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it). */
export const OWNER_RANKS = [
  'hipparcos_reference', 'hipparcos_geometry', 'position', 'hipparcos_letter', 'blend_primary', 'simbad',
] as const;
export type OwnerRank = (typeof OWNER_RANKS)[number];

export interface StarOwner {
  readonly letter: string;
  readonly rank: OwnerRank;
  /** False only for a Hipparcos letter no measurement translated to WDS's. */
  readonly confirmed: boolean;
}

export type Ownership = { readonly kind: 'owned'; readonly owner: StarOwner } | { readonly kind: 'undecided' };

const UNDECIDED: Ownership = Object.freeze({ kind: 'undecided' });
const owned = (letter: string, rank: OwnerRank, confirmed = true): Ownership => ({ kind: 'owned', owner: { letter, rank, confirmed } });

export interface ProposedStar {
  readonly gaia: string | null;
  readonly hip: number | null;
}

/** What a route may do with a star it found for a component. */
export type Admission =
  | { readonly kind: 'own' }
  /** The source is the component's, the HIP beside it `owner`'s. */
  | { readonly kind: 'own_source_only'; readonly owner: StarOwner }
  | { readonly kind: 'blend_copy'; readonly from: string }
  | { readonly kind: 'refused'; readonly owner: StarOwner; readonly id: StarId };

export interface StarAssignment {
  hipOwner(wdsId: string, hip: number): Ownership;
  sourceOwner(wdsId: string, source: string): Ownership;
  /** The Gaia source a letter is known to be before any route runs: the one it is seated on, else the one SIMBAD-listed source it owns. */
  starOf(wdsId: string, letter: string): string | null;
  admit(wdsId: string, token: string, star: ProposedStar): Admission;
}

export interface AssignmentInputs {
  readonly pairs: readonly WdsPair[];
  readonly orb6: readonly Orb6Entry[];
  readonly indices: Pick<IdentifierIndices, 'hipparcosReference' | 'hipToHip2' | 'hipToGaia' | 'srcToAstrometry'>;
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
}

/** `anc`'s own star is `desc`'s: `A` / `Aa` / `Aa1`, never `Ab`. */
function primaryLine(anc: string, desc: string): boolean {
  return desc.length > anc.length && desc.startsWith(anc) && /^[a1]+$/.test(desc.slice(anc.length));
}

/** A token holds `owner`'s star as its own: the same star, its primary line, or a compound naming it. */
export function holdsAsOwn(token: string, owner: string): boolean {
  return token === owner || primaryLine(token, owner) || primaryLine(owner, token) || compoundContains(token, owner);
}

const isSingleLetterToken = (t: string): boolean => tokenLetters(t).size === 1;

type StarId = 'gaia' | 'hip';

/** Letter → the most canonical letter of the group no survey entry of this kind splits. */
type BlendGroups = ReadonlyMap<string, string>;

interface SystemGeometry {
  readonly positions: ReadonlyMap<string, SkyPosition>;
  readonly blends: Readonly<Record<StarId, BlendGroups>>;
  readonly rows: readonly WdsPair[];
}

/** Letters two measured stars placed: README.md#where-gaia-splits-a-pair */
type Seats = ReadonlyMap<string, SeatedStar>;

interface SeatedStar {
  readonly source: string;
  /** At the letters' epoch, J2000. */
  readonly at: SkyPosition;
}

interface PlacedSystem extends SystemGeometry {
  /** Gaia blend groups two stars or more sit on, none of them told apart: README.md#where-gaia-splits-a-pair */
  readonly crowded: ReadonlySet<string>;
  readonly seats: Seats;
}

const blendOf = (geo: SystemGeometry, letter: string): string => geo.blends.gaia.get(letter) ?? letter;

const sharesItsStar = (geo: SystemGeometry, letter: string): boolean => {
  const group = blendOf(geo, letter);
  return [...geo.blends.gaia].some(([t, g]) => g === group && !holdsAsOwn(t, letter) && !holdsAsOwn(letter, t));
};

function find(parent: Map<string, string>, t: string): string {
  let r = t;
  while (parent.get(r) !== r) r = parent.get(r)!;
  return r;
}

function union(parent: Map<string, string>, a: string, b: string): void {
  for (const t of [a, b]) if (!parent.has(t)) parent.set(t, t);
  const ra = find(parent, a);
  const rb = find(parent, b);
  if (ra === rb) return;
  if (compareAnchorRank(ra, rb) <= 0) parent.set(rb, ra);
  else parent.set(ra, rb);
}

function arcsecBetween(a: SkyPosition, b: SkyPosition): number {
  return angularSeparationArcsec(unitVectorFromRaDec(a.raDeg, a.decDeg), unitVectorFromRaDec(b.raDeg, b.decDeg));
}

function reversed(o: MeasuredOffset): MeasuredOffset {
  return { rhoArcsec: o.rhoArcsec, thetaDeg: pyMod(o.thetaDeg + 180, 360) };
}

/** Under Gaia's resolution, or never measured. A θ with no ρ is WDS's overflow: wider than 999.9″. */
function isUnresolved({ rhoLast, thetaLast }: WdsPair): boolean {
  return rhoLast === null ? thetaLast === null : rhoLast <= STAR_POSITION_TOLERANCE_ARCSEC;
}

/** README.md#where-a-letter-sits. `seats` are letters two measured stars placed, over any row's coordinate. */
function systemGeometry(rows: readonly WdsPair[], seats: Seats): SystemGeometry {
  const adj = new Map<string, Map<string, MeasuredOffset>>();
  const unsplit: Record<StarId, Map<string, string>> = { gaia: new Map(), hip: new Map() };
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
  for (const row of rows) {
    const tokens = pairComponentTokens(row.components);
    if (tokens === null) continue;
    const [p, s] = tokens;
    for (const parent of Object.values(unsplit)) for (const t of tokens) if (!parent.has(t)) parent.set(t, t);
    for (const t of tokens) {
      for (let anc = t.slice(0, -1); anc.length > 0; anc = anc.slice(0, -1)) {
        if (primaryLine(anc, t) && isSingleLetterToken(anc)) {
          for (const parent of Object.values(unsplit)) union(parent, anc, t);
          link(anc, t, { rhoArcsec: 0, thetaDeg: 0 });
        }
      }
    }
    const offset = measuredOffset(row);
    if (isUnresolved(row)) {
      union(unsplit.hip, p, s);
      if (!splitByGaia(p, s)) union(unsplit.gaia, p, s);
    }
    if (offset !== null) link(p, s, offset);
    if (row.precise !== null && isSingleLetterToken(p)) measured.push({ token: p, at: row.precise });
  }
  measured.sort((a, b) => compareAnchorRank(a.token, b.token));
  const positions = new Map([...seats].map(([letter, star]) => [letter, star.at]));
  const near = (a: SkyPosition, b: SkyPosition) => arcsecBetween(a, b) <= STAR_POSITION_TOLERANCE_ARCSEC;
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
  const groupsOf = (parent: Map<string, string>): BlendGroups => new Map([...parent.keys()].map((t) => [t, find(parent, t)]));
  return { positions, blends: { gaia: groupsOf(unsplit.gaia), hip: groupsOf(unsplit.hip) }, rows };
}

type PositionVerdict =
  /** `unsplit`: another star's letter shares the one Gaia star, so the letter is only the nearest of them. */
  | { readonly kind: 'letter'; readonly letter: string; readonly unsplit: boolean }
  | { readonly kind: 'blend'; readonly letter: string }
  | { readonly kind: 'none' };

function positionVerdict(dir: UnitVector | null, geo: SystemGeometry, id: StarId): PositionVerdict {
  if (dir === null) return { kind: 'none' };
  const near = [...geo.positions]
    .filter(([t]) => isSingleLetterToken(t))
    .map(([t, p]) => ({ t, d: angularSeparationArcsec(dir, unitVectorFromRaDec(p.raDeg, p.decDeg)) }))
    .filter((x) => x.d <= STAR_POSITION_TOLERANCE_ARCSEC)
    .sort((a, b) => a.d - b.d || compareAnchorRank(a.t, b.t));
  if (near.length === 0) return { kind: 'none' };
  const [first, ...rest] = near;
  const rivals = rest.filter((x) => !holdsAsOwn(x.t, first.t) && !holdsAsOwn(first.t, x.t));
  if (rivals.length === 0 || first.d <= STAR_POSITION_RUNNERUP_FACTOR * rivals[0].d) {
    return { kind: 'letter', letter: first.t, unsplit: sharesItsStar(geo, first.t) };
  }
  const groups = new Set(near.map((x) => geo.blends[id].get(x.t) ?? x.t));
  return groups.size === 1 ? { kind: 'blend', letter: [...groups][0] } : { kind: 'none' };
}

function angleDiffDeg(a: number, b: number): number {
  return Math.abs(pyMod(a - b + 180, 360) - 180);
}

/** A pair row's offset at Hipparcos's epoch: its best visual ORB6 orbit, else
 *  WDS's first and last measures interpolated (clamped to their span). */
function offsetAtHipparcosEpoch(row: WdsPair, orb6: readonly Orb6Entry[]): MeasuredOffset | null {
  const visual = orb6.filter((e) => ORB6_VISUAL_GRADES.has(e.grade));
  if (visual.length > 0) {
    const fromOrbit = orb6OffsetAt(pickBestOrb6(visual), jdOfJulianYear(HIPPARCOS_EPOCH_JYEAR));
    if (fromOrbit !== null) return fromOrbit;
  }
  const { dateFirst, dateLast, rhoFirst, rhoLast, thetaFirst, thetaLast } = row;
  if (rhoLast === null || thetaLast === null || rhoLast <= 0) return null;
  if (dateFirst === null || dateLast === null || rhoFirst === null || thetaFirst === null || dateLast <= dateFirst) {
    return { rhoArcsec: rhoLast, thetaDeg: thetaLast };
  }
  const f = Math.min(Math.max((HIPPARCOS_EPOCH_JYEAR - dateFirst) / (dateLast - dateFirst), 0), 1);
  const turn = pyMod(thetaLast - thetaFirst + 180, 360) - 180;
  return { rhoArcsec: rhoFirst + (rhoLast - rhoFirst) * f, thetaDeg: pyMod(thetaFirst + turn * f, 360) };
}

/** Whether `measured` runs the way a pair's `expected` offset does, or from its secondary to its primary. */
function offsetSense(measured: MeasuredOffset, expected: MeasuredOffset): 'straight' | 'reversed' | null {
  const { rhoArcsec, thetaDeg } = measured;
  if (Math.abs(expected.rhoArcsec - rhoArcsec) > Math.max(PAIR_OFFSET_RHO_ARCSEC, PAIR_OFFSET_RHO_FRACTION * rhoArcsec)) return null;
  if (angleDiffDeg(expected.thetaDeg, thetaDeg) <= PAIR_OFFSET_THETA_DEG) return 'straight';
  return angleDiffDeg(expected.thetaDeg, thetaDeg + 180) <= PAIR_OFFSET_THETA_DEG ? 'reversed' : null;
}

/** The WDS letter Hipparcos's own ρ / θ name as its reference component: a
 *  pair row matching it straight names its primary, reversed its secondary. */
function referenceByGeometry(
  hip: HipparcosReference, rows: readonly WdsPair[], orb6ByRow: ReadonlyMap<PairRowKey, readonly Orb6Entry[]>,
): string | null {
  if (hip.offset === null) return null;
  const named = new Set<string>();
  for (const row of rows) {
    const tokens = pairComponentTokens(row.components);
    if (tokens === null || !tokens.every(isSingleLetterToken)) continue;
    const at = offsetAtHipparcosEpoch(row, orb6ByRow.get(pairRowKey(row.wdsId, row.components)) ?? []);
    if (at === null) continue;
    const sense = offsetSense(hip.offset, at);
    if (sense !== null) named.add(sense === 'straight' ? tokens[0] : tokens[1]);
  }
  return named.size === 1 ? [...named][0] : null;
}

function offsetBetween(from: SkyPosition, to: SkyPosition): MeasuredOffset {
  const { sepArcsec, paDeg } = tangentToPolar(tangentOffset(to, from));
  return { rhoArcsec: sepArcsec, thetaDeg: paDeg };
}

interface MeasuredStar extends SeatedStar {
  /** At Gaia's epoch: a WDS row's last measures are far nearer it than J2000. */
  readonly measuredAt: SkyPosition;
  /** Its owner before any seat. */
  readonly letter: string | null;
}

/** The letter a pair token's star is seated as: a compound's is its primary's, where one star stands for all its letters. */
function seatLetter(token: string, blend: BlendGroups): string | null {
  if (isSingleLetterToken(token)) return token;
  const letters = [...tokenLetters(token)];
  return new Set(letters.map((l) => blend.get(l) ?? l)).size === 1 ? letters.sort(compareAnchorRank)[0] : null;
}

/** README.md#where-gaia-splits-a-pair */
function seatMeasuredPairs(geo: SystemGeometry, stars: readonly MeasuredStar[]): Seats {
  const seats = new Map<string, SeatedStar>();
  const nearLetter = (star: MeasuredStar, letter: string): boolean => {
    const p = geo.positions.get(letter);
    return p !== undefined && arcsecBetween(star.at, p) <= STAR_POSITION_TOLERANCE_ARCSEC;
  };
  for (const row of geo.rows) {
    const tokens = pairComponentTokens(row.components);
    const offset = measuredOffset(row);
    if (tokens === null || offset === null) continue;
    const [primary, secondary] = tokens.map((t) => seatLetter(t, geo.blends.gaia));
    if (primary === null || secondary === null || primary === secondary) continue;
    const on = (letter: string) => stars.filter((s) => s.letter !== null && holdsAsOwn(letter, s.letter));
    const wide = offset.rhoArcsec > STAR_POSITION_TOLERANCE_ARCSEC;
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

/** Every star of `stars` within a radius of a position. */
function neighbourSearch<T extends { readonly at: SkyPosition }>(stars: readonly T[]): (pos: SkyPosition, radiusArcsec: number) => T[] {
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

/** The letters SIMBAD gives an identifier in one system, if they are one primary line: its most canonical. */
function simbadLine(letters: readonly string[]): string | null {
  if (letters.length === 0) return null;
  const sorted = [...letters].sort(compareAnchorRank);
  return sorted.every((t) => holdsAsOwn(sorted[0], t)) ? sorted[0] : null;
}

export function buildStarAssignment(inputs: AssignmentInputs): StarAssignment {
  const { indices } = inputs;
  const rowsBySystem = groupBy(inputs.pairs, (p) => p.wdsId);
  const orb6ByRow = groupBy(inputs.orb6, (e) => pairRowKey(e.wdsId, e.components));
  const simbadByHip = new Map<string, string[]>();
  const simbadBySource = new Map<string, string[]>();
  const simbadSources = new Map<string, Set<string>>();
  for (const x of inputs.simbadWdsXids.values()) {
    const push = (m: Map<string, string[]>, k: string) => (m.get(k) ?? m.set(k, []).get(k)!).push(x.component);
    if (x.hip !== null) push(simbadByHip, `${x.wdsId}\t${x.hip}`);
    if (x.gaiaSourceId !== null) {
      push(simbadBySource, `${x.wdsId}\t${x.gaiaSourceId}`);
      (simbadSources.get(x.wdsId) ?? simbadSources.set(x.wdsId, new Set()).get(x.wdsId)!).add(x.gaiaSourceId);
    }
  }
  const sourceDirection = (source: string): UnitVector | null => {
    const a = indices.srcToAstrometry.get(source);
    return a === undefined ? null : directionAtEpoch(
      { raDeg: a.raDeg, decDeg: a.decDeg }, { pmRaMasyr: a.pmraMasyr, pmDecMasyr: a.pmdecMasyr },
      a.refEpoch, WDS_PRECISE_COORD_EPOCH,
    );
  };
  const hipDirection = (hip: number): UnitVector | null => {
    const h = indices.hipToHip2.get(hip);
    if (h !== undefined) {
      return directionAtEpoch(
        { raDeg: h.raDeg, decDeg: h.decDeg }, { pmRaMasyr: h.pmRaMasyr, pmDecMasyr: h.pmDeMasyr },
        HIP2_REF_EPOCH, WDS_PRECISE_COORD_EPOCH,
      );
    }
    const gaia = indices.hipToGaia.get(hip);
    return gaia === undefined ? null : sourceDirection(gaia);
  };

  const sourceOwnerIn = (geo: SystemGeometry, wdsId: string, source: string, crowded: ReadonlySet<string>): Ownership => {
    const pos = positionVerdict(sourceDirection(source), geo, 'gaia');
    const alone = pos.kind !== 'none' && !crowded.has(blendOf(geo, pos.letter));
    if (pos.kind === 'letter' && !pos.unsplit && alone) return owned(pos.letter, 'position');
    const listed = simbadLine(simbadBySource.get(`${wdsId}\t${source}`) ?? []);
    const simbad = listed === null ? null : seatLetter(listed, geo.blends.gaia) ?? listed;
    const inReach = (letter: string) => pos.kind === 'none' || !alone || (isSingleLetterToken(letter) && blendOf(geo, letter) === blendOf(geo, pos.letter));
    if (simbad !== null && inReach(simbad)) return owned(simbad, 'simbad');
    return pos.kind !== 'none' && alone ? owned(blendOf(geo, pos.letter), 'blend_primary') : UNDECIDED;
  };

  const measuredStars = [...indices.srcToAstrometry].map(([source, measuredAt]) => ({
    source, measuredAt, at: raDecFromUnitVector(sourceDirection(source)!),
  }));
  const starBySource = new Map(measuredStars.map((s) => [s.source, s]));
  const starsNear = neighbourSearch(measuredStars);

  const placeSystem = (wdsId: string): PlacedSystem => {
    const rows = rowsBySystem.get(wdsId) ?? [];
    const geo = systemGeometry(rows, new Map());
    const candidates = new Set([
      ...[...(simbadSources.get(wdsId) ?? [])].flatMap((source) => starBySource.get(source) ?? []),
      ...[...geo.positions.values()].flatMap((p) => starsNear(p, STAR_POSITION_TOLERANCE_ARCSEC)),
    ]);
    const stars = [...candidates].map((star): MeasuredStar => {
      const o = sourceOwnerIn(geo, wdsId, star.source, new Set());
      return { ...star, letter: o.kind === 'owned' ? o.owner.letter : null };
    });
    const seats = seatMeasuredPairs(geo, stars);
    const placed = seats.size === 0 ? geo : systemGeometry(rows, seats);
    const starsPerGroup = new Map<string, number>();
    for (const { source } of candidates) {
      const o = sourceOwnerIn(placed, wdsId, source, new Set());
      if (o.kind === 'undecided') continue;
      const group = blendOf(placed, o.owner.letter);
      starsPerGroup.set(group, (starsPerGroup.get(group) ?? 0) + 1);
    }
    return { ...placed, seats, crowded: new Set([...starsPerGroup].filter(([, n]) => n > 1).map(([g]) => g)) };
  };
  const geometries = new Map<string, PlacedSystem>();
  const geometryOf = (wdsId: string): PlacedSystem => {
    let g = geometries.get(wdsId);
    if (g === undefined) geometries.set(wdsId, (g = placeSystem(wdsId)));
    return g;
  };

  const hipCache = new Map<string, Ownership>();
  const sourceCache = new Map<string, Ownership>();

  const decideHip = (wdsId: string, hip: number): Ownership => {
    const geo = geometryOf(wdsId);
    const ref = indices.hipparcosReference.get(hip);
    const tight = ref?.match !== null && ref?.match !== undefined && ref.match.arcsec < HIPPARCOS_MATCH_ARCSEC;
    const pos = positionVerdict(tight ? sourceDirection(ref!.match!.source) ?? hipDirection(hip) : hipDirection(hip), geo, 'hip');
    if (ref !== undefined) {
      if (pos.kind === 'letter') {
        return holdsAsOwn(ref.letter, pos.letter) ? owned(pos.letter, 'hipparcos_reference') : owned(pos.letter, 'position');
      }
      const groupOf = (letter: string) => geo.blends.hip.get(letter) ?? letter;
      if (pos.kind === 'blend' && groupOf(pos.letter) !== groupOf(ref.letter)) return owned(pos.letter, 'position');
      const byGeometry = referenceByGeometry(ref, geo.rows, orb6ByRow);
      if (byGeometry !== null) return owned(byGeometry, 'hipparcos_geometry');
      if (geo.blends.hip.has(ref.letter)) return owned(ref.letter, 'hipparcos_letter', false);
    } else if (pos.kind === 'letter') {
      return pos.unsplit ? owned(blendOf(geo, pos.letter), 'blend_primary') : owned(pos.letter, 'position');
    }
    if (pos.kind === 'blend') return owned(pos.letter, 'blend_primary');
    const simbad = simbadLine(simbadByHip.get(`${wdsId}\t${hip}`) ?? []);
    return simbad === null ? UNDECIDED : owned(simbad, 'simbad');
  };

  const memo = <K>(cache: Map<string, Ownership>, decide: (wdsId: string, id: K) => Ownership) =>
    (wdsId: string, id: K): Ownership => {
      const key = `${wdsId}\t${String(id)}`;
      let o = cache.get(key);
      if (o === undefined) cache.set(key, (o = decide(wdsId, id)));
      return o;
    };
  const hipOwner = memo(hipCache, decideHip);
  const sourceOwner = memo(sourceCache, (wdsId, source: string) => {
    const geo = geometryOf(wdsId);
    return sourceOwnerIn(geo, wdsId, source, geo.crowded);
  });

  const admitOne = (wdsId: string, token: string, o: Ownership, id: StarId): Admission => {
    if (o.kind === 'undecided' || holdsAsOwn(token, o.owner.letter)) return { kind: 'own' };
    const blend = geometryOf(wdsId).blends[id];
    const group = (t: string) => blend.get(t) ?? blend.get(tokenLetters(t).values().next().value ?? t) ?? t;
    if (group(token) === group(o.owner.letter)) return { kind: 'blend_copy', from: o.owner.letter };
    return { kind: 'refused', owner: o.owner, id };
  };

  return {
    hipOwner,
    sourceOwner,
    starOf: (wdsId, letter) => {
      const seated = geometryOf(wdsId).seats.get(letter);
      if (seated !== undefined) return seated.source;
      const listed = [...(simbadSources.get(wdsId) ?? [])].filter((source) => {
        const o = sourceOwner(wdsId, source);
        return o.kind === 'owned' && o.owner.letter === letter;
      });
      return listed.length === 1 ? listed[0] : null;
    },
    admit(wdsId, token, star) {
      const source = star.gaia === null ? UNDECIDED : sourceOwner(wdsId, star.gaia);
      if (star.hip !== null && source.kind === 'owned' && holdsAsOwn(token, source.owner.letter)) {
        const hip = hipOwner(wdsId, star.hip);
        const geo = geometryOf(wdsId);
        return hip.kind === 'undecided' || holdsAsOwn(token, hip.owner.letter) || blendOf(geo, hip.owner.letter) === blendOf(geo, source.owner.letter)
          ? { kind: 'own' } : { kind: 'own_source_only', owner: hip.owner };
      }
      const verdicts = [
        ...(star.gaia === null ? [] : [admitOne(wdsId, token, source, 'gaia')]),
        ...(star.hip === null ? [] : [admitOne(wdsId, token, hipOwner(wdsId, star.hip), 'hip')]),
      ];
      return verdicts.find((v) => v.kind === 'refused')
        ?? verdicts.find((v) => v.kind === 'blend_copy')
        ?? { kind: 'own' };
    },
  };
}
