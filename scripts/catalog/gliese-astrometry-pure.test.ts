import { describe, expect, it } from 'vitest';

import { angularSeparationArcsec, unitVectorFromRaDec } from '../../src/astro-core/equatorial-basis';
import { v70aJ2000At, v70aPositionAt } from './gliese-astrometry-pure';
import { GL_863_1_A } from './gliese-fixture';

describe('v70aJ2000At', () => {
  it('lands Gl 863.1 A within V/70A\'s printing of its Gaia DR3 position at J2016', () => {
    const at = v70aJ2000At(GL_863_1_A.astrometryB1950, 2016.0);
    const sep = angularSeparationArcsec(unitVectorFromRaDec(at.raDeg, at.decDeg), unitVectorFromRaDec(GL_863_1_A.gaiaJ2016.raDeg, GL_863_1_A.gaiaJ2016.decDeg));
    expect(sep).toBeLessThan(6);
  });

  it('is v70aPositionAt\'s position, with the total motion kept through the frame rotation', () => {
    const at = v70aJ2000At(GL_863_1_A.astrometryB1950, 2000.0);
    const pos = v70aPositionAt(GL_863_1_A.astrometryB1950, 2000.0);
    expect([at.raDeg, at.decDeg]).toEqual([pos.raDeg, pos.decDeg]);
    expect(Math.hypot(at.pmRaMasyr, at.pmDecMasyr)).toBeCloseTo(1318, 6);
  });

  it('turns the motion\'s position angle by the equinox change near the pole and leaves no motion as none', () => {
    const at = v70aJ2000At(GL_863_1_A.astrometryB1950, 2000.0);
    const paDeg = Math.atan2(at.pmRaMasyr, at.pmDecMasyr) * 180 / Math.PI;
    expect(Math.abs(paDeg - 86.1)).toBeGreaterThan(0.1);
    expect(Math.abs(paDeg - 86.1)).toBeLessThan(1);
    const still = v70aJ2000At({ ...GL_863_1_A.astrometryB1950, pmArcsecYr: 0 }, 2000.0);
    expect([still.pmRaMasyr, still.pmDecMasyr]).toEqual([0, 0]);
  });
});
