import { describe, expect, it } from 'vitest';
import { wdsPair } from '../../wds/wds-fixture';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { measured } from '../astrometry/astrometry-fixture';
import type { MeasuredAstrometry } from '../astrometry/routes-pure';
import { gaia5pRow } from '../load/load-fixture';
import { NO_ORBIT } from '../orbits/select-orbit-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { astrometryMap, decomposed, indices } from '../resolve/resolve-fixture';
import { attachStage5, opticalTally, stage5Rates } from './attach-optical';
import { wideBinariesOf } from './evidence-fixture';
import { OPTICAL_VIA, tagOf } from './witnesses-pure';
import { stage5Report } from './stage5-report-pure';

const W = '22039-2451';
const astrometry = (parallaxMas: number): MeasuredAstrometry => measured({ raDeg: 0, parallaxMas, parallaxErrorMas: 0.1, pmraMasyr: 0, pmdecMasyr: 0 });

function run(pairs: readonly DecomposedPair[], masses: readonly number[]) {
  const stage3: Stage3Result = {
    pairs,
    astrometry: new Map(pairs.map((p) => [p, { primary: astrometry(21.2), secondary: astrometry(21.2) }])),
    closestCompanion: new Map(),
    nssOutcomes: [],
  };
  const ix = indices({
    srcToAstrometry: astrometryMap([
      gaia5pRow({ sourceId: '1', parallaxMas: 21.29, parallaxErrorMas: 0.05, pmraMasyr: 0.0, pmdecMasyr: 0.0 }),
      gaia5pRow({ sourceId: '2', parallaxMas: 21.19, parallaxErrorMas: 0.05, pmraMasyr: 22.4, pmdecMasyr: 0.0 }),
      gaia5pRow({ sourceId: '3', parallaxMas: 21.25, parallaxErrorMas: 0.05, pmraMasyr: 1.0, pmdecMasyr: 0.0 }),
    ]),
  });
  return attachStage5(stage3, { decisions: new Map(pairs.map((p) => [p, { orbit: NO_ORBIT, candidates: [] }])) }, { readingsOf: () => ({ primary: null, secondary: null }), closerSides: () => {
    const at = { parallax: { parallaxMas: 21.2, parallaxErrorMas: 0.1 }, distPc: 1000 / 21.2, basis: 'sound' as const, pm: null, direction: { x: 1, y: 0, z: 0 } };
    return { primary: at, secondary: at };
  } }, {
    indices: ix, masses: new Map(pairs.map((p, i) => [p, masses[i]])), rejections: new Map(), wideBinaries: wideBinariesOf(),
  });
}

const side = (gaiaSourceId: string) => ({ gaiaSourceId, resolveVia: 'orb6_hip' as const });
const ac = decomposed(wdsPair({ wdsId: W, components: 'AC', rhoLast: 28.0 }), { primary: side('1'), secondary: side('2') });
const ab = decomposed(wdsPair({ wdsId: W, components: 'AB', rhoLast: 3.4 }), { primary: side('1'), secondary: side('3') });

describe('attachStage5', () => {
  it('budgets A\'s orbital PM from the system\'s tighter AB pair, and rejects the same Δpm without it', () => {
    expect(tagOf(run([ac, ab], [1.2, 1.6]).optical.get(ac)!.decider)).toBe('gaia_pair_kept');
    expect(tagOf(run([ac], [1.2]).optical.get(ac)!.decider)).toBe('gaia_pair_rejected');
  });

  it('tallies every tag, zeros included, and rates the rejections over every pair', () => {
    const tally = opticalTally(run([ac], [1.2]));
    expect(tally.gaia_pair_rejected).toBe(1);
    expect(tally.magnitude_kept).toBe(0);
    expect(Object.keys(tally)).toHaveLength(OPTICAL_VIA.length);
    expect(stage5Rates(tally).optical_rejected_rate).toEqual({ kind: 'rated', value: 1 });
  });

  it('logs the rejected rate as n/a when no pair was classified', () => {
    expect(stage5Report(run([], []))).toContain('optical rejected rate: n/a (0 / 0)');
  });

  it('logs the cascade, the rate, and no sample line when the separation gate dropped nothing', () => {
    expect(stage5Report(run([ac, ab], [1.2, 1.6]))).toEqual([
      expect.stringMatching(/^optical-pair cascade: curated_rejected=0, fitting_orbit_kept=0, .*gaia_pair_kept=2,/),
      'optical rejected rate: 0.0% (0 / 2)',
    ]);
  });
});
