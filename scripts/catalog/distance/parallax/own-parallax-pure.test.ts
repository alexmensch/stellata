import { describe, expect, it } from 'vitest';
import { calibratedGaiaRow } from '../../sources/gaia-astrometry-fixture';
import { hip2AstrometryRow } from '../../sources/hip2-fixture';
import { ownParallaxDistance, type ParallaxSources } from './own-parallax-pure';

const sources: ParallaxSources = {
  gaiaAstrometry: new Map([
    ['1', calibratedGaiaRow({ parallaxMas: 10, parallaxErrorMas: 0.1 })],
    ['2', calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null })],
    ['3', calibratedGaiaRow({ parallaxMas: 20, parallaxErrorMas: null })],
  ]),
  hip2: new Map([[7, hip2AstrometryRow({ plxMas: 5, plxErrorMas: 0.5 })]]),
};

describe('ownParallaxDistance', () => {
  it('inverts the Gaia parallax, its error carried through', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '1', hip: 7 }, sources)).toEqual({ distPc: 100, sigmaPc: 1 });
  });

  it('falls back to HIP2 where Gaia published no parallax', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '2', hip: 7 }, sources)).toEqual({ distPc: 200, sigmaPc: 20 });
  });

  it('reads a parallax with no error as a zero error', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '3', hip: null }, sources)).toEqual({ distPc: 50, sigmaPc: 0 });
  });

  it('is null with neither', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '2', hip: null }, sources)).toBeNull();
    expect(ownParallaxDistance({ gaiaSourceId: null, hip: 99 }, sources)).toBeNull();
  });
});
