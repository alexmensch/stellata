import { describe, expect, it } from 'vitest';
import { J2000_JD } from '../../astro-core/astronomy-constants';
import { evaluateOrbitOffsetPc } from '../../astro-core/binary-orbit-pure';
import { FLAG_HAS_INCLINATION, FLAG_HAS_ORBIT, NO_PARENT, type DecodedBinaryRecord } from './binaries-format';
import { keplerRelationParams, pairKeplerParams, relationBaselineOffsetPc } from './kepler-relation';

const ORBIT: DecodedBinaryRecord = {
  primaryIdx: 0, secondaryIdx: 1, flags: FLAG_HAS_ORBIT | FLAG_HAS_INCLINATION, parentRelation: NO_PARENT,
  pDays: 3650, tJd: 2451000, e: 0.3, aAU: 12, iRad: 1.1, omegaRad: 0.4, OmegaRad: 2.0, q: 0.4,
  sepArcsec: 0.5, paDeg: 120, sepPaEpochJd: 2455000,
};
const PRIMARY = { x: 10, y: -4, z: 7 };

describe('keplerRelationParams', () => {
  it('is null without FLAG_HAS_ORBIT', () => {
    expect(keplerRelationParams({ ...ORBIT, flags: 0 })).toBeNull();
  });

  it('is null when an element the walk needs is NaN', () => {
    for (const key of ['q', 'aAU', 'e', 'pDays', 'tJd', 'omegaRad'] as const) {
      expect(keplerRelationParams({ ...ORBIT, [key]: NaN }), key).toBeNull();
    }
  });

  it('reads the tier off the inclination flag', () => {
    expect(keplerRelationParams(ORBIT)?.tier).toBe(1);
    expect(keplerRelationParams({ ...ORBIT, flags: FLAG_HAS_ORBIT })?.tier).toBe(2);
  });
});

describe('pairKeplerParams', () => {
  it('answers for a pair as its written record will', () => {
    expect(pairKeplerParams(ORBIT)).toEqual(keplerRelationParams(ORBIT));
    expect(pairKeplerParams({ ...ORBIT, iRad: null })).toEqual(keplerRelationParams({ ...ORBIT, iRad: NaN, flags: FLAG_HAS_ORBIT }));
    expect(pairKeplerParams({ ...ORBIT, q: null })).toBeNull();
  });
});

describe('relationBaselineOffsetPc', () => {
  const params = keplerRelationParams(ORBIT)!;

  it('evaluates R at the stored sep+PA epoch', () => {
    expect(relationBaselineOffsetPc(ORBIT, params, PRIMARY))
      .toEqual(evaluateOrbitOffsetPc(params.elements, 1, ORBIT.sepPaEpochJd, PRIMARY));
  });

  it('falls back to J2000 when the record carries no epoch', () => {
    for (const sepPaEpochJd of [NaN, null]) {
      expect(relationBaselineOffsetPc({ sepPaEpochJd }, params, PRIMARY)).toEqual(evaluateOrbitOffsetPc(params.elements, 1, J2000_JD, PRIMARY));
    }
  });
});
