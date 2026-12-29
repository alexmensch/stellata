// Test-only: one measured component, a clean Gaia 5p row unless the test overrides it.

import { GAIA_ASTROMETRY } from '../../catalog/sources/gaia-astrometry-source';
import { sameEpoch } from '../../catalog/measured-position/measured-position-pure';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import type { MeasuredAstrometry } from './routes-pure';

export function measured(over: Partial<MeasuredAstrometry> = {}): MeasuredAstrometry {
  return {
    astrometryVia: 'gaia_5p', raDeg: 100.0, decDeg: 0.0, parallaxMas: 10.0, parallaxErrorMas: 0.05,
    parallaxVia: 'gaia_dr3_inversion', parallaxFrom: sourceRowRef(GAIA_ASTROMETRY, '1'), parallaxRefusals: [], identifiedBy: 'own_identifiers',
    pmraMasyr: 1.0, pmdecMasyr: -1.0, epoch: sameEpoch(2016.0), from: [sourceRowRef(GAIA_ASTROMETRY, '1')], ...over,
  };
}
