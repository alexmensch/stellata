import { describe, expect, it } from 'vitest';

import { applySystemCoherence, systemCoherenceVerdicts } from './system-coherence';
import { apparentMagnitude, absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import { VELOCITY_SANITY_CEILING_PC_YR } from '../distance/velocity';
import { MAX_DIST_PC, type Star } from '../parse/stars-parse';
import { makeStar, moving } from '../parse/star-fixture';
import { multiplesRow, type MultiplesRowOverrides } from '../companions/multiples-fixture';
import { enterPhase } from '../record/record-phase';

const star = (o: Partial<Star>): Star => makeStar({ absmag: 5, ...o });
const dist = ({ x, y, z }: Star): number => Math.hypot(x, y, z);

/** Each row's `[systemId, comp, dist_pc]` and what else it states. */
function decide(
  stars: Star[], rows: readonly (MultiplesRowOverrides & { systemId: string; comp: string; distPc: number | null })[], avAt: Parameters<typeof systemCoherenceVerdicts>[2] = () => 0,
) {
  const walked = enterPhase('walked', stars);
  const verdicts = systemCoherenceVerdicts(rows.map(multiplesRow), walked, avAt);
  applySystemCoherence(walked, verdicts);
  return verdicts;
}

describe('system distance coherence', () => {
  it('draws both records of a pair at the distance their rows state (GJ 1245)', () => {
    const a = star({ gaiaSourceId: '1', x: 4.717 });
    const b = star({ gaiaSourceId: '2', y: 4.66 });
    decide([a, b], [
      { systemId: '19539+4425-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1', distPc: 4.659935 },
      { systemId: '19539+4425-AB', comp: 'B', gaiaSourceId: '2', distPc: 4.659935 },
    ]);
    expect(dist(a)).toBeCloseTo(4.659935, 9);
    expect(dist(b)).toBeCloseTo(4.659935, 9);
  });

  it('moves a record whose companion has none, so the companion is placed off a coherent anchor', () => {
    const a = star({ hip: 7, x: 52 });
    const verdicts = decide([a], [{ systemId: '00001+0001-AB', comp: 'A', orbitRole: 'primary', hip: 7, distPc: 50 }]);
    expect(verdicts).toMatchObject([{ kind: 'moved', idx: 0, row: 'multiples:00001+0001-AB/A', from: { pc: 52 }, to: { pc: 50 } }]);
    expect(a.x).toBeCloseTo(50, 9);
  });

  it('keeps a real depth: each record goes to its own row\'s distance (Proxima)', () => {
    const a = star({ hip: 71683, x: 1.3 });
    const c = star({ gaiaSourceId: '3', x: 1.3 });
    decide([a, c], [
      { systemId: '14396-6050-AC', comp: 'A', orbitRole: 'primary', hip: 71683, distPc: 1.328162 },
      { systemId: '14396-6050-AC', comp: 'C', gaiaSourceId: '3', distPc: 1.301967 },
    ]);
    expect([a.x, c.x].map((x) => Number(x.toFixed(6)))).toEqual([1.328162, 1.301967]);
  });

  it('holds direction, proper motion, radial velocity, apparent brightness and temperature across the move', () => {
    const V = 1e-5;
    const s = star({ gaiaSourceId: '1', x: 60, y: 80, z: 0, motion: moving((0.6 * 3 - 0.8 * 2) * V, (0.8 * 3 + 0.6 * 2) * V, 4 * V), physicalRadius: 8 });
    decide([s], [{ systemId: '00001+0001-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1', distPc: 50 }]);
    expect([s.x, s.y, s.z].map((v) => Number(v.toFixed(9)))).toEqual([30, 40, 0]);
    expect((s.motion.velocity.x * 0.6 + s.motion.velocity.y * 0.8) / V).toBeCloseTo(3, 9);
    expect((-s.motion.velocity.x * 0.8 + s.motion.velocity.y * 0.6) / V / 50).toBeCloseTo(2 / 100, 9);
    expect(s.motion.velocity.z / V / 50).toBeCloseTo(4 / 100, 9);
    expect(s.absmag).toBeCloseTo(5 + 5 * Math.log10(100 / 50), 9);
    expect(s.physicalRadius).toBeCloseTo(8 / 2, 9);
  });

  it('holds the measured V behind dust: moved from A_V 0.08 to 1.77, θ¹ Ori C is still at V 5', () => {
    const avAt = ({ x }: { x: number }) => (x < 400 ? 0.08 : 1.77);
    const s = star({ gaiaSourceId: '1', x: 386.7, absmag: absoluteMagnitude(5, 386.7) - 0.08 });
    decide([s], [{ systemId: '05353-0523-AC', comp: 'C', gaiaSourceId: '1', distPc: 430.4 }], avAt);
    expect(apparentMagnitude(s.absmag, dist(s)) + avAt(s)).toBeCloseTo(5, 12);
  });

  it('refuses a move past the scope cutoff or the speed ceiling, naming the record and its row', () => {
    const to = (distPc: number, o: Partial<Star> = {}) => () => decide([star({ gaiaSourceId: '1', x: 100, ...o })], [{ systemId: '00001+0001-AB', comp: 'B', gaiaSourceId: '1', distPc }]);
    expect(to(MAX_DIST_PC)).not.toThrow();
    expect(to(MAX_DIST_PC * 1.001)).toThrow(/spine:1 moves to 50050 pc on multiples:00001\+0001-AB\/B, past MAX_DIST_PC/);
    const motion = moving(0, VELOCITY_SANITY_CEILING_PC_YR / 2);
    expect(to(199, { motion })).not.toThrow();
    expect(to(201, { motion })).toThrow(/past the sanity ceiling/);
  });

  it('leaves a record already at its system\'s distance, one whose rows state none, and one in no pair', () => {
    const stars = [star({ gaiaSourceId: '1', x: 50 }), star({ gaiaSourceId: '2', x: 60 }), star({ gaiaSourceId: '3', x: 70 }), star({ gaiaSourceId: '4', x: 80 })];
    const verdicts = decide(stars, [
      { systemId: '00001+0001-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1', distPc: 50 },
      { systemId: '00002+0002-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '2', distPc: null },
      { systemId: '00003+0003-_C', comp: 'C', orbitRole: 'standalone', gaiaSourceId: '4', distPc: 9 },
    ]);
    expect(verdicts.map((v) => [v.idx, v.kind])).toEqual([[0, 'at-system-distance'], [1, 'unplaced']]);
    expect(stars.map((s) => s.x)).toEqual([50, 60, 70, 80]);
  });

  it('reads a star two systems claim off its closest pair, and names what it set aside', () => {
    const rows = (near: number | null, wide: number | null) => [
      { systemId: '05354-0525-AD', comp: 'D', gaiaSourceId: '1', distPc: 405, sepArcsec: wide },
      { systemId: '05353-0523-CD', comp: 'D', gaiaSourceId: '1', distPc: 430, sepArcsec: near },
    ];
    const read = (near: number | null, wide: number | null) => decide([star({ gaiaSourceId: '1', x: 400 })], rows(near, wide))[0];
    expect(read(2, 130)).toMatchObject({ kind: 'moved', to: { pc: 430 }, outranked: [{ row: 'multiples:05354-0525-AD/D', pc: 405 }] });
    expect(read(null, 130)).toMatchObject({ to: { pc: 405 } });
    expect(read(null, null), 'the first of equals').toMatchObject({ to: { pc: 405 } });
  });

  it('prefers any placed row to a closer one stating no distance', () => {
    const [v] = decide([star({ gaiaSourceId: '1', x: 400 })], [
      { systemId: '00001+0001-AB', comp: 'B', gaiaSourceId: '1', distPc: null, sepArcsec: 1 },
      { systemId: '00001+0001-CB', comp: 'B', gaiaSourceId: '1', distPc: 390, sepArcsec: 90 },
    ]);
    expect(v).toMatchObject({ to: { pc: 390 }, outranked: [] });
  });

  it('resolves a row by its Gaia source before its HIP, and through a compound', () => {
    const stars = [star({ hip: 5, x: 10 }), star({ gaiaSourceId: '9', x: 10 })];
    const verdicts = decide(stars, [
      { systemId: '00001+0001-AB,C', comp: 'AB', orbitRole: 'primary', gaiaSourceId: '9', hip: 5, distPc: 11 },
      { systemId: '00001+0001-AB,C', comp: 'C', gaiaSourceId: '8', hip: 5, distPc: 11 },
    ]);
    expect(verdicts.map((v) => v.idx)).toEqual([1, 0]);
  });
});
