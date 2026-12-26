// The two witnesses that read a fitted Gaia row: both sides' rows against each other, and one side's against the other's HIP2 anchor. See README.md#what-each-witness-decides.

import { onCommonFooting, type CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import type { Parallax } from '../astrometry/system-anchors-pure';
import { ESCAPE_VELOCITY_SAFETY_FACTOR, escapeVelocityKmS, transverseVelocityKmS } from './escape-velocity-pure';
import type { PairEvidence, Testimony } from './evidence-pure';
import { gaiaFitDistrusted, gaiaFor, hip2Anchor, trustedGaiaFor } from './parallax-sides-pure';
import { SEPARATION_LIMIT_PC, separationAu, separationExceedsLimit } from './separation-pure';

export const BOTH_GAIA_PLX_GATE_SIGMA = 3.0;
export const ASYMM_PLX_GATE_SIGMA = 3.0;
export const ESCAPE_GATE_BUDGET_COLLOCATION_SIGMA = 2.0;

/** Both parallaxes positive: their depth gap plus its 2σ falls inside the tidal limit. */
function positivelyCollocated(p: Parallax, s: Parallax): boolean {
  const dP = 1000.0 / p.parallaxMas;
  const dS = 1000.0 / s.parallaxMas;
  const sigmaP = (1000.0 * (p.parallaxErrorMas ?? 0.0)) / p.parallaxMas ** 2;
  const sigmaS = (1000.0 * (s.parallaxErrorMas ?? 0.0)) / s.parallaxMas ** 2;
  return Math.abs(dP - dS) + ESCAPE_GATE_BUDGET_COLLOCATION_SIGMA * Math.hypot(sigmaP, sigmaS) < SEPARATION_LIMIT_PC;
}

export function compareGaiaRows(
  p: CalibratedGaiaRow, s: CalibratedGaiaRow, rhoArcsec: number | null, totalMassMsun: number, orbitalPmBudgetKmS: number,
): Testimony {
  const footed = onCommonFooting(p, s);
  if (footed === null) return 'silent';
  const [pPar, sPar] = footed;
  if (pPar.parallaxErrorMas === null || sPar.parallaxErrorMas === null) return 'silent';
  const nonPositive = pPar.parallaxMas <= 0.0 || sPar.parallaxMas <= 0.0;
  const sigmaCombined = Math.hypot(pPar.parallaxErrorMas, sPar.parallaxErrorMas);
  if (Math.abs(pPar.parallaxMas - sPar.parallaxMas) >= BOTH_GAIA_PLX_GATE_SIGMA * sigmaCombined) {
    if (nonPositive || separationExceedsLimit(pPar, sPar, rhoArcsec)) return 'optical';
  }
  if (nonPositive) return 'physical';
  if (p.pmraMasyr === null || s.pmraMasyr === null || p.pmdecMasyr === null || s.pmdecMasyr === null) return 'physical';
  const dpm = Math.hypot(p.pmraMasyr - s.pmraMasyr, p.pmdecMasyr - s.pmdecMasyr);
  const dPc = 2000.0 / (pPar.parallaxMas + sPar.parallaxMas);
  const vEscape = escapeVelocityKmS(totalMassMsun, separationAu(pPar, sPar, rhoArcsec));
  if (vEscape === null) return 'physical';
  const budget = orbitalPmBudgetKmS > 0.0 && positivelyCollocated(pPar, sPar) ? orbitalPmBudgetKmS : 0.0;
  return transverseVelocityKmS(dpm, dPc) > ESCAPE_VELOCITY_SAFETY_FACTOR * vEscape + budget ? 'optical' : 'physical';
}

/** A distrusted fit may keep a pair here, never reject one. */
export function gaiaPairTestimony({ pair: { pair, primary, secondary }, totalMassMsun, orbitalPmBudgetKmS, indices }: PairEvidence): Testimony {
  const p = gaiaFor(primary, indices);
  const s = gaiaFor(secondary, indices);
  if (p === null || s === null) return 'silent';
  const answer = compareGaiaRows(p, s, pair.rhoLast, totalMassMsun, orbitalPmBudgetKmS);
  return answer === 'optical' && (gaiaFitDistrusted(p, indices) || gaiaFitDistrusted(s, indices)) ? 'silent' : answer;
}

export function compareGaiaToAnchor(gaia: GaiaAstrometryRow, anchor: Parallax, rhoArcsec: number | null): Testimony {
  if (gaia.parallaxMas === null || gaia.parallaxErrorMas === null) return 'silent';
  const sigmaCombined = Math.hypot(gaia.parallaxErrorMas, anchor.parallaxErrorMas ?? 0.0);
  if (Math.abs(gaia.parallaxMas - anchor.parallaxMas) < ASYMM_PLX_GATE_SIGMA * sigmaCombined) return 'physical';
  if (gaia.parallaxMas <= 0.0 || anchor.parallaxMas <= 0.0) return 'optical';
  const own = { parallaxMas: gaia.parallaxMas, parallaxErrorMas: gaia.parallaxErrorMas };
  return separationExceedsLimit(anchor, own, rhoArcsec) ? 'optical' : 'physical';
}

export function mixedParallaxTestimony({ pair: { pair, primary, secondary }, indices }: PairEvidence): Testimony {
  const p = trustedGaiaFor(primary, indices);
  const s = trustedGaiaFor(secondary, indices);
  if ((p === null) === (s === null)) return 'silent';
  const [gaia, saturated] = p === null ? [s!, primary] : [p, secondary];
  const anchor = hip2Anchor(saturated, indices);
  return anchor === null ? 'silent' : compareGaiaToAnchor(gaia, anchor, pair.rhoLast);
}
