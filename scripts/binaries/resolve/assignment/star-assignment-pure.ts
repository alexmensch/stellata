// Which letter of a WDS system each HIP and Gaia source is, decided from the catalogues alone before any route binds. See README.md.

import { raDecFromUnitVector } from '../../../../src/astro-core/equatorial-basis';
import { compareAnchorRank, type ComponentKey } from '../../component-tokens-pure';
import type { IdentifierIndices } from '../../load/indices-pure';
import type { SimbadWdsXid } from '../../load/simbad-pure';
import { bareGjKey } from '../../../catalog/spine/primaries-audit-pure';
import { normaliseGjKey } from '../../../catalog/simbad/simbad-namespace-ladder-pure';
import type { Designations } from '../../load/manifest-stars-pure';
import { groupOrb6ByPair } from '../../orbits/catalog-elements-pure';
import { addTo, groupBy, pushTo } from '../../../util/map-buckets-pure';
import type { Orb6Entry, WdsPair } from '../../../wds/wds-pure';
import { POSITION_TOLERANCE_ARCSEC, placedHipAt, placedSourceAt } from '../identifier-position-pure';
import { referenceByGeometry } from './hipparcos-reference-pure';
import { holdsAsOwn, primaryLetter } from './letters-pure';
import {
  blendOf, neighbourSearch, positionVerdict, seatGliesePairs, seatMeasuredPairs, systemGeometry,
  type GlieseLetters, type MeasuredStar, type PlacedSystem, type SeatedStar, type StarId, type SystemGeometry,
} from './system-geometry-pure';

/** Hipparcos's reference component is the one its cross-match lands on within this. */
export const HIPPARCOS_MATCH_ARCSEC = 0.1;
/** How the owner was decided; README.md carries the order each identifier's evidence is asked in. */
export const OWNER_RANKS = [
  'hipparcos_reference', 'position', 'hipparcos_geometry', 'hipparcos_letter', 'blend_primary', 'simbad', 'gliese_letter',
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

export interface KnownStar {
  readonly source: string;
  readonly rank: OwnerRank;
}

export interface StarAssignment {
  hipOwner(wdsId: string, hip: number): Ownership;
  sourceOwner(wdsId: string, source: string): Ownership;
  /** The Gaia source a letter is known to be before any route runs: the one it is seated on, else the one SIMBAD-listed source it owns. */
  starOf(wdsId: string, letter: string): KnownStar | null;
  admit(wdsId: string, token: string, star: ProposedStar): Admission;
}

export interface AssignmentInputs {
  readonly pairs: readonly WdsPair[];
  readonly orb6: readonly Orb6Entry[];
  readonly indices: Pick<IdentifierIndices, 'hipparcosReference' | 'hipToHip2' | 'hipToGaia' | 'srcToAstrometry' | 'motionlessSources' | 'manifestDesignations'>;
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
}

/** The letters SIMBAD gives an identifier in one system, if they are one primary line: its most canonical. */
function simbadLine(letters: readonly string[]): string | null {
  if (letters.length === 0) return null;
  const sorted = letters.map(primaryLetter).sort(compareAnchorRank);
  return sorted.every((t) => holdsAsOwn(sorted[0], t)) ? sorted[0] : null;
}

function glieseLetters(bySource: ReadonlyMap<string, Pick<Designations, 'gl'>>, starAt: (source: string) => SeatedStar | null): GlieseLetters {
  const sourceOf = new Map<string, string>();
  const numbers = new Map<string, string>();
  for (const [source, { gl }] of bySource) {
    const key = normaliseGjKey(gl);
    if (key === null || bareGjKey(key) === key) continue;
    sourceOf.set(key, source);
    numbers.set(source, bareGjKey(key));
  }
  return {
    numberOf: (source) => numbers.get(source) ?? null,
    starOf: (number, letter) => {
      const source = sourceOf.get(`${number}${letter}`);
      return source === undefined ? null : starAt(source);
    },
  };
}

export function buildStarAssignment(inputs: AssignmentInputs): StarAssignment {
  const { indices } = inputs;
  const rowsBySystem = groupBy(inputs.pairs, (p) => p.wdsId);
  const orb6ByRow = groupOrb6ByPair(inputs.orb6);
  const simbadByHip = new Map<string, string[]>();
  const simbadBySource = new Map<string, string[]>();
  const simbadSources = new Map<string, Set<string>>();
  const simbadHips = new Map<string, Set<number>>();
  for (const x of inputs.simbadWdsXids.values()) {
    const push = (m: Map<string, string[]>, k: string) => pushTo(m, k, x.component);
    if (x.hip !== null) {
      push(simbadByHip, `${x.wdsId}\t${x.hip}`);
      addTo(simbadHips, x.wdsId, x.hip);
    }
    if (x.gaiaSourceId !== null) {
      push(simbadBySource, `${x.wdsId}\t${x.gaiaSourceId}`);
      addTo(simbadSources, x.wdsId, x.gaiaSourceId);
    }
  }
  const sourceOwnerIn = (geo: SystemGeometry, wdsId: string, source: string, crowded: ReadonlySet<string>): Ownership => {
    const pos = positionVerdict(placedSourceAt(source, indices)?.direction ?? null, geo, 'gaia');
    const alone = pos.kind !== 'none' && !crowded.has(blendOf(geo, pos.letter, 'gaia'));
    if (pos.kind === 'letter' && !pos.unsplit && alone) return owned(pos.letter, 'position');
    const simbad = simbadLine(simbadBySource.get(`${wdsId}\t${source}`) ?? []);
    const inReach = (letter: string) => pos.kind === 'none' || !alone || blendOf(geo, letter, 'gaia') === blendOf(geo, pos.letter, 'gaia');
    if (simbad !== null && inReach(simbad)) return owned(simbad, 'simbad');
    return pos.kind !== 'none' && alone ? owned(blendOf(geo, pos.letter, 'gaia'), 'blend_primary') : UNDECIDED;
  };

  const measuredStars = [...indices.srcToAstrometry].map(([source, measuredAt]) => ({
    source, measuredAt, at: raDecFromUnitVector(placedSourceAt(source, indices)!.direction),
  }));
  const starBySource = new Map(measuredStars.map((s) => [s.source, s]));
  const starsNear = neighbourSearch(measuredStars);
  const gliese = glieseLetters(indices.manifestDesignations.bySource, (source) => starBySource.get(source) ?? null);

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
    const measuredSeats = seatMeasuredPairs(geo, stars);
    const unlisted = { ...gliese, starOf: (number: string, letter: string) => {
      const star = gliese.starOf(number, letter);
      return star !== null && simbadSources.get(wdsId)?.has(star.source) ? null : star;
    } };
    const lettered = seatGliesePairs(geo, stars, unlisted, measuredSeats);
    const seats = new Map([...measuredSeats, ...lettered]);
    const placed = seats.size === 0 ? geo : systemGeometry(rows, seats);
    const starsPerGroup = new Map<string, number>();
    for (const { source } of candidates) {
      const o = sourceOwnerIn(placed, wdsId, source, new Set());
      if (o.kind === 'undecided') continue;
      const group = blendOf(placed, o.owner.letter, 'gaia');
      starsPerGroup.set(group, (starsPerGroup.get(group) ?? 0) + 1);
    }
    return { ...placed, seats, lettered, crowded: new Set([...starsPerGroup].filter(([, n]) => n > 1).map(([g]) => g)) };
  };
  const geometries = new Map<string, PlacedSystem>();
  const geometryOf = (wdsId: string): PlacedSystem => {
    let g = geometries.get(wdsId);
    if (g === undefined) geometries.set(wdsId, (g = placeSystem(wdsId)));
    return g;
  };

  const hipCache = new Map<string, Ownership>();
  const sourceCache = new Map<string, Ownership>();

  /** How many of the system's SIMBAD-listed HIPs sit on one blend group: two entries there are two stars Hipparcos told apart. */
  const entriesOn = (wdsId: string, geo: SystemGeometry, group: string): number => [...(simbadHips.get(wdsId) ?? [])].filter((hip) => {
    const pos = positionVerdict(placedHipAt(hip, indices)?.direction ?? null, geo, 'hip');
    return pos.kind !== 'none' && blendOf(geo, pos.letter, 'hip') === group;
  }).length;

  const decideHip = (wdsId: string, hip: number): Ownership => {
    const geo = geometryOf(wdsId);
    const ref = indices.hipparcosReference.get(hip);
    const tight = ref?.match !== null && ref?.match !== undefined && ref.match.arcsec < HIPPARCOS_MATCH_ARCSEC;
    const pos = positionVerdict(((tight ? placedSourceAt(ref!.match!.source, indices) : null) ?? placedHipAt(hip, indices))?.direction ?? null, geo, 'hip');
    if (ref !== undefined) {
      if (pos.kind === 'letter') {
        return holdsAsOwn(ref.letter, pos.letter) ? owned(pos.letter, 'hipparcos_reference') : owned(pos.letter, 'position');
      }
      if (pos.kind === 'blend' && blendOf(geo, pos.letter, 'hip') !== blendOf(geo, ref.letter, 'hip')) return owned(pos.letter, 'position');
      const byGeometry = referenceByGeometry(ref, geo.rows, orb6ByRow);
      if (byGeometry !== null) return owned(byGeometry, 'hipparcos_geometry');
      if (geo.blends.hip.has(ref.letter)) return owned(ref.letter, 'hipparcos_letter', false);
    } else if (pos.kind === 'letter' && !pos.unsplit) {
      return owned(pos.letter, 'position');
    }
    const simbad = simbadLine(simbadByHip.get(`${wdsId}\t${hip}`) ?? []);
    const group = pos.kind === 'none' ? null : blendOf(geo, pos.letter, 'hip');
    if (group !== null && (simbad === null || entriesOn(wdsId, geo, group) < 2)) return owned(group, 'blend_primary');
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

  /** Whether a blend group carries two stars or entries of the survey, so that a third witness must tell its letters apart. */
  const isCrowded = (wdsId: string, group: string, id: StarId): boolean => {
    const geo = geometryOf(wdsId);
    return id === 'gaia' ? geo.crowded.has(group) : entriesOn(wdsId, geo, group) > 1;
  };

  /** Two letters under one Gaia star: one blend group, and no second source on it. */
  const isOneGaiaStar = (wdsId: string, a: string, b: string): boolean => {
    const group = blendOf(geometryOf(wdsId), a, 'gaia');
    return group === blendOf(geometryOf(wdsId), b, 'gaia') && !isCrowded(wdsId, group, 'gaia');
  };

  /** The one star known, before any route runs, of the letters `names`: a seated one, else SIMBAD-listed. */
  const knownStar = (wdsId: string, names: (letter: string) => boolean): KnownStar | null => {
    const seated = [...geometryOf(wdsId).seats].find(([l]) => names(l));
    if (seated !== undefined) return { source: seated[1].source, rank: geometryOf(wdsId).lettered.has(seated[0]) ? 'gliese_letter' : 'position' };
    const listed = [...(simbadSources.get(wdsId) ?? [])].flatMap((source) => {
      const o = sourceOwner(wdsId, source);
      return o.kind === 'owned' && names(o.owner.letter) ? [{ source, rank: o.owner.rank }] : [];
    });
    return listed.length === 1 ? listed[0] : null;
  };

  const admitOne = (wdsId: string, letter: string, o: Ownership, id: StarId): Admission => {
    if (o.kind === 'undecided') {
      const primary = blendOf(geometryOf(wdsId), letter, id);
      return holdsAsOwn(letter, primary) || isCrowded(wdsId, primary, id) ? { kind: 'own' } : { kind: 'blend_copy', from: primary };
    }
    if (holdsAsOwn(letter, o.owner.letter)) return { kind: 'own' };
    const sameGroup = blendOf(geometryOf(wdsId), letter, id) === blendOf(geometryOf(wdsId), o.owner.letter, id);
    const ownBranch = letter[0] === o.owner.letter[0] && knownStar(wdsId, (l) => holdsAsOwn(letter, l)) === null;
    if (sameGroup && (isOneGaiaStar(wdsId, letter, o.owner.letter) || ownBranch)) {
      return { kind: 'blend_copy', from: o.owner.letter };
    }
    return { kind: 'refused', owner: o.owner, id };
  };

  return {
    hipOwner,
    sourceOwner,
    starOf: (wdsId, letter) => knownStar(wdsId, (l) => l === letter),
    admit(wdsId, token, star) {
      const letter = primaryLetter(token);
      const source = star.gaia === null ? null : admitOne(wdsId, letter, sourceOwner(wdsId, star.gaia), 'gaia');
      if (star.hip === null) return source ?? { kind: 'own' };
      const owner = hipOwner(wdsId, star.hip);
      const hip = admitOne(wdsId, letter, owner, 'hip');
      if (source?.kind === 'own' && owner.kind === 'owned' && hip.kind !== 'own') {
        if (isOneGaiaStar(wdsId, letter, owner.owner.letter)) return source;
        const known = sourceOwner(wdsId, star.gaia!).kind === 'owned';
        return known || hip.kind === 'blend_copy' ? { kind: 'own_source_only', owner: owner.owner } : hip;
      }
      const verdicts = source === null ? [hip] : [source, hip];
      return verdicts.find((v) => v.kind === 'refused') ?? verdicts.find((v) => v.kind === 'blend_copy') ?? { kind: 'own' };
    },
  };
}
