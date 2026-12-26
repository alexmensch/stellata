// Escape and transverse velocity, and how far past escape a pair may read before Stage 5 calls it unbound. See README.md#what-each-witness-decides.

import { KM_S_PER_AU_YR } from '../../../src/astro-core/astronomy-constants';

export const ESCAPE_VELOCITY_SAFETY_FACTOR = 2.5;
/** Circular speed at 1 AU around 1 M☉: 2π AU/yr. */
export const CIRCULAR_KM_S_1AU_1MSUN = 2.0 * Math.PI * KM_S_PER_AU_YR;

/** Null for a non-positive separation: a collocated pair, treated as bound. */
export function escapeVelocityKmS(mTotalMsun: number, rAu: number): number | null {
  return rAu <= 0.0 ? null : CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt((2.0 * mTotalMsun) / rAu);
}

export function transverseVelocityKmS(dpmMasyr: number, dPc: number): number {
  return KM_S_PER_AU_YR * (dpmMasyr / 1000.0) * dPc;
}

/** The inverse of `transverseVelocityKmS`. */
export function properMotionMasyr(vKmS: number, dPc: number): number {
  return (1000.0 * vKmS) / (KM_S_PER_AU_YR * dPc);
}
