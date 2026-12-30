import { describe, expect, it } from 'vitest';

import { angularSeparationArcsec, unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import {
  addedErrorArcsec, carriedTo, carryingMotion, comparisonEpoch, heldWhereMeasured, positionAt, separationArcsec,
} from './measured-position-pure';
import { movingAt, stillAt } from './measured-position-fixture';

const apart = (a: { x: number; y: number; z: number }, raDeg: number, decDeg: number) => angularSeparationArcsec(a, unitVectorFromRaDec(raDeg, decDeg));

describe('positionAt', () => {
  it('carries a position on its motion, with the error the carry adds', () => {
    const at = positionAt(movingAt(10, 0, 1991.25, [0, 100], 0.6), 2016);
    if (at.kind !== 'carried') throw new Error('not carried');
    expect(apart(at.direction, 10, 2.475 / 3600)).toBeCloseTo(0, 6);
    expect(at.addedErrorArcsec).toBeCloseTo(0.6 * Math.SQRT2 * 24.75 / 1000, 9);
  });

  it('answers no-motion, never an unmoved place as a carried one', () => {
    const at = positionAt(stillAt(10, 5, 2016), 2000);
    expect(at.kind).toBe('no-motion');
    expect(heldWhereMeasured(at)).toEqual({ direction: unitVectorFromRaDec(10, 5), by: 'held_where_measured' });
  });

  it('answers own-epoch, neither carried nor held, where nothing had to move', () => {
    const at = positionAt(stillAt(10, 5, 2016), 2016);
    expect(at).toEqual({ kind: 'own-epoch', direction: unitVectorFromRaDec(10, 5) });
    expect(heldWhereMeasured(at).by).toBe('own_epoch');
  });

  it('is no-motion where only one coordinate was measured at the epoch asked for', () => {
    expect(positionAt({ ...stillAt(10, 5, 1991.5), epoch: { ra: 1991.5, dec: 1992 } }, 1992).kind).toBe('no-motion');
  });
});

describe('carryingMotion', () => {
  it('is null unless both components are stated', () => {
    expect([carryingMotion(null, 5), carryingMotion(5, null)]).toEqual([null, null]);
    expect(carryingMotion(0, 0)).toMatchObject({ pmRaMasyr: 0, pmDecMasyr: 0 });
  });

  it('leaves the carried error unknown where the source states none', () => {
    const position = { ...stillAt(10, 5, 2000), motion: carryingMotion(1, 1) };
    expect(addedErrorArcsec(position, 2016)).toBeNull();
    expect(addedErrorArcsec(position, 2000)).toBe(0);
  });
});

describe('comparisonEpoch', () => {
  it('leans to the epoch of the position whose motion is worse known', () => {
    expect(comparisonEpoch(movingAt(0, 0, 2016, [0, 0], 1), movingAt(0, 0, 1991.25, [0, 0], 1))).toBeCloseTo(2003.625, 9);
    expect(comparisonEpoch(movingAt(0, 0, 2016, [0, 0], 0.02), movingAt(0, 0, 1991.25, [0, 0], 1))).toBeCloseTo(1991.2599, 4);
  });

  it('holds a position with no motion, or no stated error, at its own epoch', () => {
    const hip = movingAt(0, 0, 1991.25, [0, 0], 1);
    expect(comparisonEpoch(stillAt(0, 0, 2016), hip)).toBe(2016);
    expect(comparisonEpoch(hip, { ...hip, epoch: { ra: 2016, dec: 2016 }, motion: carryingMotion(1, 1)! })).toBe(2016);
  });

  it('minimises the combined error it is named for', () => {
    const [a, b] = [movingAt(0, 0, 2016, [0, 0], 0.5), movingAt(0, 0, 1991.25, [0, 0], 0.8)];
    const combined = (epoch: number) => Math.hypot(addedErrorArcsec(a, epoch)!, addedErrorArcsec(b, epoch)!);
    const best = comparisonEpoch(a, b);
    for (const off of [-0.5, 0.5]) expect(combined(best)).toBeLessThan(combined(best + off));
  });
});

describe('separationArcsec', () => {
  it('meets a motionless source where it was measured', () => {
    expect(separationArcsec(stillAt(10, 2.475 / 3600, 2016), movingAt(10, 0, 1991.25, [0, 100], 1))).toBeCloseTo(0, 6);
  });

  it('refuses to hold a position measured at two epochs at one of them', () => {
    expect(() => separationArcsec({ ...stillAt(0, 0, 1991.5), epoch: { ra: 1991.5, dec: 1992 } }, movingAt(0, 0, 2016))).toThrow(/no one epoch/);
  });

  it('agrees with carrying both by hand', () => {
    const [a, b] = [movingAt(10, 0, 2016, [100, 0], 1), movingAt(10, 0, 1991.25, [0, 50], 1)];
    const epoch = comparisonEpoch(a, b);
    expect(separationArcsec(a, b)).toBe(angularSeparationArcsec(carriedTo(a, epoch), carriedTo(b, epoch)));
  });
});
