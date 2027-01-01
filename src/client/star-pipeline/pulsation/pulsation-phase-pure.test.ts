import { describe, expect, it } from 'vitest';
import { activePulsationAmp, effectivePeriodDays, pulsationMag, pulsationPhase } from './pulsation-phase-pure';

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
  const clock = (modelDays: number, daysPerRealSec = 1 / 86400) => ({
    uModelDays: { value: modelDays },
    uModelDaysPerRealSec: { value: daysPerRealSec },
    uMinPeriodSec: { value: 4 },
  });

  it('runs at the star\'s own period, forwards and backwards from J2000', () => {
    expect(pulsationPhase(clock(25), 10)).toBeCloseTo(0.5, 12);
    expect(pulsationPhase(clock(-2.5), 10)).toBeCloseTo(0.75, 12);
  });

  it('floors a period that would strobe', () => {
    expect(effectivePeriodDays(clock(0), 0.5)).toBe(0.5);
    expect(effectivePeriodDays(clock(0, 10), 0.5)).toBe(40);
    expect(pulsationPhase(clock(20, 10), 0.5)).toBeCloseTo(0.5, 12);
  });

  it('is brightest at phase 0 by half the amplitude', () => {
    expect(pulsationMag({ amp: 1.2, cos: 1 })).toBeCloseTo(-0.6, 12);
    expect(pulsationMag({ amp: 1.2, cos: -1 })).toBeCloseTo(0.6, 12);
  });
});
