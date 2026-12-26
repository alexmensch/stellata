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

export type PublishedGaiaRow = GaiaAstrometryRow & { readonly parallaxCalibration?: never };

export function calibrateGaiaRow(row: PublishedGaiaRow): CalibratedGaiaRow {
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

export function calibrateGaiaRows(rows: Iterable<readonly [string, PublishedGaiaRow]>): Map<string, CalibratedGaiaRow> {
  const calibrated = new Map<string, CalibratedGaiaRow>();
  for (const [sourceId, row] of rows) calibrated.set(sourceId, calibrateGaiaRow(row));
  return calibrated;
}

export interface FootedParallax {
  readonly parallaxMas: number;
  readonly parallaxErrorMas: number | null;
}

/** Two rows' parallaxes with each calibration step kept only where both rows took it; null when either has no parallax. */
export function onCommonFooting(a: CalibratedGaiaRow, b: CalibratedGaiaRow): readonly [FootedParallax, FootedParallax] | null {
  const ca = a.parallaxCalibration;
  const cb = b.parallaxCalibration;
  if (ca.kind === 'no-parallax' || cb.kind === 'no-parallax') return null;
  const zeroPointShared = ca.zeroPoint.kind === 'applied' && cb.zeroPoint.kind === 'applied';
  const inflationShared = ca.inflation.kind === 'applied' && cb.inflation.kind === 'applied';
  const footed = (row: CalibratedGaiaRow, c: Extract<GaiaParallaxCalibration, { kind: 'calibrated' }>): FootedParallax => ({
    parallaxMas: zeroPointShared ? row.parallaxMas! : c.publishedParallaxMas,
    parallaxErrorMas: inflationShared ? row.parallaxErrorMas : c.publishedErrorMas,
  });
  return [footed(a, ca), footed(b, cb)];
}

/** README.md#comparing-two-rows: two parallaxes made comparable, each beside its Gaia row or null for another catalogue's; only two Gaia rows are put on a common footing. */
export function comparedParallaxes(
  a: FootedParallax, aGaia: CalibratedGaiaRow | null, b: FootedParallax, bGaia: CalibratedGaiaRow | null,
): readonly [FootedParallax, FootedParallax] {
  return (aGaia !== null && bGaia !== null ? onCommonFooting(aGaia, bGaia) : null) ?? [a, b];
}
