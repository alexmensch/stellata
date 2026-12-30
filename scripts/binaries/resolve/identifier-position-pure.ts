// Where a HIP or a Gaia source sits at the WDS coordinate epoch, and when a position decides between stars.

import { positionOnMotion } from '../../catalog/distance/space-motion';
import { heldWhereMeasured, positionAt, type MeasuredPosition, type Placed } from '../../catalog/measured-position/measured-position-pure';
import { gaiaPosition, hip2Position } from '../../catalog/measured-position/source-positions-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ResolvedComponent } from './components-pure';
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

/** The star a component holds: its Gaia source's position, else its HIP's Hipparcos-2 one. */
export function heldStarPosition(c: Pick<ResolvedComponent, 'gaia' | 'hip'>, indices: SourceIndices & Pick<IdentifierIndices, 'hipToHip2'>): MeasuredPosition | null {
  const bySource = c.gaia === null ? null : sourcePosition(c.gaia.value, indices);
  if (bySource !== null || c.hip === null) return bySource;
  const row = indices.hipToHip2.get(c.hip.value);
  return row === undefined ? null : hip2Position(row);
}

/** The HIP's Hipparcos-2 position, else its cross-matched Gaia source's. */
export function placedHipAt(
  hip: number, indices: Pick<IdentifierIndices, 'hipToHip2' | 'hipToGaia'> & SourceIndices,
): Placed | null {
  const h = indices.hipToHip2.get(hip);
  if (h !== undefined) return atWdsEpoch(hip2Position(h));
  const gaia = indices.hipToGaia.get(hip);
  return gaia === undefined ? null : placedSourceAt(gaia, indices);
}
