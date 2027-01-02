// Test-only builder for Tycho2Row. See README.md.

import type { SkyPosition } from '../../src/astro-core/equatorial-basis';
import { sourceRowRef } from '../util/sources/row-ref-pure';
import { TYCHO2_ICRS_EPOCH, type Tycho2Row } from './tycho2-parse';
import { TYCHO2 } from './tycho2-source';

/** A main-table row with a mean solution and every nullable column absent, so a
 *  suite states only the columns its assertion turns on. The observed cell
 *  defaults to the mean position. */
export function tycho2Row(tyc: string, { raDeg = 0, decDeg = 0, ...overrides }: Partial<Tycho2Row & SkyPosition> = {}): Tycho2Row {
  return {
    mean: { raDeg, decDeg },
    pmRaMasyr: null, pmDecMasyr: null, pmRaErrorMasyr: null, pmDecErrorMasyr: null, btMag: null, vtMag: null, btMagError: null, vtMagError: null, nearestEntryArcsec: null,
    isPhotocentre: false, hip: null,
    observed: { raDeg, decDeg, raEpoch: TYCHO2_ICRS_EPOCH, decEpoch: TYCHO2_ICRS_EPOCH },
    ref: sourceRowRef(TYCHO2, tyc),
    ...overrides,
  };
}
