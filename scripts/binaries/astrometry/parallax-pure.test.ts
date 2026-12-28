import { describe, expect, it } from 'vitest';

import { measured } from './astrometry-fixture';
import { measuredParallax } from './parallax-pure';
import { UNRESOLVED_ASTROMETRY } from './routes-pure';

describe('measuredParallax', () => {
  it('reads a measured side\'s parallax with its error, a missing error as null', () => {
    expect(measuredParallax(measured({ parallaxMas: 20, parallaxErrorMas: 0.4 }))).toEqual({ parallaxMas: 20, parallaxErrorMas: 0.4 });
    expect(measuredParallax(measured({ parallaxMas: 12, parallaxErrorMas: null }))).toEqual({ parallaxMas: 12, parallaxErrorMas: null });
  });

  it('reads nothing from an unresolved side or a parallax that is no distance', () => {
    for (const a of [UNRESOLVED_ASTROMETRY, measured({ parallaxMas: 0 }), measured({ parallaxMas: -1 }), measured({ parallaxMas: null })]) {
      expect(measuredParallax(a)).toBeNull();
    }
  });
});
