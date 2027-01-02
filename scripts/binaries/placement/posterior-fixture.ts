// Test-only: a Bailer-Jones index from the posteriors a test names, or one that agrees with every parallax given.

import { BAILER_JONES } from '../../catalog/distance/refinement/bailer-jones-source';
import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import { measuredParallax } from '../astrometry/parallax-pure';
import type { ComponentAstrometry } from '../astrometry/routes-pure';
import { chosenGaiaSource } from './distance-alone-pure';

export const posteriors = (pc: Readonly<Record<string, number>> = {}): BailerJonesIndex => ({ source: BAILER_JONES, dustDimmed: new Set<string>(), distPc: new Map(Object.entries(pc)) });

export function agreeingPosteriors(stars: readonly ComponentAstrometry[]): BailerJonesIndex {
  return posteriors(Object.fromEntries(stars.flatMap((a) => {
    const parallax = measuredParallax(a);
    const source = a.astrometryVia === 'unresolved' ? null : chosenGaiaSource(a);
    return parallax === null || source === null ? [] : [[source, 1000 / parallax.parallaxMas]];
  })));
}
