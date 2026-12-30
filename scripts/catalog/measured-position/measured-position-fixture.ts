// Test-only builders for measured positions. See README.md.

import { carryingMotion, sameEpoch, type MeasuredPosition, type MovingPosition } from './measured-position-pure';

export const stillAt = (raDeg: number, decDeg: number, year: number): MeasuredPosition =>
  ({ raDeg, decDeg, epoch: sameEpoch(year), motion: null });

/** `errorMasyr` is each coordinate's, 0 so the position stays exact however far it is carried. */
export const movingAt = (
  raDeg: number, decDeg: number, year: number, [pmRaMasyr, pmDecMasyr]: readonly [number, number] = [0, 0], errorMasyr = 0,
): MovingPosition => ({ raDeg, decDeg, epoch: sameEpoch(year), motion: carryingMotion(pmRaMasyr, pmDecMasyr, errorMasyr, errorMasyr)! });
