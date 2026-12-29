import { describe, expect, it } from 'vitest';

import { emptyGlieseIndex } from '../gliese-parse-pure';
import { movingAt, stillAt } from '../measured-position/measured-position-fixture';
import { tycho2Row } from '../tycho2-fixture';
import { SIMBAD_VALUES } from '../simbad/simbad-values-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import type { DirectionLookups, DirectionSolution } from './direction-cascade';
import { emptySimbadValueIndex } from '../simbad/simbad-values-parse';
import { calibratedGaiaRow } from '../sources/gaia-astrometry-fixture';
import { keptRadialVelocity, ownMotionFrom, positionOnMotion, resolveProperMotion, spaceMotion, type KeptRadialVelocity } from './space-motion';
import { KM_S_TO_PC_YR, NO_MOTION, VELOCITY_SANITY_CEILING_KM_S } from './velocity';

const DIRECTIONS: DirectionLookups = { gaiaAstrometry: new Map(), hip2: new Map(), nss: new Map(), tycho2: new Map(), cns5: new Map() };
const SOURCES = { directions: DIRECTIONS, gliese: emptyGlieseIndex(), excludedGaiaFits: new Set<string>() };
const NO_KEYS = { sourceId: null, tyc: null, gl: null };
const solution = (over: Partial<DirectionSolution> = {}): DirectionSolution => ({
  position: movingAt(0, 0, 2016, [100, 0]), velVia: 'gaia_pm', ...over,
});
const MOTIONLESS = solution({ position: stillAt(0, 0, 2016), velVia: 'zero' });
const NO_RV: KeptRadialVelocity = keptRadialVelocity(null, null);

describe('space motion', () => {
  it('keeps the direction tier\'s own proper motion and runs no rescue', () => {
    expect(resolveProperMotion(solution(), NO_KEYS, null, null, SOURCES)).toMatchObject({ rescue: null, motion: { pmRaMasyr: 100, pmDecMasyr: 0 } });
  });

  it('states no motion, not a zero one, where neither the tier nor the rescue has one', () => {
    const pm = resolveProperMotion(MOTIONLESS, NO_KEYS, null, null, SOURCES);
    expect(pm).toMatchObject({ rescue: { via: 'none' }, motion: null });
  });

  it('carries any position of the star on the one motion it settles on', () => {
    const tycho2 = new Map([['1-1-1', tycho2Row('1-1-1', { pmRaMasyr: 30, pmDecMasyr: -40, pmRaErrorMasyr: 6.3, pmDecErrorMasyr: 5.8 })]]);
    const pm = resolveProperMotion(MOTIONLESS, { ...NO_KEYS, tyc: '1-1-1' }, null, null, { ...SOURCES, directions: { ...DIRECTIONS, tycho2 } });
    expect(pm).toMatchObject({ rescue: { via: 'tycho2' }, motion: { pmRaMasyr: 30, pmDecMasyr: -40, pmRaErrorMasyr: 6.3, pmDecErrorMasyr: 5.8 } });
    expect(positionOnMotion(stillAt(5, 6, 2016), pm)).toMatchObject({ raDeg: 5, decDeg: 6, motion: pm.motion });
  });

  it('reads no motion citing a Gaia release for a star whose Gaia fit is excluded', () => {
    const ref = sourceRowRef(SIMBAD_VALUES, 1);
    const simbad = { astrometry: { pm: { pmRaMasyr: 1, pmDecMasyr: 2, bibcode: '2020yCat.1350....0G', ref } } } as unknown as Parameters<typeof resolveProperMotion>[3];
    const motion = (excluded: boolean) => resolveProperMotion(MOTIONLESS, { ...NO_KEYS, sourceId: '9' }, null, simbad, { ...SOURCES, excludedGaiaFits: new Set(excluded ? ['9'] : []) }).motion;
    expect(motion(false)).toMatchObject({ pmRaMasyr: 1 });
    expect(motion(true)).toBeNull();
  });

  it('gives the velocity at the distance, and zero past the sanity ceiling', () => {
    const pm = resolveProperMotion(solution(), NO_KEYS, null, null, SOURCES);
    const near = spaceMotion(solution(), pm, NO_RV, 10);
    expect(near.band).toBe('bound');
    expect(near.motion.y / KM_S_TO_PC_YR).toBeCloseTo(4.74, 2);
    const far = spaceMotion(solution(), pm, NO_RV, 10_000);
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
    const of = (sourceId: string, distPc = 10) => ownMotion({ ...NO_KEYS, hip: null, sourceId }, distPc);
    expect(of('1')!.motion.y / KM_S_TO_PC_YR).toBeCloseTo(4.74, 2);
    expect(of('1')).toMatchObject({ motion: { kind: 'measured' }, via: 'gaia_pm', evidence: [{ row: '0' }] });
    expect([of('2'), of('3'), of('1', 10_000)]).toEqual([null, null, null]);
  });
});
