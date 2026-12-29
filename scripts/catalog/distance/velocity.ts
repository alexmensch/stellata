// Space-motion velocity: the pc/yr assembly, its unit conversions and sanity
// thresholds, and which catalogue supplied the proper motion.

import { alongBasis, equatorialTangentBasis, type UnitVector } from '../../../src/astro-core/equatorial-basis';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import {
  DAYS_PER_JULIAN_YEAR, KM_PC, MAS_TO_RAD, SECONDS_PER_DAY,
} from '../../../src/astro-core/astronomy-constants';

// Which catalogue supplied the space-motion PM for this row's velocity —
// provenance, not coherence. It maps off the direction tier wherever that tier
// carries a PM; where it does not, `pm-rescue.ts` re-keys on the record's own
// designations and this names whichever catalogue that reached. `zero` is what
// survives both. Pinned per-tier in build-counts.
export const VELOCITY_VIA_VALUES = [
  'gaia_pm',
  'hip2_pm',
  'tycho2_pm',
  'cns5_pm',
  'gliese_pm',
  'simbad_pm',
  'zero',
] as const;

export type VelocityVia = (typeof VELOCITY_VIA_VALUES)[number];

export const KM_S_TO_PC_YR = KM_PC * DAYS_PER_JULIAN_YEAR * SECONDS_PER_DAY;

// Space-velocity sanity ceiling. The Galactic escape velocity near Sol is
// ~530 km/s; the fastest known hypervelocity stars reach ~1700 km/s but none
// is a record here, so a ceiling at 1500 (~3× escape) clamps no real star. A
// computed speed past it is a
// PM×distance artifact — noisy proper motion on a faint distant star, where
// v = d·μ blows a spurious sub-arcsec/yr μ up to thousands of km/s. Such
// rows drop to zero velocity (kept at J2016.0, the same fall-through as
// no-PM rows) rather than streaking across the sky under the epoch-advance.
// Finer per-row PM-S/N filtering is future work.
export const VELOCITY_SANITY_CEILING_KM_S = 1500;
export const VELOCITY_SANITY_CEILING_PC_YR =
  VELOCITY_SANITY_CEILING_KM_S * KM_S_TO_PC_YR;

// Local Galactic escape velocity: Piffl 2014
// (/data/papers/index.md#piffl2014) measure 533 +54/−41 km/s in the Galactic
// rest frame; the threshold here is 550, an open decision
// (README.md#the-escape-speed-threshold-departs-from-its-source). A star
// faster than this is unbound — genuinely exceptional (a handful of proven
// hypervelocity stars Galaxy-wide), so a large above-escape population is
// almost entirely PM×distance / bad-RV artifacts. These rows are NOT
// clamped (a proven escaper must survive); they are counted + logged as a
// tracked ratchet (`placement.velocity.above-escape`) so the artifact tail
// is visible and can drive finer per-row PM-S/N + RV-sanity filtering.
export const GALACTIC_ESCAPE_VELOCITY_KM_S = 550;
export const GALACTIC_ESCAPE_VELOCITY_PC_YR =
  GALACTIC_ESCAPE_VELOCITY_KM_S * KM_S_TO_PC_YR;

/** Where a space velocity falls against the two thresholds: kept below escape,
 *  kept but above it, or past the sanity ceiling and zeroed. */
export type SpeedBand = 'bound' | 'above_escape' | 'clamped';

export function speedBand(speedPcYr: number): SpeedBand {
  if (speedPcYr > VELOCITY_SANITY_CEILING_PC_YR) return 'clamped';
  return speedPcYr > GALACTIC_ESCAPE_VELOCITY_PC_YR ? 'above_escape' : 'bound';
}

/** A record's space velocity, pc/yr, and whether it was measured. One flat object, since the build holds one per record:
 *  /scripts/util/heap-budget/README.md#buildcatalog. `unmeasured` ships its radial term alone, or zero, until its system lends it a motion. */
export type StarMotion = MeasuredMotion | (UnitVector & { readonly kind: 'unmeasured' });

export interface MeasuredMotion extends UnitVector {
  readonly kind: 'measured';
  /** What a mint measured it from; null on the record walk's, whose placement rows say so, and on a blend. */
  readonly source: MintMotionSource | null;
}

/** `record`: the origin key of the star measured, which a star that was lent the motion is not. */
export interface MintMotionSource {
  readonly record: string;
  readonly via: VelocityVia;
  readonly evidence: readonly AnySourceRowRef[];
}

export const NO_MOTION: StarMotion = { kind: 'unmeasured', x: 0, y: 0, z: 0 };

/** Space-motion velocity in the equatorial Cartesian frame `catalog.bin`
 *  uses, in pc/yr:
 *
 *      v = v_r·û + d·MAS_TO_RAD·(μ_α*·ê + μ_δ·n̂)
 *
 *  `pmraMasyr` is μ_α* (cos δ-applied); do NOT divide by cos δ. `distancePc`
 *  is the final distance-stack output. Missing PM → tangential term zero;
 *  missing RV → radial term zero. See /docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t.
 * */
export function velocityPcPerYr(
  raDeg: number,
  decDeg: number,
  pmraMasyr: number | null,
  pmdecMasyr: number | null,
  distancePc: number,
  rvKmS: number | null,
): UnitVector {
  const vr = rvKmS === null ? 0 : rvKmS * KM_S_TO_PC_YR;
  const kEast = pmraMasyr === null ? 0 : pmraMasyr * MAS_TO_RAD * distancePc;
  const kNorth = pmdecMasyr === null ? 0 : pmdecMasyr * MAS_TO_RAD * distancePc;
  return alongBasis(equatorialTangentBasis(raDeg, decDeg), vr, kEast, kNorth);
}
