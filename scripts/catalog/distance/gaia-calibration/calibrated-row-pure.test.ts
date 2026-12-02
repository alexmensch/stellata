import { describe, expect, it } from 'vitest';

import { gaiaAstrometryRow } from '../../sources/gaia-astrometry-fixture';
import { calibrateGaiaRow } from './calibrated-row-pure';
import { elBadryF } from './error-inflation-pure';

describe('calibrateGaiaRow', () => {
  it('subtracts the zero-point from the parallax and scales its error, keeping the published pair', () => {
    const row = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 10, parallaxErrorMas: 0.02, gMag: 13.1 }));
    const zeroPointMas = (-37.99 - 16.14 / 3) / 1000;
    expect(row.parallaxMas).toBeCloseTo(10 - zeroPointMas, 12);
    expect(row.parallaxErrorMas).toBeCloseTo(0.02 * elBadryF(13.1), 12);
    expect(row.parallaxCalibration).toMatchObject({ kind: 'calibrated', publishedParallaxMas: 10, publishedErrorMas: 0.02 });
  });

  it('leaves a value as published where its step is out of range, and says so: G 6.5 is in Lindegren\'s range, not El-Badry\'s', () => {
    const row = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 100, parallaxErrorMas: 0.1, gMag: 6.5 }));
    expect(row.parallaxErrorMas).toBe(0.1);
    expect(row.parallaxMas).not.toBe(100);
    expect(row.parallaxCalibration).toMatchObject({
      zeroPoint: { kind: 'applied' }, inflation: { kind: 'not-applied', reason: 'g-magnitude-out-of-range' },
    });
  });

  it('carries a position-only row through with no parallax to calibrate', () => {
    const row = calibrateGaiaRow(gaiaAstrometryRow({ gMag: 12 }));
    expect(row.parallaxMas).toBeNull();
    expect(row.parallaxCalibration).toEqual({ kind: 'no-parallax' });
  });
});
