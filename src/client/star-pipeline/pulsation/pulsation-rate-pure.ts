// How fast a pulsating star's brightness changes, for the clock cadence.
// See README.md#the-redraw-rate.

import { SECONDS_PER_DAY } from '../../../astro-core/astronomy-constants';
import { CADENCE_BRIGHTNESS_STEPS, CADENCE_CAP_SIM_S } from '../../render-gate/cadence/clock-cadence-pure';
import { FLUX_FRAC_PER_MAG, VISIBLE_STEP_FLOOR } from '../../visible-step/visible-step-pure';

/** The pulse's magnitude term at a model time, `star-vertex-tsl.ts`'s own. */
function pulsationMag(amplitudeMag: number, periodDays: number, modelDays: number): number {
  return -0.5 * amplitudeMag * Math.cos((2 * Math.PI * modelDays) / periodDays);
}

/** Flux fraction per sim second at the steepest point of the cycle. */
export function peakPulsationFluxRate(amplitudeMag: number, periodDays: number): number {
  return (FLUX_FRAC_PER_MAG * Math.PI * amplitudeMag) / (periodDays * SECONDS_PER_DAY);
}

/** Flux fraction per sim second at a model time. */
export function pulsationFluxRate(amplitudeMag: number, periodDays: number, modelDays: number): number {
  return peakPulsationFluxRate(amplitudeMag, periodDays)
    * Math.abs(Math.sin((2 * Math.PI * modelDays) / periodDays));
}

/** Flux fraction between two model times. */
export function pulsationFluxChange(
  amplitudeMag: number, periodDays: number, fromDays: number, toDays: number,
): number {
  const dMag = pulsationMag(amplitudeMag, periodDays, toDays) - pulsationMag(amplitudeMag, periodDays, fromDays);
  return Math.abs(10 ** (-0.4 * dMag) - 1);
}

/** Whether a star could ever ask for a frame sooner than the cap: its
 *  steepest slope, drawn wide enough to take the smallest visible step. */
export function canOutpaceCap(amplitudeMag: number, periodDays: number): boolean {
  if (!(amplitudeMag > 0 && periodDays > 0)) return false;
  const stepsPerSimS = peakPulsationFluxRate(amplitudeMag, periodDays) / VISIBLE_STEP_FLOOR;
  return stepsPerSimS * CADENCE_CAP_SIM_S > CADENCE_BRIGHTNESS_STEPS;
}
