import { describe, expect, it } from 'vitest';

import { HIP2 } from '../../catalog/sources/hip2-source';
import { LMC_CENTRE_DEC_DEG, LMC_CENTRE_RA_HOURS, LMC_DISTANCE_PC, LMC_PM_DEC_CENTRE, LMC_PM_RA_CENTRE } from '../../catalog/distance/refinement/distance-overrides-pure';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { measured } from '../astrometry/astrometry-fixture';
import { chosenGaiaSource, distanceAlone } from './distance-alone-pure';
import { posteriors } from './posterior-fixture';

const plx = { parallaxMas: 10, parallaxErrorMas: 0.5 };

describe('distanceAlone', () => {
  it('is the posterior for a Gaia parallax, and the inversion for any other', () => {
    expect(distanceAlone(measured(), plx, '1', { published: null, bailerJones: posteriors({ 1: 97 }) })).toMatchObject({ distPc: 97, via: 'bailer_jones', readOff: { row: '1' } });
    expect(distanceAlone(measured(), plx, null, { published: null, bailerJones: posteriors({ 1: 97 }) })).toEqual({ distPc: 100, via: 'inversion', readOff: null });
  });

  it('is the Cloud\'s for a star moving with it (HD 269154)', () => {
    const star = measured({ raDeg: LMC_CENTRE_RA_HOURS * 15, decDeg: LMC_CENTRE_DEC_DEG, pmraMasyr: LMC_PM_RA_CENTRE, pmdecMasyr: LMC_PM_DEC_CENTRE });
    expect(distanceAlone(star, { parallaxMas: 0.01536, parallaxErrorMas: 0.02 }, '1', { published: null, bailerJones: posteriors({ 1: 20_000 }) }))
      .toEqual({ distPc: LMC_DISTANCE_PC, via: 'lmc_kinematic', readOff: null });
  });

  it('stops on a Gaia parallax with no posterior on file, naming the source', () => {
    expect(() => distanceAlone(measured(), plx, '1', { published: null, bailerJones: posteriors() })).toThrow('Gaia 1 measures a parallax and has no Bailer-Jones posterior');
  });
});

describe('chosenGaiaSource', () => {
  it('names the source only where Stage 3 chose Gaia\'s parallax', () => {
    expect(chosenGaiaSource(measured())).toBe('1');
    expect(chosenGaiaSource(measured({ parallaxVia: 'hip2_parallax', parallaxFrom: sourceRowRef(HIP2, 7) }))).toBeNull();
  });
});
