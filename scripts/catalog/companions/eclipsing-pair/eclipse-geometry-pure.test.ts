import { describe, expect, it } from 'vitest';

import { AU_PC, R_SUN_PC } from '../../../../src/astro-core/astronomy-constants';
import { closestOnSkyRSun, eclipseGeometry } from './eclipse-geometry-pure';

const rSun = (n: number): number => (n * R_SUN_PC) / AU_PC;
const tilted = (degrees: number) => ({ a: rSun(20), e: 0, i: (degrees * Math.PI) / 180, omega: 0 });

describe('closestOnSkyRSun', () => {
  it('is a·cos i on a circle, and the whole orbit face on', () => {
    expect(closestOnSkyRSun(tilted(60))).toBeCloseTo(10, 6);
    expect(closestOnSkyRSun(tilted(0))).toBeCloseTo(20, 6);
  });

  it('takes the nearer of an eccentric orbit\'s two conjunctions', () => {
    const periastronInFront = { a: rSun(20), e: 0.5, i: Math.PI / 3, omega: Math.PI / 2 };
    expect(closestOnSkyRSun(periastronInFront)).toBeCloseTo(5, 6);
  });
});

describe('eclipseGeometry', () => {
  it('compares the closest approach with the two radii', () => {
    expect(eclipseGeometry(tilted(60), 6, 5)).toBe('eclipses');
    expect(eclipseGeometry(tilted(60), 6, 3)).toBe('misses');
  });

  it('settles an unmeasured companion only where the star alone reaches', () => {
    expect(eclipseGeometry(tilted(60), 11, null)).toBe('eclipses');
    expect(eclipseGeometry(tilted(60), 6, null)).toBe('misses unless the companion is large');
  });
});
