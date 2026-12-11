import { describe, expect, it } from 'vitest';

import type { GaiaFittedSolution } from '../../sources/gaia-astrometry-source';
import { lindegrenZeroPoint, type ZeroPoint } from './zero-point-pure';

const fivePar = (nu: number): GaiaFittedSolution => ({ kind: 'five-parameter', nuEffUsedInAstrometry: nu });
const sixPar = (pseudocolour: number): GaiaFittedSolution => ({ kind: 'six-parameter', pseudocolour });

function appliedMas(z: ZeroPoint): number {
  if (z.kind !== 'applied') throw new Error(`not applied: ${z.reason}`);
  return z.zeroPointMas;
}

/** The authors' code rounds to 1e-6 mas. */
const REFERENCE_ROUNDING_MAS = 5e-7;

describe('lindegrenZeroPoint', () => {
  it('reads Table 9 at a knot: G 13.1, νeff 1.48, β 0 is q00 − q02/3', () => {
    expect(appliedMas(lindegrenZeroPoint(fivePar(1.48), 13.1, 0)) * 1000).toBeCloseTo(-37.99 - 16.14 / 3, 9);
  });

  it('reads Table 10 at a knot: G 6.0, pseudocolour 1.48, β 90° is q00 + q01 + (2/3) q02', () => {
    expect(appliedMas(lindegrenZeroPoint(sixPar(1.48), 6.0 + 1e-12, 90)) * 1000).toBeCloseTo(-27.85 - 7.78 + (2 / 3) * 27.47, 6);
  });

  it('matches the authors\' published implementation across both tables, every colour regime and latitude', () => {
    const cases: readonly [GaiaFittedSolution, number, number, number][] = [
      [fivePar(1.48), 13.1, 0.0, -0.04337],
      [fivePar(1.15), 8.5, 45.0, -0.047603],
      [fivePar(1.60), 11.5, -30.0, -0.040939],
      [fivePar(1.30), 12.65, 70.0, -0.008136],
      [fivePar(1.80), 16.0, -80.0, -0.02221],
      [fivePar(1.55), 18.2, 10.0, -0.022959],
      [fivePar(1.85), 20.5, -5.0, -0.012702],
      [sixPar(1.30), 9.0, 20.0, -0.037172],
      [sixPar(1.50), 12.0, -60.0, -0.01233],
      [sixPar(1.70), 17.0, 85.0, 0.000575],
      [sixPar(1.26), 20.7, -45.0, 0.061556],
    ];
    for (const [solution, g, beta, reference] of cases) {
      expect(Math.abs(appliedMas(lindegrenZeroPoint(solution, g, beta)) - reference)).toBeLessThanOrEqual(REFERENCE_ROUNDING_MAS);
    }
  });

  it('is a state, never a zero, outside the published ranges: G 6–21, νeff 1.1–1.9, pseudocolour 1.24–1.72, all open', () => {
    expect(lindegrenZeroPoint(fivePar(1.5), null, 0)).toEqual({ kind: 'not-applied', reason: 'no-g-magnitude' });
    for (const g of [6, 5.9, 21, 21.1]) {
      expect(lindegrenZeroPoint(fivePar(1.5), g, 0)).toEqual({ kind: 'not-applied', reason: 'g-magnitude-out-of-range' });
    }
    for (const nu of [1.1, 1.05, 1.9, 1.95]) {
      expect(lindegrenZeroPoint(fivePar(nu), 12, 0)).toEqual({ kind: 'not-applied', reason: 'colour-out-of-range' });
    }
    for (const pc of [1.24, 1.2, 1.72, 1.8]) {
      expect(lindegrenZeroPoint(sixPar(pc), 12, 0)).toEqual({ kind: 'not-applied', reason: 'colour-out-of-range' });
    }
    expect(lindegrenZeroPoint(fivePar(1.15), 6.01, 0).kind).toBe('applied');
    expect(lindegrenZeroPoint(sixPar(1.25), 20.99, 0).kind).toBe('applied');
  });
});
