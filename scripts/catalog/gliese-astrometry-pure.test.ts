import { describe, expect, it } from 'vitest';

import { angularSeparationArcsec, unitVectorFromRaDec } from '../../src/astro-core/equatorial-basis';
import { v70aJ2000At, v70aPositionAt } from './gliese-astrometry-pure';
import type { V70aAstrometry } from './gliese-parse-pure';

const GL_863_1_A: V70aAstrometry = { raB1950Deg: 337.708, decB1950Deg: 53.535, pmArcsecYr: 1.318, pmPaDeg: 86.1 };
const GAIA_AA_J2016 = { raDeg: 338.246818243, decDeg: 53.795087217 };

describe('v70aJ2000At', () => {
  it('lands Gl 863.1 A within V/70A\'s printing of its Gaia DR3 position at J2016', () => {
    const at = v70aJ2000At(GL_863_1_A, 2016.0);
    const sep = angularSeparationArcsec(unitVectorFromRaDec(at.raDeg, at.decDeg), unitVectorFromRaDec(GAIA_AA_J2016.raDeg, GAIA_AA_J2016.decDeg));
    expect(sep).toBeLessThan(6);
  });

  it('is v70aPositionAt\'s position, with the total motion kept through the frame rotation', () => {
    const at = v70aJ2000At(GL_863_1_A, 2000.0);
    const pos = v70aPositionAt(GL_863_1_A, 2000.0);
    expect([at.raDeg, at.decDeg]).toEqual([pos.raDeg, pos.decDeg]);
    expect(Math.hypot(at.pmRaMasyr, at.pmDecMasyr)).toBeCloseTo(1318, 6);
  });

  it('turns the motion\'s position angle by the equinox change near the pole and leaves no motion as none', () => {
    const at = v70aJ2000At(GL_863_1_A, 2000.0);
    const paDeg = Math.atan2(at.pmRaMasyr, at.pmDecMasyr) * 180 / Math.PI;
    expect(Math.abs(paDeg - 86.1)).toBeGreaterThan(0.1);
    expect(Math.abs(paDeg - 86.1)).toBeLessThan(1);
    const still = v70aJ2000At({ ...GL_863_1_A, pmArcsecYr: 0 }, 2000.0);
    expect([still.pmRaMasyr, still.pmDecMasyr]).toEqual([0, 0]);
  });
});
