import { describe, expect, it } from 'vitest';
import {
  VISIBLE_STEP_FLOOR,
  VISIBLE_STEP_FLOOR_MAG,
  VISIBLE_STEP_WIDTH_PX,
  visibleStep,
  visibleSteps,
} from './visible-step-pure';

describe('visibleStep', () => {
  it('a wide patch takes the floor, and the two rules meet at 40 px', () => {
    expect(VISIBLE_STEP_FLOOR).toBe(0.01);
    expect(VISIBLE_STEP_WIDTH_PX / VISIBLE_STEP_FLOOR).toBe(40);
    expect(visibleStep(40)).toBe(0.01);
    expect(visibleStep(2000)).toBe(0.01);
  });

  it('a star dot needs a larger change the smaller it is drawn', () => {
    expect(visibleStep(20)).toBe(0.02);
    expect(visibleStep(10)).toBe(0.04);
    expect(visibleStep(5)).toBe(0.08);
  });

  it('the floor in magnitudes is the same 1 %', () => {
    expect(VISIBLE_STEP_FLOOR_MAG).toBeCloseTo(0.010857, 6);
  });
});

describe('visibleSteps', () => {
  it('counts a change in just-visible steps at its drawn width', () => {
    expect(visibleSteps(0.01, 100)).toBe(1);
    expect(visibleSteps(0.04, 10)).toBe(1);
    expect(visibleSteps(0.04, 100)).toBe(4);
  });

  it('something drawn at no width changes by nothing visible', () => {
    expect(visibleSteps(0.5, 0)).toBe(0);
  });
});

// Barten 1999 (/data/papers/index.md#barten1999), at its display-viewer constants.
function contrastSensitivity(cyclesPerDeg: number, cdPerM2: number, sizeDeg: number): number {
  const pupilMm = 5 - 3 * Math.tanh(0.4 * Math.log10((cdPerM2 * sizeDeg ** 2) / 40 ** 2));
  const blurDeg = Math.hypot(0.5 / 60, (0.08 / 60) * pupilMm);
  const trolands = ((Math.PI * pupilMm ** 2) / 4) * cdPerM2
    * (1 - (pupilMm / 9.7) ** 2 + (pupilMm / 12.4) ** 4);
  const optics = Math.exp(-2 * (Math.PI * blurDeg * cyclesPerDeg) ** 2);
  const perArea = 1 / sizeDeg ** 2 + 1 / 12 ** 2 + (cyclesPerDeg / 15) ** 2;
  const photonNoise = 1 / (0.03 * 1.2274e6 * trolands);
  const neuralNoise = 3e-8 / (1 - Math.exp(-((cyclesPerDeg / 7) ** 2)));
  return optics / 3 / Math.sqrt((2 / 0.1) * perArea * (photonNoise + neuralNoise));
}

function bestSensitivity(fromCyclesPerDeg: number, cdPerM2: number, sizeDeg: number): number {
  let best = 0;
  for (let u = fromCyclesPerDeg; u < 40; u += 0.02) best = Math.max(best, contrastSensitivity(u, cdPerM2, sizeDeg));
  return best;
}

describe('the rule against the contrast-sensitivity model', () => {
  const CSS_PX_DEG = 0.0213;

  it('the model reproduces its published minimum detectable contrast', () => {
    expect(2 / 1.27 / bestSensitivity(0.02, 100, 60)).toBeCloseTo(0.0021814, 6);
  });

  it.each([5, 10, 14, 20, 40])('is within a fifth of the model at %s px', (widthPx) => {
    const diameterDeg = widthPx * CSS_PX_DEG;
    const squareDeg = (diameterDeg * Math.sqrt(Math.PI)) / 2;
    for (const cdPerM2 of [50, 100, 200, 500]) {
      const threshold = 2 / bestSensitivity(Math.max(0.5, 0.5 / diameterDeg), cdPerM2, squareDeg);
      expect(Math.abs(threshold / visibleStep(widthPx) - 1)).toBeLessThan(0.2);
    }
  });
});
