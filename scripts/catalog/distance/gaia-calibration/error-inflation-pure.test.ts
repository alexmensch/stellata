import { describe, expect, it } from 'vitest';

import { EL_BADRY_FIT_MIN_SEPARATION_ARCSEC, elBadryF, elBadryFitSample, elBadryInflation } from './error-inflation-pure';

describe('elBadryF', () => {
  it('is eq. 16 with A 0.21, G0 12.65, b 0.90, p0 1.141, p1 0.0040, p2 −0.00062', () => {
    expect(elBadryF(12.65)).toBeCloseTo(0.21 + 1.141 + 0.004 * 12.65 - 0.00062 * 12.65 ** 2, 12);
    expect(elBadryF(18)).toBeCloseTo(0.21 * Math.exp(-((18 - 12.65) ** 2) / 0.81) + 1.141 + 0.004 * 18 - 0.00062 * 324, 12);
  });

  it('peaks near 1.3 at 11 < G < 13, as Sect. 6 summarises the fit', () => {
    expect(elBadryF(12.65)).toBeCloseTo(1.302386, 6);
  });

  it('dips below 1 past G ≈ 18.6', () => {
    expect(elBadryF(18.5)).toBeGreaterThan(1);
    expect(elBadryF(18.7)).toBeLessThan(1);
  });
});

describe('elBadryInflation', () => {
  it('applies f(G) inside 7 < G < 21', () => {
    expect(elBadryInflation(12.65)).toEqual({ kind: 'applied', factor: elBadryF(12.65) });
  });

  it('never shrinks an error where eq. 16 dips below 1', () => {
    expect(elBadryInflation(20)).toEqual({ kind: 'applied', factor: 1 });
  });

  it('is a state outside the fit\'s range, both bounds open', () => {
    expect(elBadryInflation(null)).toEqual({ kind: 'not-applied', reason: 'no-g-magnitude' });
    for (const g of [7, 6.5, 21, 21.5]) {
      expect(elBadryInflation(g)).toEqual({ kind: 'not-applied', reason: 'g-magnitude-out-of-range' });
    }
  });
});

describe('elBadryFitSample', () => {
  it('holds for RUWE < 1.4 and no companion within 5″', () => {
    expect(EL_BADRY_FIT_MIN_SEPARATION_ARCSEC).toBe(5);
    expect(elBadryFitSample(1.0, null)).toBe(true);
    expect(elBadryFitSample(1.0, 5.1)).toBe(true);
    expect(elBadryFitSample(1.0, 5)).toBe(false);
    expect(elBadryFitSample(1.4, 30)).toBe(false);
    expect(elBadryFitSample(null, 30)).toBe(false);
  });
});
