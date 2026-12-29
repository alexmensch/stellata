// Test-only: one measured component, a clean Gaia 5p row unless the test overrides it.

import { carryingMotion, sameEpoch } from '../../catalog/measured-position/measured-position-pure';
import { GAIA_ASTROMETRY } from '../../catalog/sources/gaia-astrometry-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import type { MeasuredAstrometry } from './routes-pure';

/** The position's own parts, stated loose so a suite names only the one its assertion turns on. */
export interface LoosePosition {
  readonly raDeg?: number;
  readonly decDeg?: number;
  readonly year?: number;
  readonly pmraMasyr?: number | null;
  readonly pmdecMasyr?: number | null;
}

export function measured(
  { raDeg = 100.0, decDeg = 0.0, year = 2016.0, pmraMasyr = 1.0, pmdecMasyr = -1.0, ...over }: Partial<MeasuredAstrometry> & LoosePosition = {},
): MeasuredAstrometry {
  return {
    astrometryVia: 'gaia_5p', position: { raDeg, decDeg, epoch: sameEpoch(year), motion: carryingMotion(pmraMasyr, pmdecMasyr) },
    parallaxMas: 10.0, parallaxErrorMas: 0.05,
    parallaxVia: 'gaia_dr3_inversion', parallaxFrom: sourceRowRef(GAIA_ASTROMETRY, '1'), parallaxRefusals: [], identifiedBy: 'own_identifiers',
    from: [sourceRowRef(GAIA_ASTROMETRY, '1')], ...over,
  };
}
