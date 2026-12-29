// Where a HIP or a Gaia source sits at the WDS coordinate epoch, and when a position decides between stars.

import type { UnitVector } from '../../../src/astro-core/equatorial-basis';
import { positionOnMotion } from '../../catalog/distance/space-motion';
import { heldWhereMeasured, positionAt, type MeasuredPosition, type Placed } from '../../catalog/measured-position/measured-position-pure';
import { gaiaPosition, hip2Position } from '../../catalog/measured-position/source-positions-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { WDS_PRECISE_COORD_EPOCH } from '../sky-geometry-pure';

/** A star within this of a predicted position is the one predicted: below the
 *  typical inter-source separation outside the densest clusters. */
export const POSITION_TOLERANCE_ARCSEC = 2.0;

type SourceIndices = Pick<IdentifierIndices, 'srcToAstrometry' | 'motionlessSources'>;

/** The source's Gaia position on Gaia's own motion, else on the motion its star ships with. */
export function sourcePosition(source: string, indices: SourceIndices): MeasuredPosition | null {
  const row = indices.srcToAstrometry.get(source);
  if (row === undefined) return null;
  const measured = gaiaPosition(row);
  const star = indices.motionlessSources.get(source);
  return measured.motion !== null || star === undefined ? measured : positionOnMotion(measured, star);
}

const atWdsEpoch = (position: MeasuredPosition): Placed => heldWhereMeasured(positionAt(position, WDS_PRECISE_COORD_EPOCH));

export function placedSourceAt(source: string, indices: SourceIndices): Placed | null {
  const position = sourcePosition(source, indices);
  return position === null ? null : atWdsEpoch(position);
}

export function sourceDirection(source: string, indices: SourceIndices): UnitVector | null {
  return placedSourceAt(source, indices)?.direction ?? null;
}

/** The HIP's Hipparcos-2 position, else its cross-matched Gaia source's. */
export function hipDirection(
  hip: number, indices: Pick<IdentifierIndices, 'hipToHip2' | 'hipToGaia'> & SourceIndices,
): UnitVector | null {
  const h = indices.hipToHip2.get(hip);
  if (h !== undefined) return atWdsEpoch(hip2Position(h)).direction;
  const gaia = indices.hipToGaia.get(hip);
  return gaia === undefined ? null : sourceDirection(gaia, indices);
}
