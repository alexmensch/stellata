// Where a pulsating star sits in its cycle, and the magnitude that moves it
// by. See README.md#running-on-the-model-clock.

import type { Vector4 } from 'three';
import type { Catalog } from '../../loaders/catalog-loader';

export const PHASE_BLOCK_DAYS = 32;

/** No cycle completes faster than this in real time. */
const ANTI_STROBE_PERIOD_S = 4;

/** What one precision of arithmetic supplies, so the shader, its float32
 *  test and the CPU mirror run the same expression. */
export interface PhaseArithmetic<N> {
  fract(a: N): N;
  add(a: N, b: N): N;
  mul(a: N, b: N): N;
  div(a: N, b: N): N;
}

const fract = (x: number) => x - Math.floor(x);

export const FLOAT64: PhaseArithmetic<number> = {
  fract, add: (a, b) => a + b, mul: (a, b) => a * b, div: (a, b) => a / b,
};

/** Cycles a period completes in one block, whole cycles dropped. */
export function phasePerBlock(periodDays: number): number {
  return periodDays > 0 ? (PHASE_BLOCK_DAYS / periodDays) % 1 : 0;
}

/** The largest phase a packed code holds: a float32 steps by this much below 1 at the highest class code. */
const MAX_PACKED_PHASE = 1 - 2 ** -20;

/** One number per star, the class code plus the phase it is drawn at on J2000: its own, or maximum light where nothing anchors it. */
export function packPulsation(varType: number, phaseAtJ2000: number): number {
  return varType + (Number.isNaN(phaseAtJ2000) ? 0 : Math.min(phaseAtJ2000, MAX_PACKED_PHASE));
}

/** Cycle fraction at `blocks` whole blocks and `restDays` from J2000, from the phase `packed` holds (`packPulsation`). */
export function splitClockPhase<N>(
  m: PhaseArithmetic<N>, blocks: N, restDays: N, perBlock: N, periodDays: N, packed: N,
): N {
  return m.fract(m.add(m.add(m.fract(m.mul(blocks, perBlock)), m.fract(packed)), m.div(restDays, periodDays)));
}

/** A power of two, so float32 multiplies by it exactly. */
export const FLOOR_OFFSET_BLOCKS = 4096;

/** Cycle fraction of a star held at the anti-strobe floor. */
export function flooredPhase<N>(m: PhaseArithmetic<N>, floorPhase: N, perBlock: N, offsetBlocks: N): N {
  return m.fract(m.add(floorPhase, m.fract(m.mul(perBlock, offsetBlocks))));
}

/** `uPulsationClock`. Components: README.md#running-on-the-model-clock. */
export type PulsationClock = Readonly<Vector4>;

export function setPulsationClock(out: Vector4, modelDays: number, daysPerRealSec: number): Vector4 {
  const blocks = Math.floor(modelDays / PHASE_BLOCK_DAYS);
  const floorDays = daysPerRealSec * ANTI_STROBE_PERIOD_S;
  return out.set(
    blocks,
    modelDays - blocks * PHASE_BLOCK_DAYS,
    floorDays,
    floorDays > 0 ? fract(modelDays / floorDays) : 0,
  );
}

/** Days since J2000. */
export function clockModelDays(clock: PulsationClock): number {
  return clock.x * PHASE_BLOCK_DAYS + clock.y;
}

/** The same warp, `days` earlier. */
export function earlierClock(clock: PulsationClock, days: number, out: Vector4): Vector4 {
  return setPulsationClock(out, clockModelDays(clock) - days, clock.z / ANTI_STROBE_PERIOD_S);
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
  return Math.max(periodDays, clock.z);
}

/** Cycle fraction, φ = 0 at maximum light. */
export function pulsationPhase(clock: PulsationClock, periodDays: number, packed: number): number {
  const perBlock = phasePerBlock(periodDays);
  return periodDays < clock.z
    ? flooredPhase(FLOAT64, clock.w, perBlock, FLOOR_OFFSET_BLOCKS)
    : splitClockPhase(FLOAT64, clock.x, clock.y, perBlock, periodDays, packed);
}

/** Where a star sits in its pulsation cycle THIS frame. */
export function pulsationPhaseInto(
  catalog: Pick<Catalog, 'periodDays' | 'amplitudeMag' | 'pulsationCode'>,
  idx: number,
  suppressPulsation: Float32Array | null | undefined,
  clock: PulsationClock,
  out: PulsationPhase,
): PulsationPhase {
  out.amp = activePulsationAmp(catalog, idx, suppressPulsation);
  out.cos = out.amp > 0
    ? Math.cos(2 * Math.PI * pulsationPhase(clock, catalog.periodDays[idx], catalog.pulsationCode[idx]))
    : 0;
  return out;
}

/** The pulse's shift of a star's magnitude. */
export function pulsationMag({ amp, cos }: PulsationPhase): number {
  return -0.5 * amp * cos;
}
