import { describe, expect, it } from 'vitest';

import { offsetDirection, polarToTangent, raDecFromUnitVector } from '../../../../src/astro-core/equatorial-basis';
import { ARCSEC_TO_RAD } from '../../../../src/astro-core/astronomy-constants';
import { carryingMotion, sameEpoch, type MeasuredPosition } from '../../../catalog/measured-position/measured-position-pure';
import type { ManifestStar } from '../../load/manifest-stars-pure';
import { buildStarGrid } from '../position-match-pure';
import { pairAt, starAt } from '../resolve-fixture';
import { cataloguedShares, catalogueMagnitudes, companionEvidence, companionStar, missOf, offsetFrame, type PrimaryStar } from './companion-match-pure';

const A = { ra: 100, dec: 20 };

/** A star `rho` arcsec from A at `theta`, exactly. */
function starOff(rho: number, theta: number, over: Partial<ManifestStar> = {}): ManifestStar {
  const { eastArcsec, northArcsec } = polarToTangent(rho, theta);
  const { raDeg, decDeg } = raDecFromUnitVector(offsetDirection({ raDeg: A.ra, decDeg: A.dec }, eastArcsec * ARCSEC_TO_RAD, northArcsec * ARCSEC_TO_RAD));
  return starAt({ ra: raDeg, dec: decDeg, gaia: '2', gMag: 10, ...over });
}

const still = (raDeg: number, decDeg: number, motion: [number, number] = [0, 0]): MeasuredPosition =>
  ({ raDeg, decDeg, epoch: sameEpoch(2000), motion: carryingMotion(...motion) });
const primary = (over: Partial<PrimaryStar> = {}): PrimaryStar => ({ gaia: '1', hip: null, position: still(A.ra, A.dec), matchedHere: false, ...over });
const ab = (over: Parameters<typeof pairAt>[0] = {}) => pairAt({ components: 'AB', ...A, dateLast: 2000, rhoLast: 60, thetaLast: 90, magSec: 10.2, ...over });
const evidenceOf = (pair: ReturnType<typeof pairAt>, from: PrimaryStar | null, stars: readonly ManifestStar[], magnitudeShare = 0.3) =>
  companionEvidence(pair, from, { stars, grid: buildStarGrid(stars), magnitudeShare: () => magnitudeShare });
const match = (pair: ReturnType<typeof pairAt>, from: PrimaryStar | null, stars: readonly ManifestStar[], share = 0.8, magnitudeShare = 0.3) => {
  const evidence = evidenceOf(pair, from, stars, magnitudeShare);
  return evidence === null ? null : companionStar(evidence, share, stars);
};

describe('missOf', () => {
  it('splits a miss along the separation and across it', () => {
    const pair = ab({ rhoLast: 60, thetaLast: 90 });
    const miss = missOf(starOff(61, 90).position, { rhoArcsec: 60, thetaDeg: 90 }, offsetFrame(pair, primary())!);
    expect(miss.alongArcsec).toBeCloseTo(1, 6);
    expect(miss.acrossArcsec).toBeCloseTo(0, 6);
  });
});

describe('companionStar', () => {
  it('finds a wide companion its whole-degree angle misplaces by more than 2″ (11003+4255 C)', () => {
    expect(match(ab({ components: 'AC', rhoLast: 968, thetaLast: 342 }), primary(), [starOff(968.2, 342.22)])).toBe(0);
  });

  it('compares the stars at the date WDS measured them (06422+5038 C)', () => {
    const moving = primary({ position: still(A.ra, A.dec, [0, 1000]) });
    const pair = ab({ rhoLast: 38.3, thetaLast: 180, dateLast: 2019 });
    expect(match(pair, moving, [starOff(38.3, 180), starOff(19.3, 180, { gaia: '3' })])).toBe(1);
  });

  it('sets no distance limit: a bright companion far off its place, with nothing else about (Alcor)', () => {
    const pair = ab({ components: 'AC', rhoLast: 715.5, thetaLast: 71, magSec: 4.01 });
    expect(match(pair, primary(), [starOff(708.1, 72.66, { gMag: 4 })], 0.97, 0.0001)).toBe(0);
  });

  it('takes no star as near where the catalogue seldom holds a companion that faint', () => {
    const pair = ab({ magSec: null });
    const stars = [starOff(60.9, 91)];
    expect(match(pair, primary(), stars, 0.9)).toBe(0);
    expect(match(pair, primary(), stars, 0.001)).toBeNull();
  });

  it('leaves a companion two stars fit unbound, and gives a compound its likelier', () => {
    const stars = [starOff(60, 90), starOff(60.2, 90.2, { gaia: '3' })];
    expect(match(ab(), primary(), stars)).toBeNull();
    expect(match(ab({ components: 'A,BC' }), primary(), stars)).toBe(0);
  });

  it('leaves a companion unbound where a star with no Gaia source and no HIP fits as well, or best', () => {
    expect(match(ab(), primary(), [starOff(60, 90, { gaia: null }), starOff(60.1, 90)])).toBeNull();
    expect(match(ab(), primary(), [starOff(60, 90, { gaia: null })])).toBeNull();
  });

  it('lays the offset off WDS\'s coordinate where the primary holds no star', () => {
    expect(match(ab(), null, [starOff(60, 90)])).toBe(0);
    expect(match(ab({ ra: undefined }), null, [starOff(60, 90)])).toBeNull();
  });

  it('gives an unsplit pair\'s companion the primary\'s star, but not one this match found for the primary', () => {
    const own = starAt({ ...A, gaia: '1', gMag: 9 });
    expect(match(ab({ rhoLast: 0.4 }), primary(), [own])).toBe(0);
    expect(match(ab({ rhoLast: 0.4 }), primary({ matchedHere: true }), [own])).toBeNull();
    expect(match(ab({ rhoLast: 3 }), primary(), [own])).toBeNull();
  });

  it('predicts nothing for a pair with no measured offset', () => {
    expect(match(ab({ rhoLast: 0 }), primary(), [starOff(0, 0)])).toBeNull();
  });
});

describe('cataloguedShares', () => {
  it('fits one share per magnitude, close pairs apart, and refuses a pair it was not fitted over', () => {
    const [there, gone] = [[starOff(60, 90)], [starOff(500, 225)]];
    const at = (magSec: number, stars: readonly ManifestStar[], rhoLast = 60) => evidenceOf(ab({ magSec, rhoLast }), primary(), stars)!;
    const share = cataloguedShares([at(10.1, there), at(10.9, there), ...Array.from({ length: 4 }, () => at(11.5, gone)), ...Array.from({ length: 4 }, () => at(10.5, gone, 1))]);
    expect(share(ab({ magSec: 10.5 }))).toBeGreaterThan(0.7);
    expect(share(ab({ magSec: 11.2 }))).toBeLessThan(0.4);
    expect(share(ab({ magSec: 10.5, rhoLast: 1 }))).toBeLessThan(0.4);
    expect(() => share(ab({ magSec: 15 }))).toThrow(/not among the companions fitted/);
  });
});

describe('catalogueMagnitudes', () => {
  it('is a share per magnitude over the stars with a G', () => {
    const share = catalogueMagnitudes([{ gMag: 9.1 }, { gMag: 9.4 }, { gMag: 10.2 }, { gMag: null }]);
    expect(share(9.2)).toBeCloseTo((2 / 3) / 0.5, 12);
  });
});
