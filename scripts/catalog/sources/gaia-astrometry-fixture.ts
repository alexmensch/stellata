// Test-only builder for GaiaAstrometryRow. See README.md.

import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { calibrateGaiaRow, type CalibratedGaiaRow } from '../distance/gaia-calibration/calibrated-row-pure';
import { GAIA_ASTROMETRY, type GaiaAstrometryRow } from './gaia-astrometry-source';

/** A row with every optional column absent, so a suite states only the columns
 *  its assertion turns on. Parallax is one of them, which makes the default a
 *  2p (position-only) row — state `parallaxMas` to get a 5p one at νeff 1.48. Centralising
 *  the roster is the point: a column added to the interface lands here once
 *  instead of in every suite that happens to build a row. */
export function gaiaAstrometryRow(
  overrides: Partial<GaiaAstrometryRow> = {},
): GaiaAstrometryRow {
  const fitted = overrides.parallaxMas !== undefined && overrides.parallaxMas !== null;
  return {
    solution: fitted ? { kind: 'five-parameter', nuEffUsedInAstrometry: 1.48 } : { kind: 'two-parameter' },
    eclLatDeg: 0,
    raDeg: 0,
    decDeg: 0,
    parallaxMas: null,
    parallaxErrorMas: null,
    pmraMasyr: null,
    pmdecMasyr: null,
    pmraErrorMasyr: null,
    pmdecErrorMasyr: null,
    ruwe: null,
    ipdFracMultiPeak: null,
    gMag: null,
    bpMag: null,
    rpMag: null,
    refEpoch: 2016,
    radialVelocityKmS: null,
    radialVelocityErrorKmS: null,
    ref: sourceRowRef(GAIA_ASTROMETRY, '0'),
    ...overrides,
  };
}

/** The same row as a build reads it once calibrated; with no `gMag` stated, no step applies and the values are as given. */
export function calibratedGaiaRow(overrides: Partial<GaiaAstrometryRow> = {}): CalibratedGaiaRow {
  return calibrateGaiaRow(gaiaAstrometryRow(overrides));
}
