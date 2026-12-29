import { describe, expect, it } from 'vitest';

import { emptyGlieseIndex } from '../gliese-parse-pure';
import type { DirectionLookups, DirectionSolution } from './direction-cascade';
import { emptySimbadValueIndex } from '../simbad/simbad-values-parse';
import { calibratedGaiaRow } from '../sources/gaia-astrometry-fixture';
import { keptRadialVelocity, ownMotionFrom, resolveProperMotion, spaceMotion, type KeptRadialVelocity } from './space-motion';
import { KM_S_TO_PC_YR, NO_MOTION, VELOCITY_SANITY_CEILING_KM_S } from './velocity';

const DIRECTIONS: DirectionLookups = { gaiaAstrometry: new Map(), hip2: new Map(), nss: new Map(), tycho2: new Map(), cns5: new Map() };
const SOURCES = { directions: DIRECTIONS, gliese: emptyGlieseIndex() };
const NO_KEYS = { tyc: null, gl: null };
const solution = (over: Partial<DirectionSolution> = {}): DirectionSolution => ({
  srcRaDeg: 0, srcDecDeg: 0, srcEpoch: 2016, srcPmraMasyr: 100, srcPmdecMasyr: 0, velVia: 'gaia_pm', ...over,
});
const NO_RV: KeptRadialVelocity = keptRadialVelocity(null, null);

describe('space motion', () => {
  it('keeps the direction tier\'s own proper motion and runs no rescue', () => {
    expect(resolveProperMotion(solution(), NO_KEYS, null, null, SOURCES)).toEqual({ rescue: null, pmRaMasyr: 100, pmDecMasyr: 0 });
  });

  it('states no motion, not a zero one, where neither the tier nor the rescue has one', () => {
    const pm = resolveProperMotion(solution({ srcPmraMasyr: null, srcPmdecMasyr: null, velVia: 'zero' }), NO_KEYS, null, null, SOURCES);
    expect(pm).toMatchObject({ rescue: { via: 'none' }, pmRaMasyr: null, pmDecMasyr: null });
  });

  it('gives the velocity at the distance, and zero past the sanity ceiling', () => {
    const pm = { rescue: null, pmRaMasyr: 100, pmDecMasyr: 0 };
    const near = spaceMotion(solution(), pm, NO_RV, 10, null);
    expect(near.band).toBe('bound');
    expect(near.motion.velocity.y / KM_S_TO_PC_YR).toBeCloseTo(4.74, 2);
    const far = spaceMotion(solution(), pm, NO_RV, 10_000, null);
    expect(far.speedPcYr / KM_S_TO_PC_YR).toBeGreaterThan(VELOCITY_SANITY_CEILING_KM_S);
    expect(far).toMatchObject({ band: 'clamped', motion: NO_MOTION });
  });

  it('answers a star\'s own motion, and none for one with no motion, no row, or one past the ceiling', () => {
    const gaiaAstrometry = new Map([
      ['1', calibratedGaiaRow({ parallaxMas: 100, parallaxErrorMas: 0.1, pmraMasyr: 100, pmdecMasyr: 0 })],
      ['2', calibratedGaiaRow({})],
    ]);
    const ownMotion = ownMotionFrom({
      ...SOURCES, directions: { ...DIRECTIONS, gaiaAstrometry }, simbadValues: emptySimbadValueIndex(), closestCompanionArcsec: new Map(),
    });
    const of = (sourceId: string, distPc = 10) => ownMotion({ sourceId, hip: null, ...NO_KEYS }, distPc, 'multiples:x/B');
    expect(of('1').velocity.y / KM_S_TO_PC_YR).toBeCloseTo(4.74, 2);
    expect(of('1')).toMatchObject({ kind: 'measured', source: { record: 'multiples:x/B', via: 'gaia_pm', evidence: [{ row: '0' }] } });
    expect([of('2'), of('3'), of('1', 10_000)]).toEqual([NO_MOTION, NO_MOTION, NO_MOTION]);
  });
});
