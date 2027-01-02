// See README.md#when-a-clouds-dimming-is-skipped.

import { ARCSEC_TO_RAD } from '../../../astro-core/astronomy-constants';
import { AV_PER_EZGR, AV_PER_NH_PC } from '../../../astro-core/baker-constants';
import { angularRadiusPx } from '../../util/orbit-line';
import { visibleStep } from '../../visible-step/visible-step-pure';
import type { CloudBrick } from '../cloud-surfaces-loader';
import { ALPHA_CAP, TAU_PER_AV, cloudModelDensity } from './cloud-presence-pure';

const MODEL_RADIAL_STEPS = 256;

/** A_V integrated over the traced volume, mag·pc². */
export function brickAvAreaMagPc2(brick: CloudBrick): number {
  let sum = 0;
  const { data } = brick;
  for (let i = 0; i < data.length; i++) sum += data[i];
  return (sum / 255) * brick.densityMax * AV_PER_EZGR * brick.stepPc ** 3;
}

/** `brickAvAreaMagPc2` for a cloud on the analytic model. */
export function modelAvAreaMagPc2(
  axes: readonly [number, number, number],
  n0Cal: number,
  rflatPc: number,
  p: number,
  uEnv: number,
  envelopeFadeStart: number,
): number {
  const du = uEnv / MODEL_RADIAL_STEPS;
  let sum = 0;
  for (let i = 0; i < MODEL_RADIAL_STEPS; i++) {
    const u = (i + 0.5) * du;
    sum += cloudModelDensity(u, axes[2], n0Cal, rflatPc, p, uEnv, envelopeFadeStart) * u * u * du;
  }
  return 4 * Math.PI * axes[0] * axes[1] * axes[2] * sum * AV_PER_NH_PC;
}

/** Fraction of the background light, never under-stated. */
export function maxDimming(
  avAreaMagPc2: number,
  radiusPc: number,
  distancePc: number,
  omegaSummationArcsec2: number,
): number {
  const nearPc = distancePc - radiusPc;
  if (nearPc <= 0) return ALPHA_CAP;
  const patchAreaPc2 = omegaSummationArcsec2 * (ARCSEC_TO_RAD * nearPc) ** 2;
  return Math.min(ALPHA_CAP, (TAU_PER_AV * avAreaMagPc2) / patchAreaPc2);
}

export function canDimVisibly(
  avAreaMagPc2: number,
  radiusPc: number,
  distancePc: number,
  pxPerRadian: number,
  omegaSummationArcsec2: number,
): boolean {
  const patchRadiusPx = Math.sqrt(omegaSummationArcsec2 / Math.PI) * ARCSEC_TO_RAD * pxPerRadian;
  const widthPx = 2 * (angularRadiusPx(radiusPc, distancePc, pxPerRadian) + patchRadiusPx);
  return maxDimming(avAreaMagPc2, radiusPc, distancePc, omegaSummationArcsec2)
    >= visibleStep(widthPx);
}
