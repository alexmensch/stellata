// CURATED_RECORDS, the curated-records source. See README.md#curated-records.

import {
  SOL_ABSOLUTE_V_MAGNITUDE,
  SOL_APPARENT_V_MAGNITUDE,
} from '../../../src/catalog-format/record/catalog-pure';
import { CATALOG_SCENE_EPOCH } from '../../../src/catalog-format/record/catalog-pure';
import { sameEpoch } from '../measured-position/measured-position-pure';
import { type DirectionSolution } from '../distance/direction-cascade';
import type { OriginPlacement } from '../distance/parallax/parallax-cascade';
import { isSolRecord, type ManifestRecord } from '../membership/membership-manifest-tsv';
import { curatedSpectralValue, type SpectralValue } from '../spectral/spectral-resolve';

export interface CuratedRecord {
  readonly placement: OriginPlacement;
  readonly vMagnitude: number;
  readonly direction: DirectionSolution;
  readonly spectral: SpectralValue;
}

/** The curated record a manifest row is, or null for a row the cascades
 *  resolve from source tables alone. */
export type CuratedRecords = (row: ManifestRecord) => CuratedRecord | null;

const SOL: CuratedRecord = {
  placement: { absoluteVMagnitude: SOL_ABSOLUTE_V_MAGNITUDE },
  vMagnitude: SOL_APPARENT_V_MAGNITUDE,
  // Arbitrary and unobservable: at distance zero the walk multiplies it to the
  // origin whatever it points at.
  direction: {
    position: { raDeg: 0, decDeg: 0, epoch: sameEpoch(CATALOG_SCENE_EPOCH), motion: null },
    velVia: 'zero',
  },
  spectral: curatedSpectralValue('G2V', (m) => { throw new Error(`Sol: ${m}`); }),
};

export const CURATED_RECORDS: CuratedRecords = (row) => (isSolRecord(row) ? SOL : null);
