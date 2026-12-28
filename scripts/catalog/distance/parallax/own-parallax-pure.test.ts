import { describe, expect, it } from 'vitest';
import { calibratedGaiaRow } from '../../sources/gaia-astrometry-fixture';
import { hip2AstrometryRow } from '../../sources/hip2-fixture';
import { emptyGlieseIndex } from '../../gliese-parse-pure';
import { glieseRow } from '../../gliese-fixture';
import { comparedParallaxDistances, ownParallaxDistance, type ParallaxSources } from './own-parallax-pure';

const sources: ParallaxSources = {
  gaiaAstrometry: new Map([
    ['1', calibratedGaiaRow({ parallaxMas: 10, parallaxErrorMas: 0.1 })],
    ['2', calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null })],
    ['3', calibratedGaiaRow({ parallaxMas: 20, parallaxErrorMas: null })],
  ]),
  hip2: new Map([[7, hip2AstrometryRow({ plxMas: 5, plxErrorMas: 0.5 })], [8, hip2AstrometryRow({ plxMas: 20, plxErrorMas: 0.05 })], [9, hip2AstrometryRow({ plxMas: 2, plxErrorMas: 3 })]]),
  gliese: { byKey: new Map([['278A', glieseRow('278A', { comp: 'A', parallax: { mas: 50, errMas: 0.02, trigonometric: true } })]]), rowCount: 1 },
};

describe('ownParallaxDistance', () => {
  it('inverts the Gaia parallax, its error carried through', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '1', hip: 7, gl: null }, sources)).toEqual({ distPc: 100, sigmaPc: 1 });
  });

  it('falls back to HIP2 where Gaia published no parallax', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '2', hip: 7, gl: null }, sources)).toEqual({ distPc: 200, sigmaPc: 20 });
  });

  it('is the smallest-error measurement, in the shared order', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '1', hip: 8, gl: null }, sources)).toEqual({ distPc: 50, sigmaPc: 0.125 });
    expect(ownParallaxDistance({ gaiaSourceId: '1', hip: 8, gl: '278A' }, sources)?.distPc).toBe(20);
  });

  it('reads a parallax with no error as a zero error', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '3', hip: null, gl: null }, sources)).toEqual({ distPc: 50, sigmaPc: 0 });
  });

  it('is null where the only parallax is below the S/N floor', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '2', hip: 9, gl: null }, sources)).toBeNull();
  });

  it('is null with none of the three', () => {
    expect(ownParallaxDistance({ gaiaSourceId: '2', hip: null, gl: null }, sources)).toBeNull();
    expect(ownParallaxDistance({ gaiaSourceId: null, hip: 99, gl: null }, sources)).toBeNull();
  });
});

describe('comparedParallaxDistances', () => {
  const bright = calibratedGaiaRow({ parallaxMas: 10, parallaxErrorMas: 0.1, gMag: 5.1 });
  const faint = calibratedGaiaRow({ parallaxMas: 10, parallaxErrorMas: 0.1, gMag: 12 });
  const barelyPositive = calibratedGaiaRow({ parallaxMas: -0.001, parallaxErrorMas: 0.02, gMag: 12 });
  const compared: ParallaxSources = {
    gaiaAstrometry: new Map([['bright', bright], ['faint', faint], ['barely', barelyPositive]]), hip2: sources.hip2, gliese: emptyGlieseIndex(),
  };
  const gaia = (gaiaSourceId: string) => ({ gaiaSourceId, hip: null, gl: null });

  it('reads two Gaia parallaxes as published where one took no calibration step', () => {
    expect(comparedParallaxDistances(gaia('bright'), gaia('faint'), compared)).toEqual([{ distPc: 100, sigmaPc: 1 }, { distPc: 100, sigmaPc: 1 }]);
  });

  it('keeps a Gaia parallax calibrated against a HIP2 one', () => {
    const hip2 = { gaiaSourceId: null, hip: 7, gl: null };
    expect(comparedParallaxDistances(gaia('faint'), hip2, compared))
      .toEqual([ownParallaxDistance(gaia('faint'), compared), { distPc: 200, sigmaPc: 20 }]);
  });

  it('keeps a Gaia parallax calibrated against a star whose HIP2 parallax beat its own Gaia one', () => {
    const hip2Wins = { gaiaSourceId: 'bright', hip: 8, gl: null };
    expect(comparedParallaxDistances(gaia('faint'), hip2Wins, compared))
      .toEqual([ownParallaxDistance(gaia('faint'), compared), { distPc: 50, sigmaPc: 0.125 }]);
  });

  it('has no distance for a parallax the common footing leaves below zero', () => {
    expect(ownParallaxDistance(gaia('barely'), compared)).not.toBeNull();
    expect(comparedParallaxDistances(gaia('barely'), gaia('bright'), compared)).toEqual([null, { distPc: 100, sigmaPc: 1 }]);
  });

  it('is each record\'s own distance where the other has none', () => {
    expect(comparedParallaxDistances(gaia('faint'), { gaiaSourceId: null, hip: null, gl: null }, compared))
      .toEqual([ownParallaxDistance(gaia('faint'), compared), null]);
  });
});
