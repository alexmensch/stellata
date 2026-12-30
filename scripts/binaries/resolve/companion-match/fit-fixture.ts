// Test-only: the fits companion-odds-pure.ts's constants are held to, and the measurements its limit rests on. See README.md#the-fits, README.md#the-limit.

import { measuredOffset } from '../../../wds/wds-pure';
import type { IdentifierIndices } from '../../load/indices-pure';
import { valueOf, type DecomposedPair } from '../components-pure';
import { heldStarPosition } from '../identifier-position-pure';
import {
  cataloguedShares, companionEvidence, likeliestStar, missOf, offsetFrame, simbadIdentified, type CompanionCatalogue, type CompanionEvidence, type PrimaryStar,
} from './companion-match-pure';
import { magnitudeDensity, missDensity, type MagnitudeFit, type Miss, type MissScatter, type OffsetOrigin } from './companion-odds-pure';

/** Before this WDS's last measures are mostly older instruments'. */
const FIRST_YEAR = 1990;

interface MissSample {
  readonly rhoArcsec: number;
  readonly miss: Miss;
}

export interface FitSample {
  readonly misses: Readonly<Record<OffsetOrigin, readonly MissSample[]>>;
  readonly magnitudeDifferences: readonly number[];
}

export function fitSample(pairs: readonly DecomposedPair[], indices: IdentifierIndices): FitSample {
  const misses = { primary_star: [] as MissSample[], wds_coordinate: [] as MissSample[] };
  const magnitudeDifferences: number[] = [];
  for (const p of pairs) {
    const { pair, primary, secondary } = p;
    const offset = measuredOffset(pair);
    if (!simbadIdentified(p) || primary.gaia?.origin.kind !== 'own' || offset === null || pair.dateLast === null || pair.dateLast < FIRST_YEAR) continue;
    const [from, star] = [heldStarPosition(primary, indices), heldStarPosition(secondary, indices)];
    if (from === null || star === null) continue;
    for (const frame of [offsetFrame(pair, { position: from }), offsetFrame(pair, null)]) {
      if (frame !== null) misses[frame.from].push({ rhoArcsec: offset.rhoArcsec, miss: missOf(star, offset, frame) });
    }
    const gMag = indices.srcToAstrometry.get(secondary.gaia!.value)?.gMag ?? null;
    if (gMag !== null && pair.magSec !== null) magnitudeDifferences.push(gMag - pair.magSec);
  }
  return { misses, magnitudeDifferences };
}

const FINEST_STEP = 0.002;

/** Coordinate ascent over positive parameters, each step a ratio. */
function maximise(likelihood: (p: readonly number[]) => number, start: readonly number[]): readonly number[] {
  let at = [...start];
  let best = likelihood(at);
  for (let step = 0.5; step > FINEST_STEP;) {
    let moved = false;
    for (let i = 0; i < at.length; i++) {
      for (const ratio of [1 + step, 1 / (1 + step)]) {
        const next = at.map((v, j) => (j === i ? v * ratio : v));
        const value = likelihood(next);
        if (value > best) [at, best, moved] = [next, value, true];
      }
    }
    if (!moved) step /= 2;
  }
  return at;
}

export function fitMissScatter(samples: readonly MissSample[]): MissScatter {
  const [baseArcsec, perArcsec] = maximise(
    ([base, per]) => samples.reduce((sum, { rhoArcsec, miss }) => sum + Math.log(missDensity(rhoArcsec, miss, { baseArcsec: base, perArcsec: per })), 0),
    [0.02, 0.001],
  );
  return { baseArcsec, perArcsec };
}

export function fitMagnitudeDifference(differences: readonly number[]): MagnitudeFit {
  const [brighter, width] = maximise(([b, w]) => differences.reduce((sum, d) => sum + Math.log(magnitudeDensity(d, { centre: -b, width: w })), 0), [0.1, 0.2]);
  return { centre: -brighter, width };
}

/** The primary's star as `resolveStage2` left it; nothing here proposes a pair's one star, so no row counts as matched. */
function primaryOf({ primary }: DecomposedPair, indices: IdentifierIndices): PrimaryStar | null {
  const position = primary.gaia === null ? null : heldStarPosition(primary, indices);
  return position === null ? null : { gaia: valueOf(primary.gaia), hip: valueOf(primary.hip), position, matchedHere: false };
}

function evidenceOver(pairs: readonly DecomposedPair[], indices: IdentifierIndices, catalogue: CompanionCatalogue, turnedDeg = 0): { readonly p: DecomposedPair; readonly e: CompanionEvidence }[] {
  return pairs.flatMap((p) => {
    const primary = primaryOf(p, indices);
    const thetaLast = p.pair.thetaLast === null ? null : (p.pair.thetaLast + turnedDeg) % 360;
    const e = primary === null ? null : companionEvidence({ ...p.pair, thetaLast }, primary, catalogue);
    return e === null ? [] : [{ p, e }];
  });
}

export interface ChanceBand {
  /** The rule's own figure, from and up to. */
  readonly chance: readonly [number, number];
  readonly matched: number;
  readonly wrong: number;
}

const CHANCE_EDGES = [0, 0.001, 0.01, 0.03, 0.1, 0.3, 1];

/** Over the companions SIMBAD identifies: what the rule claims against what is wrong, and the share of held stars it finds at a limit. */
export function calibration(pairs: readonly DecomposedPair[], indices: IdentifierIndices, catalogue: CompanionCatalogue) {
  const known = evidenceOver(pairs.filter((p) => simbadIdentified(p) && p.primary.gaia?.origin.kind === 'own'), indices, catalogue);
  const shareOf = cataloguedShares(known.map(({ e }) => e));
  const held = new Set(catalogue.stars.map((s) => s.gaia));
  const results = known.map(({ p, e }) => {
    const best = likeliestStar(e, shareOf(e.pair));
    const source = p.secondary.gaia!.value;
    return { chance: best?.chance ?? Infinity, right: best !== null && catalogue.stars[best.star].gaia === source, held: held.has(source) };
  });
  const bands = CHANCE_EDGES.slice(1).map((to, i): ChanceBand => {
    const inBand = results.filter(({ chance }) => chance >= CHANCE_EDGES[i] && chance < to);
    return { chance: [CHANCE_EDGES[i], to], matched: inBand.length, wrong: inBand.filter(({ right }) => !right).length };
  });
  const heldStars = results.filter((r) => r.held);
  return { bands, foundAt: (limit: number): number => heldStars.filter(({ chance, right }) => right && chance < limit).length / heldStars.length };
}

/** How many companions past `minRhoArcsec` that no identifier binds the rule matches, at the angle WDS prints and with it turned. */
export function turnedMatches(
  pairs: readonly DecomposedPair[], indices: IdentifierIndices, catalogue: CompanionCatalogue, minRhoArcsec: number, limits: readonly number[],
): { readonly turnedDeg: number; readonly matched: readonly number[] }[] {
  const unbound = pairs.filter(({ pair, secondary: { gaia } }) => (pair.rhoLast ?? 0) >= minRhoArcsec && (gaia === null || gaia.via === 'position_pm' || gaia.via === 'position_nopm'));
  const shareOf = cataloguedShares(evidenceOver(unbound, indices, catalogue).map(({ e }) => e));
  return [0, 90, 270].map((turnedDeg) => {
    const chances = evidenceOver(unbound, indices, catalogue, turnedDeg).map(({ e }) => likeliestStar(e, shareOf(e.pair))?.chance ?? Infinity);
    return { turnedDeg, matched: limits.map((limit) => chances.filter((c) => c < limit).length) };
  });
}
