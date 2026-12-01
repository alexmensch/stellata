// The floor under every dwell band, shared by --baseline and --against-pin.
// Derivations: README.md.

import type { ScenarioName } from '../scenarios';

/** README.md#the-whole-frame-floor */
export const DWELL_FLOOR_MS = 0.25;
export const DWELL_FLOOR_FRACTION = 0.01;

export type ComputeStatistic = 'p10' | 'p50';

export interface ComputeGate {
  readonly statistic: ComputeStatistic;
  readonly scatterFloorMs: number;
}

/** Per vantage, the compute-stream statistic the row gates on and 1.5× its
 *  scatter rounded up to 0.05 — README.md#the-compute-floor. */
export const COMPUTE_GATE: Readonly<Record<ScenarioName, ComputeGate>> = {
  mw120: { statistic: 'p10', scatterFloorMs: 0.05 },
  sol: { statistic: 'p10', scatterFloorMs: 0.60 },
  earth: { statistic: 'p10', scatterFloorMs: 0.55 },
  mw50: { statistic: 'p10', scatterFloorMs: 0.05 },
  lg: { statistic: 'p10', scatterFloorMs: 0.05 },
};

/** Chrome's `performance.now()` resolution: every cpu-p50 is a whole number of these. */
export const CPU_CLOCK_STEP_MS = 0.1;

/** 1.5× each vantage's cpu-p50 scatter, rounded up to whole clock steps and
 *  never under one — README.md#the-cpu-floor. */
export const CPU_SCATTER_FLOOR_MS: Readonly<Record<ScenarioName, number>> = {
  mw120: 1.7,
  sol: 0.3,
  earth: 0.2,
  mw50: 0.3,
  lg: 0.1,
};

function floorFor(floorMs: number, baselineMs: number): number {
  return Math.max(floorMs, DWELL_FLOOR_FRACTION * baselineMs);
}

export function dwellFloorMs(baselineMs: number): number {
  return floorFor(DWELL_FLOOR_MS, baselineMs);
}

/** README.md#the-compute-floor */
export function computeFloorMs(name: ScenarioName, baselineMs: number): number {
  return floorFor(Math.min(COMPUTE_GATE[name].scatterFloorMs, DWELL_FLOOR_MS), baselineMs);
}

/** Uncapped, and half a step wide of its constant — README.md#the-cpu-floor. */
export function cpuFloorMs(name: ScenarioName, baselineMs: number): number {
  return floorFor(CPU_SCATTER_FLOOR_MS[name] + CPU_CLOCK_STEP_MS / 2, baselineMs);
}
