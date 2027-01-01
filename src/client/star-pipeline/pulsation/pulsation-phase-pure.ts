// Where a pulsating star sits in its cycle, and the magnitude that moves it
// by. See README.md#running-on-the-model-clock.

import type { Catalog } from '../../loaders/catalog-loader';

/** The model clock, as the shared uniforms hold it. */
export interface PulsationClock {
  uModelDays: { value: number };
  uModelDaysPerRealSec: { value: number };
  uMinPeriodSec: { value: number };
}

export interface PulsationPhase {
  /** Active V-band amplitude — 0 on a non-pulsator or a suppressed one. */
  amp: number;
  /** `cos 2πφ`, and 0 wherever `amp` is, so both swings vanish together. */
  cos: number;
}

/** The GCVS amplitude the vertex shader will actually swing this star
 *  by — zero wherever `iSuppressPulsation` gates the pulsation block off
 *  (`../../webgpu/star/star-vertex-tsl.ts`). Every CPU mirror of that gate
 *  routes through here. */
export function activePulsationAmp(
  catalog: Pick<Catalog, 'periodDays' | 'amplitudeMag'>,
  idx: number,
  suppressPulsation?: Float32Array | null,
): number {
  const amp = catalog.amplitudeMag[idx];
  if (catalog.periodDays[idx] <= 0 || amp <= 0) return 0;
  return suppressPulsation && suppressPulsation[idx] > 0.5 ? 0 : amp;
}

/** The period a star is drawn at: its own, or the anti-strobe floor. */
export function effectivePeriodDays(clock: PulsationClock, periodDays: number): number {
  return Math.max(periodDays, clock.uModelDaysPerRealSec.value * clock.uMinPeriodSec.value);
}

/** Cycle fraction at a model time, φ = 0 at maximum light. */
export function pulsationPhase(clock: PulsationClock, periodDays: number, modelDays = clock.uModelDays.value): number {
  const cycles = modelDays / effectivePeriodDays(clock, periodDays);
  return cycles - Math.floor(cycles);
}

/** Where a star sits in its pulsation cycle THIS frame. */
export function pulsationPhaseInto(
  catalog: Pick<Catalog, 'periodDays' | 'amplitudeMag'>,
  idx: number,
  suppressPulsation: Float32Array | null | undefined,
  clock: PulsationClock,
  out: PulsationPhase,
): PulsationPhase {
  out.amp = activePulsationAmp(catalog, idx, suppressPulsation);
  out.cos = out.amp > 0 ? Math.cos(2 * Math.PI * pulsationPhase(clock, catalog.periodDays[idx])) : 0;
  return out;
}

/** The pulse's shift of a star's magnitude. */
export function pulsationMag({ amp, cos }: PulsationPhase): number {
  return -0.5 * amp * cos;
}
