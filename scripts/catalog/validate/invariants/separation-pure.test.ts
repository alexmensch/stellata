import { describe, expect, it } from 'vitest';
import { ARCSEC_TO_RAD, AU_PC } from '../../../../src/astro-core/astronomy-constants';
import {
  FLAG_HAS_INCLINATION, FLAG_HAS_ORBIT, NO_PARENT, type DecodedBinaryRecord,
} from '../../../../src/catalog-format/binaries/binaries-format';
import { keplerRelationParams, relationBaselineOffsetPc } from '../../../../src/catalog-format/binaries/kepler-relation';
import { equatorialTangentBasisAt, dot, tangentToPolar } from '../../../../src/astro-core/equatorial-basis';
import { jdOfJulianYear } from '../../../../src/astro-core/precession';
import { CATALOG_SCENE_EPOCH } from '../../../../src/catalog-format/record/catalog-pure';
import { RADIAL_SEPARATION_SIGMA } from '../../../binaries/optical/separation-pure';
import { WDS_SUMM_RHO_STEP_ARCSEC } from '../../../wds/wds-pure';
import {
  offsetResolutionPc, placementSpreadPc, SEPARATION_REASONS, separationViolations, type PlacedRecord, type SeparationInputs, type WdsPair,
} from './separation-pure';

const D = 50;
const SYSTEM = '00001+0001-AB';
const still = (sid: number, x: number, y = 0, z = 0): PlacedRecord => ({ sid, x, y, z, vx: 0, vy: 0, vz: 0 });
const PRIMARY = still(1, D);
/** A secondary `sepArcsec` east of the primary on the sky, `depthPc` further along the sightline. */
const secondary = (sid: number, sepArcsec: number, depthPc = 0): PlacedRecord => {
  const r = D + depthPc;
  const a = sepArcsec * ARCSEC_TO_RAD;
  return still(sid, r * Math.cos(a), r * Math.sin(a));
};
const ORBIT: DecodedBinaryRecord = {
  primaryIdx: 0, secondaryIdx: 1, flags: FLAG_HAS_ORBIT | FLAG_HAS_INCLINATION, parentRelation: NO_PARENT,
  pDays: 3650, tJd: 2451000, e: 0.3, aAU: 12, iRad: 1.1, omegaRad: 0.4, OmegaRad: 2.0, q: 0.4,
  sepArcsec: 0.2, paDeg: 120, sepPaEpochJd: 2455000,
};
const wds = (secondaryIdx: number, sepArcsec: number, o: Partial<WdsPair> = {}): WdsPair => ({
  systemId: SYSTEM, primary: 0, secondary: secondaryIdx, sepArcsec, paDeg: 90, epochJd: jdOfJulianYear(CATALOG_SCENE_EPOCH), ...o,
});
const NO_PARALLAX = new Map<number, number | null>([[1, null], [2, null]]);
const run = (o: Partial<SeparationInputs>) => separationViolations({
  records: [PRIMARY], relations: [], wdsPairs: [], ownSigmaPc: NO_PARALLAX, ...o,
});
const reasons = (o: Partial<SeparationInputs>) => run(o).map((v) => v.reason);

describe('rule 4, orbit pairs', () => {
  const stated = relationBaselineOffsetPc(ORBIT, keplerRelationParams(ORBIT)!, PRIMARY);
  const placed = (offset: { x: number; y: number; z: number }): PlacedRecord =>
    still(2, PRIMARY.x + offset.x, offset.y, offset.z);

  it('passes a companion baked at R(epoch)', () => {
    expect(run({ records: [PRIMARY, placed(stated)], relations: [{ relation: ORBIT, systemId: SYSTEM }] })).toEqual([]);
  });

  it('counts a companion baked off R(epoch) by more than the float32 resolution, and no other', () => {
    const resolutionAu = offsetResolutionPc(PRIMARY, placed(stated)) / AU_PC;
    const by = (au: number) => placed({ x: stated.x, y: stated.y, z: stated.z + au * AU_PC });
    expect(run({ records: [PRIMARY, by(0.5 * resolutionAu)], relations: [{ relation: ORBIT, systemId: SYSTEM }] })).toEqual([]);
    const [v] = run({ records: [PRIMARY, by(5)], relations: [{ relation: ORBIT, systemId: SYSTEM }] });
    expect(v).toMatchObject({ key: '1,2', reason: SEPARATION_REASONS.orbitOffset, subject: SYSTEM, values: ['au', '5.00', expect.any(String)] });
  });

  it('counts a collocated companion under its own reason', () => {
    expect(reasons({ records: [PRIMARY, still(2, D)], relations: [{ relation: ORBIT, systemId: SYSTEM }] })).toEqual([SEPARATION_REASONS.orbitCollocated]);
  });

  it('judges a Tier-2 pair on its distance from the primary alone', () => {
    const tier2 = { ...ORBIT, flags: FLAG_HAS_ORBIT };
    const r = relationBaselineOffsetPc(tier2, keplerRelationParams(tier2)!, PRIMARY);
    const len = Math.hypot(r.x, r.y, r.z);
    expect(run({ records: [PRIMARY, placed({ x: 0, y: len, z: 0 })], relations: [{ relation: tier2, systemId: SYSTEM }] })).toEqual([]);
    expect(reasons({ records: [PRIMARY, placed({ x: 0, y: 2 * len, z: 0 })], relations: [{ relation: tier2, systemId: SYSTEM }] }))
      .toEqual([SEPARATION_REASONS.orbitDistance]);
  });

  it('counts a collocated Tier-2 companion as collocated, whatever its tier', () => {
    const tier2 = { ...ORBIT, flags: FLAG_HAS_ORBIT };
    expect(reasons({ records: [PRIMARY, still(2, D)], relations: [{ relation: tier2, systemId: SYSTEM }] }))
      .toEqual([SEPARATION_REASONS.orbitCollocated]);
  });

  describe('the orbit against its pair\'s WDS measure', () => {
    const { basis } = equatorialTangentBasisAt(PRIMARY.x, PRIMARY.y, PRIMARY.z)!;
    const arcsec = (pc: number) => pc / D / ARCSEC_TO_RAD;
    const seen = tangentToPolar({ eastArcsec: arcsec(dot(stated, basis.east)), northArcsec: arcsec(dot(stated, basis.north)) });
    const against = (o: Partial<WdsPair>, relation = ORBIT) => reasons({
      records: [PRIMARY, placed(relationBaselineOffsetPc(relation, keplerRelationParams(relation)!, PRIMARY))],
      relations: [{ relation, systemId: SYSTEM }],
      wdsPairs: [wds(1, seen.sepArcsec, { paDeg: seen.paDeg, epochJd: ORBIT.sepPaEpochJd, ...o })],
    });

    it('passes one WDS\'s printed steps allow', () => {
      expect(against({})).toEqual([]);
      expect(against({ sepArcsec: seen.sepArcsec + 0.9 * WDS_SUMM_RHO_STEP_ARCSEC / 2 })).toEqual([]);
    });

    it('counts one of another size, and one on the far side of the primary', () => {
      expect(against({ sepArcsec: seen.sepArcsec + 0.2 })).toEqual([SEPARATION_REASONS.orbitWds]);
      expect(against({ paDeg: seen.paDeg + 180 })).toEqual([SEPARATION_REASONS.orbitWds]);
    });

    it('counts one an unresolved measure refutes, and judges none a measure with no epoch', () => {
      expect(against({ sepArcsec: 0, paDeg: null })).toEqual([SEPARATION_REASONS.orbitWds]);
      expect(against({ sepArcsec: 0, epochJd: null })).toEqual([]);
    });

    it('evaluates the orbit at each WDS pair\'s own epoch, where two pairs name one relation', () => {
      const later = ORBIT.sepPaEpochJd! + ORBIT.pDays! / 2;
      expect(against({ epochJd: later })).toEqual([SEPARATION_REASONS.orbitWds]);
      expect(against({ epochJd: ORBIT.sepPaEpochJd! + ORBIT.pDays! })).toEqual([]);
    });

    it('leaves out a Tier-2 orbit, whose direction is a convention', () => {
      expect(against({ sepArcsec: 99 }, { ...ORBIT, flags: FLAG_HAS_ORBIT })).toEqual([]);
    });
  });

  it('skips a relation with no orbit', () => {
    expect(run({ records: [PRIMARY, still(2, D)], relations: [{ relation: { ...ORBIT, flags: 0 }, systemId: SYSTEM }] })).toEqual([]);
  });
});

describe('rule 4, WDS pairs', () => {
  const half = WDS_SUMM_RHO_STEP_ARCSEC / 2;

  it('allows half the printed ρ step on the sky, plus the float32 resolution', () => {
    const allowance = half + offsetResolutionPc(PRIMARY, secondary(2, 5)) / D / ARCSEC_TO_RAD;
    expect(run({ records: [PRIMARY, secondary(2, 5.0 + 0.95 * allowance)], wdsPairs: [wds(1, 5.0)] })).toEqual([]);
    expect(reasons({ records: [PRIMARY, secondary(2, 5.0 + 1.05 * allowance)], wdsPairs: [wds(1, 5.0)] }))
      .toEqual([SEPARATION_REASONS.wdsSky]);
  });

  it('measures the sky separation at the WDS epoch, each end moved by its own velocity', () => {
    const drifting = { ...secondary(2, 5.0), vy: (-1 * ARCSEC_TO_RAD * D) / 10 };
    const tenYearsEarlier = jdOfJulianYear(CATALOG_SCENE_EPOCH - 10);
    expect(run({ records: [PRIMARY, drifting], wdsPairs: [wds(1, 6.0, { epochJd: tenYearsEarlier })] })).toEqual([]);
  });

  it('bounds the depth of a component with its own distance by 3 sigma of the pair\'s combined error', () => {
    const sigma = new Map([[1, 0.3], [2, 0.4]]);
    const bound = RADIAL_SEPARATION_SIGMA * 0.5;
    expect(run({ records: [PRIMARY, secondary(2, 5, 0.99 * bound)], wdsPairs: [wds(1, 5)], ownSigmaPc: sigma })).toEqual([]);
    expect(reasons({ records: [PRIMARY, secondary(2, 5, 1.01 * bound)], wdsPairs: [wds(1, 5)], ownSigmaPc: sigma }))
      .toEqual([SEPARATION_REASONS.wdsDepth]);
  });

  it('reads a companion placed on the sphere or on the tangent plane at its primary\'s distance as no depth', () => {
    const theta = 1000 * ARCSEC_TO_RAD;
    const onTangent = still(2, D, D * Math.tan(theta));
    expect(Math.hypot(onTangent.x, onTangent.y) - D).toBeCloseTo(placementSpreadPc(D, theta), 12);
    for (const s of [secondary(2, 1000), onTangent]) {
      expect(run({ records: [PRIMARY, s], wdsPairs: [wds(1, 1000)] })).toEqual([]);
    }
  });

  it('allows a component with no distance of its own no depth beyond float32 resolution', () => {
    const s = secondary(2, 5, 1e-3);
    expect(offsetResolutionPc(PRIMARY, s)).toBeLessThan(1e-3);
    expect(reasons({ records: [PRIMARY, s], wdsPairs: [wds(1, 5)], ownSigmaPc: new Map([[1, 0.3], [2, null]]) }))
      .toEqual([SEPARATION_REASONS.wdsDepthUnmeasured]);
  });

  it('skips a pair whose two ends are one record: the component has no record of its own', () => {
    expect(run({ records: [PRIMARY], wdsPairs: [wds(0, 5)] })).toEqual([]);
  });

  it('throws on a record the own-distance-error file does not carry', () => {
    expect(() => run({ records: [PRIMARY, secondary(2, 5)], wdsPairs: [wds(1, 5)], ownSigmaPc: new Map([[1, 0.3]]) }))
      .toThrow(/SID 2 has no own distance error/);
  });

  it('keys a row on the pair\'s SIDs, its subject the WDS pair', () => {
    const [v] = run({ records: [PRIMARY, secondary(2, 7)], wdsPairs: [wds(1, 5)] });
    expect(v).toMatchObject({ key: '1,2', subject: SYSTEM, values: ['arcsec', expect.any(String), expect.any(String)] });
  });
});

describe('offsetResolutionPc', () => {
  it('is one float32 ulp per axis at the larger coordinate', () => {
    expect(offsetResolutionPc({ x: 1.5, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toBe(Math.sqrt(3) * 2 ** -23);
    expect(offsetResolutionPc({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toBe(0);
  });
});
