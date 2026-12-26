import { describe, expect, expectTypeOf, it } from 'vitest';

import { gaiaAstrometryRow } from '../../sources/gaia-astrometry-fixture';
import { calibrateGaiaRow, calibrateGaiaRows, comparedParallaxes, onCommonFooting, type CalibratedGaiaRow } from './calibrated-row-pure';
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

  it('refuses, at compile time, a row already calibrated', () => {
    expectTypeOf<CalibratedGaiaRow>().not.toMatchTypeOf<Parameters<typeof calibrateGaiaRow>[0]>();
  });
});

describe('calibrateGaiaRows', () => {
  it('calibrates every row under its own key', () => {
    const published = gaiaAstrometryRow({ parallaxMas: 10, parallaxErrorMas: 0.02, gMag: 13.1 });
    const rows = calibrateGaiaRows([['1', published], ['2', gaiaAstrometryRow({ gMag: 12 })]]);
    expect([...rows.keys()]).toEqual(['1', '2']);
    expect(rows.get('1')).toEqual(calibrateGaiaRow(published));
    expect(rows.get('2')?.parallaxCalibration).toEqual({ kind: 'no-parallax' });
  });
});

describe('onCommonFooting', () => {
  const faint = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 9.002, parallaxErrorMas: 0.017, gMag: 11.8 }));

  it('keeps both rows calibrated where both took each step', () => {
    const other = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 9.1, parallaxErrorMas: 0.02, gMag: 12.4 }));
    expect(onCommonFooting(faint, other)).toEqual([
      { parallaxMas: faint.parallaxMas, parallaxErrorMas: faint.parallaxErrorMas },
      { parallaxMas: other.parallaxMas, parallaxErrorMas: other.parallaxErrorMas },
    ]);
  });

  it('compares published values when one side is too bright for both steps: γ¹ For A at G 5.86', () => {
    const bright = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 8.9169, parallaxErrorMas: 0.0285, gMag: 5.86 }));
    expect(onCommonFooting(bright, faint)).toEqual([
      { parallaxMas: 8.9169, parallaxErrorMas: 0.0285 },
      { parallaxMas: 9.002, parallaxErrorMas: 0.017 },
    ]);
  });

  it('shares the zero-point but not the inflation when one side sits at G 6–7: 27 G. Eri A at G 6.37', () => {
    const bright = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 25.5427, parallaxErrorMas: 0.1697, gMag: 6.37 }));
    expect(onCommonFooting(bright, faint)).toEqual([
      { parallaxMas: bright.parallaxMas, parallaxErrorMas: 0.1697 },
      { parallaxMas: faint.parallaxMas, parallaxErrorMas: 0.017 },
    ]);
  });

  it('has nothing to compare against a position-only row', () => {
    expect(onCommonFooting(faint, calibrateGaiaRow(gaiaAstrometryRow({ gMag: 12 })))).toBeNull();
  });
});

describe('comparedParallaxes', () => {
  const bright = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 8.9169, parallaxErrorMas: 0.0285, gMag: 5.86 }));
  const faint = calibrateGaiaRow(gaiaAstrometryRow({ parallaxMas: 9.002, parallaxErrorMas: 0.017, gMag: 11.8 }));
  const pair = (row: CalibratedGaiaRow) => ({ parallaxMas: row.parallaxMas!, parallaxErrorMas: row.parallaxErrorMas });

  it('puts two Gaia sides on their common footing', () => {
    expect(comparedParallaxes(pair(bright), bright, pair(faint), faint)).toEqual(onCommonFooting(bright, faint));
  });

  it('leaves a Gaia side calibrated against another catalogue', () => {
    const hip2 = { parallaxMas: 8.8, parallaxErrorMas: 0.6 };
    expect(comparedParallaxes(hip2, null, pair(faint), faint)).toEqual([hip2, pair(faint)]);
  });
});
