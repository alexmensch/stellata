import { describe, expect, it } from 'vitest';

import { judged } from '../optical/evidence-fixture';
import { keeps, type OpticalVia } from '../optical/witnesses-pure';
import { placementLineageRows } from './placement-lineage-pure';
import { system, type FixtureStar } from './placement-fixture';
import { placeSystems } from './place-systems-pure';

function rows(pairs: Readonly<Record<string, OpticalVia>>, stars: Readonly<Record<string, FixtureStar>>) {
  const s = system(Object.keys(pairs), stars);
  const optical = new Map(s.pairs.map((p) => [p, judged(pairs[p.pair.components])]));
  const placement = placeSystems(s.systems, (p) => keeps(optical.get(p)!));
  return [...placementLineageRows({ astrometry: s.stage3, optical: { optical }, placement })]
    .map((r) => [r.key.replace('multiples:PX-1-', ''), r.role, r.code.replace('system-placement.', ''), r.params, r.evidence.length]);
}

describe('placementLineageRows', () => {
  it('writes a group\'s distance with the rows it averages, and each parallax left out beside it', () => {
    expect(rows({ AB: 'motion_kept', AC: 'motion_kept' }, { A: { mas: 10, error: 0.1 }, B: { mas: 10, error: 0.1 }, C: { mas: 20, error: 0.2 } })).toEqual([
      ['AB/A', 'outcome', 'placed', '{"components":"A B C","mas":"10.0000","error_mas":"0.0707","pc":"100.0000","pc_via":"inversion"}', 2],
      ['AC/C', 'refused', 'left-out', '{"mas":"20.0000","error_mas":"0.2000","group_mas":"10.0000","group_error_mas":"0.0707"}', 1],
    ]);
  });

  it('cites the posterior a group resting on one Gaia parallax is drawn at', () => {
    expect(rows({ AB: 'motion_kept' }, { A: { mas: 10, error: 0.1, posteriorPc: 98 } })).toEqual([
      ['AB/A', 'outcome', 'placed', '{"components":"A B","mas":"10.0000","error_mas":"0.1000","pc":"98.0000","pc_via":"bailer_jones"}', 2],
    ]);
  });

  it('names a group with no distance and why', () => {
    expect(rows({ AB: 'motion_kept' }, { B: { mas: 10 } })).toEqual([['AB/A', 'outcome', 'unplaced.primary-unmeasured', '{"components":"A B"}', 0]]);
    expect(rows({ AB: 'motion_kept' }, {})).toEqual([['AB/A', 'outcome', 'unplaced.nothing-measured', '{"components":"A B"}', 0]]);
  });

  it('names a member no parallax and no witness but the last checks', () => {
    const codes = (via: OpticalVia) => rows({ AB: via, AC: 'motion_kept' }, { A: { mas: 10 } }).filter((r) => r[2] === 'unconfirmed').map((r) => r[0]);
    expect(codes('magnitude_kept')).toEqual(['AB/B']);
    expect(codes('motion_kept')).toEqual([]);
    expect(codes('magnitude_rejected')).toEqual([]);
  });
});
