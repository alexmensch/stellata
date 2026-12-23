// Which letter of a WDS system each HIP and Gaia source is, decided from the catalogues alone before any route binds. See README.md.

import { raDecFromUnitVector } from '../../../../src/astro-core/equatorial-basis';
import { compareAnchorRank, tokenLetters, type ComponentKey } from '../../component-tokens-pure';
import type { IdentifierIndices } from '../../load/indices-pure';
import type { SimbadWdsXid } from '../../load/simbad-pure';
import { groupOrb6ByPair } from '../../orbits/catalog-elements-pure';
import { groupBy } from '../../../util/map-buckets-pure';
import type { Orb6Entry, WdsPair } from '../../../wds/wds-pure';
import { POSITION_TOLERANCE_ARCSEC, hipDirection, sourceDirection } from '../identifier-position-pure';
import { referenceByGeometry } from './hipparcos-reference-pure';
import { holdsAsOwn, isSingleLetterToken } from './letters-pure';
import {
  blendOf, neighbourSearch, positionVerdict, seatLetter, seatMeasuredPairs, systemGeometry,
  type MeasuredStar, type PlacedSystem, type StarId, type SystemGeometry,
} from './system-geometry-pure';

/** Hipparcos's reference component is the one its cross-match lands on within this. */
export const HIPPARCOS_MATCH_ARCSEC = 0.1;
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

/** The letters SIMBAD gives an identifier in one system, if they are one primary line: its most canonical. */
function simbadLine(letters: readonly string[]): string | null {
  if (letters.length === 0) return null;
  const sorted = [...letters].sort(compareAnchorRank);
  return sorted.every((t) => holdsAsOwn(sorted[0], t)) ? sorted[0] : null;
}

export function buildStarAssignment(inputs: AssignmentInputs): StarAssignment {
  const { indices } = inputs;
  const rowsBySystem = groupBy(inputs.pairs, (p) => p.wdsId);
  const orb6ByRow = groupOrb6ByPair(inputs.orb6);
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
  const sourceOwnerIn = (geo: SystemGeometry, wdsId: string, source: string, crowded: ReadonlySet<string>): Ownership => {
    const pos = positionVerdict(sourceDirection(source, indices), geo, 'gaia');
    const alone = pos.kind !== 'none' && !crowded.has(blendOf(geo, pos.letter, 'gaia'));
    if (pos.kind === 'letter' && !pos.unsplit && alone) return owned(pos.letter, 'position');
    const listed = simbadLine(simbadBySource.get(`${wdsId}\t${source}`) ?? []);
    const simbad = listed === null ? null : seatLetter(listed, geo.blends.gaia) ?? listed;
    const inReach = (letter: string) => pos.kind === 'none' || !alone || (isSingleLetterToken(letter) && blendOf(geo, letter, 'gaia') === blendOf(geo, pos.letter, 'gaia'));
    if (simbad !== null && inReach(simbad)) return owned(simbad, 'simbad');
    return pos.kind !== 'none' && alone ? owned(blendOf(geo, pos.letter, 'gaia'), 'blend_primary') : UNDECIDED;
  };

  const measuredStars = [...indices.srcToAstrometry].map(([source, measuredAt]) => ({
    source, measuredAt, at: raDecFromUnitVector(sourceDirection(source, indices)!),
  }));
  const starBySource = new Map(measuredStars.map((s) => [s.source, s]));
  const starsNear = neighbourSearch(measuredStars);

  const placeSystem = (wdsId: string): PlacedSystem => {
    const rows = rowsBySystem.get(wdsId) ?? [];
    const geo = systemGeometry(rows, new Map());
    const candidates = new Set([
      ...[...(simbadSources.get(wdsId) ?? [])].flatMap((source) => starBySource.get(source) ?? []),
      ...[...geo.positions.values()].flatMap((p) => starsNear(p, POSITION_TOLERANCE_ARCSEC)),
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
      const group = blendOf(placed, o.owner.letter, 'gaia');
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
    const pos = positionVerdict(tight ? sourceDirection(ref!.match!.source, indices) ?? hipDirection(hip, indices) : hipDirection(hip, indices), geo, 'hip');
    if (ref !== undefined) {
      if (pos.kind === 'letter') {
        return holdsAsOwn(ref.letter, pos.letter) ? owned(pos.letter, 'hipparcos_reference') : owned(pos.letter, 'position');
      }
      if (pos.kind === 'blend' && blendOf(geo, pos.letter, 'hip') !== blendOf(geo, ref.letter, 'hip')) return owned(pos.letter, 'position');
      const byGeometry = referenceByGeometry(ref, geo.rows, orb6ByRow);
      if (byGeometry !== null) return owned(byGeometry, 'hipparcos_geometry');
      if (geo.blends.hip.has(ref.letter)) return owned(ref.letter, 'hipparcos_letter', false);
    } else if (pos.kind === 'letter') {
      return pos.unsplit ? owned(blendOf(geo, pos.letter, 'hip'), 'blend_primary') : owned(pos.letter, 'position');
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
        return hip.kind === 'undecided' || holdsAsOwn(token, hip.owner.letter) || blendOf(geo, hip.owner.letter, 'gaia') === blendOf(geo, source.owner.letter, 'gaia')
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
