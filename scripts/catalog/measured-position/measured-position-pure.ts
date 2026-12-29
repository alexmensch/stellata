// A catalogue position held with the epoch it was measured at and the motion that carries it. See README.md.

import {
  angularSeparationArcsec, directionAtEpoch, unitVectorFromRaDec, type PositionEpoch, type ProperMotion, type SkyPosition, type UnitVector,
} from '../../../src/astro-core/equatorial-basis';

/** A proper motion with its standard errors, null where the source states none. */
export interface CarryingMotion extends ProperMotion {
  readonly pmRaErrorMasyr: number | null;
  readonly pmDecErrorMasyr: number | null;
}

export interface MeasuredPosition extends SkyPosition {
  readonly epoch: PositionEpoch;
  /** Null where nothing states one: `positionAt` then answers `no-motion`. */
  readonly motion: CarryingMotion | null;
}

/** A position something can carry to any epoch. */
export interface MovingPosition extends MeasuredPosition {
  readonly motion: CarryingMotion;
}

export const isMoving = (position: MeasuredPosition): position is MovingPosition => position.motion !== null;

export const carriedTo = (position: MovingPosition, epoch: number): UnitVector =>
  directionAtEpoch(position, position.motion, position.epoch, epoch);

/** A position asked for at an epoch. `no-motion` hands back where the star was measured, under a name that says so. */
export type PositionAt =
  | { readonly kind: 'carried'; readonly direction: UnitVector; readonly addedErrorArcsec: number | null }
  | { readonly kind: 'own-epoch'; readonly direction: UnitVector }
  | { readonly kind: 'no-motion'; readonly measuredDirection: UnitVector };

export const sameEpoch = (year: number): PositionEpoch => ({ ra: year, dec: year });

/** Null unless both components are stated. */
export function carryingMotion(
  pmRaMasyr: number | null, pmDecMasyr: number | null, pmRaErrorMasyr: number | null = null, pmDecErrorMasyr: number | null = null,
): CarryingMotion | null {
  return pmRaMasyr === null || pmDecMasyr === null ? null : { pmRaMasyr, pmDecMasyr, pmRaErrorMasyr, pmDecErrorMasyr };
}

/** The motion's standard error over the years carried; null where the source states no error for a coordinate that moves. */
export function addedErrorArcsec({ epoch, motion }: MeasuredPosition, toEpoch: number): number | null {
  const ofAxis = (error: number | null | undefined, years: number): number | null =>
    (years === 0 ? 0 : error === null || error === undefined ? null : (error * years) / 1000);
  const ra = ofAxis(motion?.pmRaErrorMasyr, toEpoch - epoch.ra);
  const dec = ofAxis(motion?.pmDecErrorMasyr, toEpoch - epoch.dec);
  return ra === null || dec === null ? null : Math.hypot(ra, dec);
}

export function positionAt(position: MeasuredPosition, epoch: number): PositionAt {
  if (isMoving(position)) return { kind: 'carried', direction: carriedTo(position, epoch), addedErrorArcsec: addedErrorArcsec(position, epoch) };
  const measuredDirection = unitVectorFromRaDec(position.raDeg, position.decDeg);
  return position.epoch.ra === epoch && position.epoch.dec === epoch
    ? { kind: 'own-epoch', direction: measuredDirection }
    : { kind: 'no-motion', measuredDirection };
}

/** Where a star is taken to be at an epoch, and the rule that put it there: README.md#a-star-with-no-motion. */
export interface Placed {
  readonly direction: UnitVector;
  readonly by: 'motion' | 'own_epoch' | 'held_where_measured';
}

/** The rule for a position nothing can carry: README.md#a-star-with-no-motion. */
export function heldWhereMeasured(at: PositionAt): Placed {
  switch (at.kind) {
    case 'carried': return { direction: at.direction, by: 'motion' };
    case 'own-epoch': return { direction: at.direction, by: 'own_epoch' };
    case 'no-motion': return { direction: at.measuredDirection, by: 'held_where_measured' };
  }
}

/** A position's one epoch; a row measured per coordinate has none to be held at. */
function soleEpoch({ epoch }: MeasuredPosition): number {
  if (epoch.ra !== epoch.dec) throw new Error(`measured at ${epoch.ra} in RA and ${epoch.dec} in Dec: no one epoch to compare at`);
  return epoch.ra;
}

/** Growth of the carried error, arcsec per year; infinite where no motion, or no stated error, bounds it. */
function errorRate({ motion }: MeasuredPosition): number {
  return motion === null || motion.pmRaErrorMasyr === null || motion.pmDecErrorMasyr === null
    ? Infinity : Math.hypot(motion.pmRaErrorMasyr, motion.pmDecErrorMasyr) / 1000;
}

/** Where the two positions' combined carried error is smallest: README.md#the-epoch-two-positions-meet-at. */
export function comparisonEpoch(a: MeasuredPosition, b: MovingPosition): number {
  const [ea, eb, ra, rb] = [soleEpoch(a), soleEpoch(b), errorRate(a), errorRate(b)];
  if (ra === Infinity || ra === rb && ra === 0) return ea;
  if (rb === Infinity) return eb;
  return (ra * ra * ea + rb * rb * eb) / (ra * ra + rb * rb);
}

/** How far apart two measured stars stand, met where that is best known. */
export function separationArcsec(a: MeasuredPosition, b: MovingPosition): number {
  const epoch = comparisonEpoch(a, b);
  const at = positionAt(a, epoch);
  if (at.kind === 'no-motion') throw new Error(`a position with no motion compared away from its own epoch, at ${epoch}`);
  return angularSeparationArcsec(at.direction, carriedTo(b, epoch));
}
