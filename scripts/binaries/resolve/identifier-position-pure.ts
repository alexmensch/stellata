// Where a HIP or a Gaia source sits at the WDS coordinate epoch, and when a position decides between stars.

import { directionAtEpoch, type UnitVector } from '../../../src/astro-core/equatorial-basis';
import { HIP2_REF_EPOCH } from '../../catalog/distance/direction-cascade';
import type { IdentifierIndices } from '../load/indices-pure';
import { WDS_PRECISE_COORD_EPOCH } from '../sky-geometry-pure';

/** A star within this of a predicted position is the one predicted: below the
 *  typical inter-source separation outside the densest clusters. */
export const POSITION_TOLERANCE_ARCSEC = 2.0;
/** The nearest candidate decides only at this fraction of the runner-up's distance or less. */
export const POSITION_RUNNERUP_FACTOR = 0.5;

export function sourceDirection(source: string, indices: Pick<IdentifierIndices, 'srcToAstrometry'>): UnitVector | null {
  const a = indices.srcToAstrometry.get(source);
  return a === undefined ? null : directionAtEpoch(
    { raDeg: a.raDeg, decDeg: a.decDeg }, { pmRaMasyr: a.pmraMasyr, pmDecMasyr: a.pmdecMasyr },
    a.refEpoch, WDS_PRECISE_COORD_EPOCH,
  );
}

/** The HIP's Hipparcos-2 position, else its cross-matched Gaia source's. */
export function hipDirection(
  hip: number, indices: Pick<IdentifierIndices, 'hipToHip2' | 'hipToGaia' | 'srcToAstrometry'>,
): UnitVector | null {
  const h = indices.hipToHip2.get(hip);
  if (h !== undefined) {
    return directionAtEpoch(
      { raDeg: h.raDeg, decDeg: h.decDeg }, { pmRaMasyr: h.pmRaMasyr, pmDecMasyr: h.pmDeMasyr },
      HIP2_REF_EPOCH, WDS_PRECISE_COORD_EPOCH,
    );
  }
  const gaia = indices.hipToGaia.get(hip);
  return gaia === undefined ? null : sourceDirection(gaia, indices);
}
