// The radial-velocity witness: two Gaia velocities too far apart for the pair's own gravity. See README.md#radial-velocity.

import { boundSpeedLimitKmS } from './escape-velocity-pure';
import type { PairEvidence } from './evidence-pure';
import { gaiaFor } from './parallax-sides-pure';

export const RV_DIFFERENCE_SIGMA = 3.0;
/** What an unresolved companion of either star may add to its velocity. */
export const RV_COMPANION_ALLOWANCE_KM_S = 5.0;

interface VelocityPair {
  readonly apartKmS: number;
  readonly errorKmS: number;
  /** 2.5 escape velocities, the tighter pairs' motion and a hidden companion's share. */
  readonly reachKmS: number;
}

/** Null without two sources' velocities with their errors, a positive parallax and a separation. */
function velocityPair(e: PairEvidence): VelocityPair | null {
  const p = gaiaFor(e.pair.primary, e.indices);
  const s = gaiaFor(e.pair.secondary, e.indices);
  if (p === null || s === null || p.ref.row === s.ref.row) return null;
  if (p.radialVelocityKmS === null || p.radialVelocityErrorKmS === null || s.radialVelocityKmS === null || s.radialVelocityErrorKmS === null) return null;
  const nearerMas = Math.max(p.parallaxMas ?? 0.0, s.parallaxMas ?? 0.0);
  if (nearerMas <= 0.0) return null;
  const boundKmS = boundSpeedLimitKmS(e.totalMassMsun, e.pair.pair.rhoLast, nearerMas);
  if (boundKmS === null) return null;
  return {
    apartKmS: Math.abs(p.radialVelocityKmS - s.radialVelocityKmS),
    errorKmS: Math.hypot(p.radialVelocityErrorKmS, s.radialVelocityErrorKmS),
    reachKmS: boundKmS + e.subPairMotion.slowKmS + e.subPairMotion.fastKmS + RV_COMPANION_ALLOWANCE_KM_S,
  };
}

/** Whether the pair has two velocities to weigh. */
export const weighsVelocities = (e: PairEvidence): boolean => velocityPair(e) !== null;

/** Never `physical`: two stars at one velocity are common. */
export function radialVelocityTestimony(e: PairEvidence): 'optical' | 'silent' {
  const v = velocityPair(e);
  return v !== null && v.apartKmS > RV_DIFFERENCE_SIGMA * v.errorKmS && v.apartKmS > v.reachKmS ? 'optical' : 'silent';
}
