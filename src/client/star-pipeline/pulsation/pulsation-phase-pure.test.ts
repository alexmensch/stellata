import { describe, expect, it } from 'vitest';
import { Vector4 } from 'three';
import { CLOCK_MAX_JYEAR, CLOCK_MIN_JYEAR } from '../../../astro-core/clock-window';
import { DAYS_PER_JULIAN_YEAR } from '../../../astro-core/astronomy-constants';
import {
  activePulsationAmp, earlierClock, effectivePeriodDays, phasePerBlock, PHASE_BLOCK_DAYS, pulsationMag,
  pulsationPhase, setPulsationClock, splitClockPhase, type PhaseArithmetic,
} from './pulsation-phase-pure';

describe('activePulsationAmp', () => {
  const variableCatalog = (periodDays = 100, amplitudeMag = 1.5) => ({
    periodDays: Float32Array.of(periodDays), amplitudeMag: Float32Array.of(amplitudeMag),
  });

  it('is the catalogue amplitude for an unsuppressed variable', () => {
    expect(activePulsationAmp(variableCatalog(), 0)).toBe(1.5);
  });

  it('is zero once the suppress mask flags the slot', () => {
    const mask = new Float32Array([1]);
    expect(activePulsationAmp(variableCatalog(), 0, mask)).toBe(0);
  });

  it('is zero without a period (irregular — no model to swing)', () => {
    expect(activePulsationAmp(variableCatalog(0), 0)).toBe(0);
  });

  it('is zero without an amplitude', () => {
    expect(activePulsationAmp(variableCatalog(100, 0), 0)).toBe(0);
  });

  it('treats a missing mask as unsuppressed', () => {
    const cat = variableCatalog();
    expect(activePulsationAmp(cat, 0, null)).toBe(1.5);
    expect(activePulsationAmp(cat, 0, undefined)).toBe(1.5);
  });
});

describe('pulsationPhase', () => {
  const clock = (modelDays: number, daysPerRealSec = 1 / 86400) =>
    setPulsationClock(new Vector4(), modelDays, daysPerRealSec);

  it('runs at the star\'s own period, forwards and backwards from J2000', () => {
    expect(pulsationPhase(clock(25), 10)).toBeCloseTo(0.5, 12);
    expect(pulsationPhase(clock(-2.5), 10)).toBeCloseTo(0.75, 12);
  });

  it('floors a period that would strobe', () => {
    expect(effectivePeriodDays(clock(0), 0.5)).toBe(0.5);
    expect(effectivePeriodDays(clock(0, 10), 0.5)).toBe(40);
    const advance = pulsationPhase(clock(20, 10), 0.3) - pulsationPhase(clock(0, 10), 0.3);
    expect(advance - Math.floor(advance)).toBeCloseTo(0.5, 9);
  });

  it('keeps floored stars of different periods out of step', () => {
    const phases = [0.05496, 0.05951, 0.06104, 0.567].map((p) => pulsationPhase(clock(20, 10), p));
    expect(new Set(phases.map((p) => p.toFixed(2))).size).toBe(4);
  });

  it('steps the clock back at the same warp', () => {
    expect(earlierClock(clock(100, 10), 70, new Vector4()).toArray()).toEqual(clock(30, 10).toArray());
  });

  it('is brightest at phase 0 by half the amplitude', () => {
    expect(pulsationMag({ amp: 1.2, cos: 1 })).toBeCloseTo(-0.6, 12);
    expect(pulsationMag({ amp: 1.2, cos: -1 })).toBeCloseTo(0.6, 12);
  });
});

describe('splitClockPhase in the shader\'s float32', () => {
  const f = Math.fround;
  const FLOAT32: PhaseArithmetic<number> = {
    fract: (a) => f(a - Math.floor(a)), add: (a, b) => f(a + b), mul: (a, b) => f(a * b), div: (a, b) => f(a / b),
  };

  /** Worst error over three cycles, in cycles, against exact rationals. */
  function worstError(periodDays: number, fromDays: number): number {
    const SCALE = 2 ** 40;
    const p = f(periodDays);
    const perBlock = f(phasePerBlock(p));
    const pScaled = BigInt(p * SCALE);
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      const scaled = BigInt(Math.round((fromDays + (i * p) / 200) * SCALE));
      const exact = Number(((scaled % pScaled) + pScaled) % pScaled) / Number(pScaled);
      const days = Number(scaled) / SCALE;
      const blocks = Math.floor(days / PHASE_BLOCK_DAYS);
      const got = splitClockPhase(FLOAT32, f(blocks), f(days - blocks * PHASE_BLOCK_DAYS), perBlock, p);
      const d = Math.abs(got - exact);
      worst = Math.max(worst, Math.min(d, 1 - d));
    }
    return worst;
  }

  const limits = [CLOCK_MIN_JYEAR, CLOCK_MAX_JYEAR].map((y) => (y - 2000) * DAYS_PER_JULIAN_YEAR);

  it.each([0.0043, 0.00868, 0.05496, 0.567, 5.366, 332])('holds phase at both clock limits for P = %s d', (periodDays) => {
    for (const days of limits) expect(worstError(periodDays, days)).toBeLessThan(0.004);
  });
});
