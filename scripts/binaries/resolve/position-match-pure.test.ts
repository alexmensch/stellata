import { describe, expect, it } from 'vitest';

import { unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import { buildStarGrid, nearestStar } from './position-match-pure';

const star = (raDeg: number, decDeg: number) => ({ raDeg, decDeg, direction: unitVectorFromRaDec(raDeg, decDeg) });

describe('nearestStar', () => {
  const east = (arcsec: number, decDeg: number) => 100 + arcsec / 3600 / Math.cos((decDeg * Math.PI) / 180);
  const near = (raDeg: number, decDeg: number, stars: readonly ReturnType<typeof star>[]) => nearestStar({ raDeg, decDeg }, buildStarGrid(stars), stars);

  it('matches inside the tolerance and misses outside it', () => {
    expect(near(east(1, 20), 20, [star(100, 20)])).toBe(0);
    expect(near(east(5, 20), 20, [star(100, 20)])).toBeNull();
  });

  it('takes the nearer of two, across a cell edge and the RA seam', () => {
    expect(near(100, 0, [star(100.0003, 0), star(99.9999, 0)])).toBe(1);
    expect(near(359.9999, 0, [star(0.0001, 0)])).toBe(0);
  });
});
