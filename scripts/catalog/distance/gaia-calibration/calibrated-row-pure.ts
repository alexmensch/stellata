// A Gaia DR3 row with its parallax zero-point corrected and its error inflated, each step's state kept. See README.md.

import type { GaiaAstrometryRow } from '../../sources/gaia-astrometry-source';
import { elBadryInflation, type ErrorInflation } from './error-inflation-pure';
import { lindegrenZeroPoint, type ZeroPoint } from './zero-point-pure';

export type GaiaParallaxCalibration =
  | { readonly kind: 'no-parallax' }
  | {
    readonly kind: 'calibrated';
    readonly publishedParallaxMas: number;
    readonly publishedErrorMas: number | null;
    readonly zeroPoint: ZeroPoint;
    readonly inflation: ErrorInflation;
  };

/** `parallaxMas` and `parallaxErrorMas` are the calibrated values; the published ones are on `parallaxCalibration`. */
export interface CalibratedGaiaRow extends GaiaAstrometryRow {
  readonly parallaxCalibration: GaiaParallaxCalibration;
}

export function calibrateGaiaRow(row: GaiaAstrometryRow): CalibratedGaiaRow {
  if (row.solution.kind === 'two-parameter' || row.parallaxMas === null) {
    const calibrated: CalibratedGaiaRow = { ...row, parallaxCalibration: { kind: 'no-parallax' } };
    return Object.freeze(calibrated);
  }
  const zeroPoint = lindegrenZeroPoint(row.solution, row.gMag, row.eclLatDeg);
  const inflation = elBadryInflation(row.gMag);
  const calibrated: CalibratedGaiaRow = {
    ...row,
    parallaxMas: zeroPoint.kind === 'applied' ? row.parallaxMas - zeroPoint.zeroPointMas : row.parallaxMas,
    parallaxErrorMas: inflation.kind === 'applied' && row.parallaxErrorMas !== null ? row.parallaxErrorMas * inflation.factor : row.parallaxErrorMas,
    parallaxCalibration: {
      kind: 'calibrated', publishedParallaxMas: row.parallaxMas, publishedErrorMas: row.parallaxErrorMas, zeroPoint, inflation,
    },
  };
  return Object.freeze(calibrated);
}
