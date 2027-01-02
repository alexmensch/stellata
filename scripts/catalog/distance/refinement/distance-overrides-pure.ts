// The distance-override layers: a published distance, Bailer-Jones eligibility and lookup, and the LMC kinematic snap. See README.md.

import type { DistVia } from '../../../../src/catalog-format/record/catalog-pure';
import { parallaxSignalToNoise, type MeasuredParallax } from '../../cited-parallax';
import type { CitedValue } from '../../cascade-result';
import { sourceRowRef, type AnySourceRowRef, type RowKeyed } from '../../../util/sources/row-ref-pure';

/** Bailer-Jones posteriors by Gaia DR3 source_id, with the declaration their rows cite. */
export interface BailerJonesIndex {
  readonly source: RowKeyed<string>;
  readonly distPc: ReadonlyMap<string, number>;
  /** The sources whose distance here is the geometric median: the dust-dimmed stars'. */
  readonly geometric: ReadonlySet<string>;
}

/** Which of a source's two posteriors stands in for the inverted parallax: README.md#layer-1--bailer-jones-dr3-override. */
export type PosteriorBasis = 'preferred' | 'geometric';

/** Whether a record is eligible for the Bailer-Jones override: it resolves to a
 *  Gaia DR3 source_id AND the parallax its own cascade settled on is Gaia's.
 *
 *  B-J publishes a Bayesian posterior over a Gaia parallax, so it may only
 *  supersede that same parallax. Applied to a record whose distance rests on
 *  Hipparcos, CNS5 or Gliese instead, it would discard a measurement and
 *  substitute a posterior computed from a different, worse one, moving stars
 *  onto the Galactic-density prior tail at ~10–40 kpc. The predicate is the
 *  first-hand parallax tier, never an inherited editorial cell
 *  (`/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers`). */
export function isBailerJonesEligible(
  gaiaSourceId: string | null,
  distVia: DistVia,
): boolean {
  return !!gaiaSourceId && distVia === 'gaia_dr3_inversion';
}

/** The posterior distance in parsecs, B-J's own unit.
 *
 *  Every distance-override layer (Bailer-Jones, LMC kinematic, and future SMC
 *  kinematic / structural-disc / OGLE Cepheid layers) returns a bare distance:
 *  absmag is derived once from the V cascade and the distance the whole stack
 *  settled on (`../../photometry/README.md#the-v-cascade`), so a layer cannot
 *  place a star at a new distance while lighting it for the old one. xyz is
 *  likewise not a layer's business — position is direction × distance, with
 *  the direction resolved independently by the direction cascade. */
export function applyBailerJonesOverride(
  gaiaSourceId: string | null,
  bailerJones: BailerJonesIndex,
): { distPc: number; ref: AnySourceRowRef; basis: PosteriorBasis } | null {
  if (!gaiaSourceId) return null;
  const distPc = bailerJones.distPc.get(gaiaSourceId);
  return distPc === undefined ? null : { distPc, ref: sourceRowRef(bailerJones.source, gaiaSourceId), basis: bailerJones.geometric.has(gaiaSourceId) ? 'geometric' : 'preferred' };
}

// ---- LMC kinematic distance override -------------------------------------

// LMC kinematic parameters. References:
//   - Pietrzyński 2019 (/data/papers/index.md#pietrzynski2019):
//     eclipsing-binary distance 49.59 kpc, ± 0.09 statistical ± 0.54
//     systematic (shipped as 49.594, an open decision:
//     /scripts/catalog/distance/refinement/README.md#layer-2--lmc-kinematic-override).
//   - van der Marel 2014 (/data/papers/index.md#vandermarel2014):
//     PM dynamical centre (RA, Dec) = (78.76°, −69.19°)
//     = (05h 15m 02s, −69° 11′ 24″) — their PM-field fit, not the NED/SIMBAD
//     photometric centre (05h 23m 34s, −69° 45′). Same paper's centre-of-mass
//     bulk PM: μ_α* = +1.910 ± 0.020, μ_δ = +0.229 ± 0.047 mas/yr. The gate centre below (1.85, 0.20) is a
//     rounded working value toward the field-mean (centroid) PM — the
//     COM−gate difference (≤ 0.07 mas/yr) and the disc's internal-rotation
//     spread (±0.3 mas/yr) both sit well inside the ±0.5 tolerance.
//   - The 15° cone is wide enough to admit the visible disc and
//     30 Doradus while keeping confusion with Galactic foreground low.
// Tolerances chosen so Galactic halo / runaway stars in the same sky region
// (which have very different PMs) fail the test — see catalog-pure.test.ts.
export const LMC_DISTANCE_PC = 49_594;
export const LMC_CENTRE_RA_HOURS = 5.25067;       // 78.76° / 15
export const LMC_CENTRE_DEC_DEG = -69.19;
export const LMC_CONE_HALF_ANGLE_DEG = 15;
export const LMC_PM_RA_CENTRE = 1.85;             // mas/yr
export const LMC_PM_DEC_CENTRE = 0.20;            // mas/yr
export const LMC_PM_TOLERANCE = 0.5;              // mas/yr per component

/** Angular separation (degrees) between two ICRS positions. Vector
 *  dot-product form — stable for small and wide separations alike, no
 *  cos/sin of differences. Input RA is hours, Dec is degrees. */
export function angularSeparationDeg(
  raHoursA: number,
  decDegA: number,
  raHoursB: number,
  decDegB: number,
): number {
  const raA = raHoursA * (Math.PI / 12);
  const raB = raHoursB * (Math.PI / 12);
  const decA = decDegA * (Math.PI / 180);
  const decB = decDegB * (Math.PI / 180);
  const cosDecA = Math.cos(decA);
  const cosDecB = Math.cos(decB);
  const ax = cosDecA * Math.cos(raA);
  const ay = cosDecA * Math.sin(raA);
  const az = Math.sin(decA);
  const bx = cosDecB * Math.cos(raB);
  const by = cosDecB * Math.sin(raB);
  const bz = Math.sin(decB);
  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  return Math.acos(dot) * (180 / Math.PI);
}

/** Whether (raHours, decDegrees) falls within the LMC sky cone. */
export function isInLmcCone(raHours: number, decDegrees: number): boolean {
  const sep = angularSeparationDeg(
    raHours, decDegrees,
    LMC_CENTRE_RA_HOURS, LMC_CENTRE_DEC_DEG,
  );
  return sep <= LMC_CONE_HALF_ANGLE_DEG;
}

export const LMC_PARALLAX_MAS = 1000 / LMC_DISTANCE_PC;

/** Measured, not chosen: `README.md#layer-2--lmc-kinematic-override`. */
export const LMC_PARALLAX_CONSISTENCY_SIGMA = 10;

export type LmcKinematicVerdict =
  | { kind: 'snap'; distPc: number }
  | { kind: 'parallax_rules_out' }
  | { kind: 'pm_outside_gate' }
  | { kind: 'no_pm' }
  | { kind: 'outside_cone' };

/** Every gate is evaluated here, so no caller can produce an override by
 *  forgetting one. */
export function applyLmcKinematicOverride(
  raHours: number,
  decDegrees: number,
  pmRa: number | null,
  pmDec: number | null,
  parallax: MeasuredParallax | null,
): LmcKinematicVerdict {
  if (!isInLmcCone(raHours, decDegrees)) return { kind: 'outside_cone' };
  if (pmRa === null || pmDec === null) return { kind: 'no_pm' };
  if (Math.abs(pmRa - LMC_PM_RA_CENTRE) > LMC_PM_TOLERANCE) return { kind: 'pm_outside_gate' };
  if (Math.abs(pmDec - LMC_PM_DEC_CENTRE) > LMC_PM_TOLERANCE) return { kind: 'pm_outside_gate' };
  const sigmaAboveLmc = parallax === null
    ? null
    : parallaxSignalToNoise(parallax.mas - LMC_PARALLAX_MAS, parallax.errMas);
  if (sigmaAboveLmc !== null && sigmaAboveLmc > LMC_PARALLAX_CONSISTENCY_SIGMA) {
    return { kind: 'parallax_rules_out' };
  }
  return { kind: 'snap', distPc: LMC_DISTANCE_PC };
}

/** What Layer 1 did to a star's distance; `absent` is an eligible star with no posterior on file. */
export type BailerJonesStep =
  | { readonly kind: 'override'; readonly ref: AnySourceRowRef; readonly basis: PosteriorBasis }
  | { readonly kind: 'absent' }
  | { readonly kind: 'not-applied' };

/** One star's own parallax, and the place and motion Layer 2 tests. */
export interface StarParallax {
  /** The Gaia source whose parallax this is (`isBailerJonesEligible`); null for any other catalogue's. */
  readonly gaiaSourceId: string | null;
  readonly parallax: MeasuredParallax;
  readonly raDeg: number;
  readonly decDeg: number;
  readonly pmRaMasyr: number | null;
  readonly pmDecMasyr: number | null;
  /** The distance a paper gives the star, whichever catalogue measured `parallax`; null for most. */
  readonly published: CitedValue<number> | null;
}

export interface RefinedDistance {
  readonly distPc: number;
  /** The published distance's row; null where none is stated. */
  readonly published: AnySourceRowRef | null;
  readonly bailerJones: BailerJonesStep;
  readonly lmc: LmcKinematicVerdict['kind'];
}

/** What a star's distance was read off once every layer had run. */
export const DISTANCE_LAYERS = ['inversion', 'bailer_jones', 'published', 'lmc_kinematic'] as const;
export type DistanceLayer = (typeof DISTANCE_LAYERS)[number];

/** The one order the layers win in. */
export function winningLayer({ published, bailerJones, lmc }: Omit<RefinedDistance, 'distPc'>): DistanceLayer {
  if (published !== null) return 'published';
  if (lmc === 'snap') return 'lmc_kinematic';
  return bailerJones.kind === 'override' ? 'bailer_jones' : 'inversion';
}

/** The distance a star gets alone: a published one, else its own parallax's inversion, then Layers 1 and 2 in their one valid order. */
export function refineDistance(star: StarParallax, bailerJones: BailerJonesIndex): RefinedDistance {
  const { gaiaSourceId, parallax, published } = star;
  const posterior = applyBailerJonesOverride(gaiaSourceId, bailerJones);
  const lmc = applyLmcKinematicOverride(star.raDeg / 15, star.decDeg, star.pmRaMasyr, star.pmDecMasyr, parallax);
  const steps: Omit<RefinedDistance, 'distPc'> = {
    published: published?.ref ?? null,
    bailerJones: posterior !== null ? { kind: 'override', ref: posterior.ref, basis: posterior.basis } : { kind: gaiaSourceId === null ? 'not-applied' : 'absent' },
    lmc: lmc.kind,
  };
  const distPc: Record<DistanceLayer, () => number> = {
    lmc_kinematic: () => LMC_DISTANCE_PC, bailer_jones: () => posterior!.distPc, published: () => published!.value, inversion: () => 1000 / parallax.mas,
  };
  return { distPc: distPc[winningLayer(steps)](), ...steps };
}
