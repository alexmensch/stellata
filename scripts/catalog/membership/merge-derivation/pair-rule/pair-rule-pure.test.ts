import { describe, expect, it } from 'vitest';

import type { LinkTables } from '../../../spine/association-audit-pure';
import type { WitnessVerdict } from '../../positional-witness/positional-witness-pure';
import { A, B, links, noPosition, ON_B, SEPARATIONS } from '../merge-links-fixture';
import { pairOwner, pairRuleTycs } from './pair-rule-pure';

describe('pairOwner', () => {
  const owner = (l: LinkTables, position: (hip: number, entries: readonly string[]) => WitnessVerdict | null = noPosition) => (
    pairOwner(10, [A, B], { links: l, positionWitness: position })
  );

  it('names the entry whose Gaia neighbour is the HIP\'s', () => {
    expect(owner(links({ [A]: 'S0', [B]: 'S1' }))).toEqual({ owner: B, witness: { by: 'gaia', sourceId: 'S1' } });
  });

  it('names no owner without a HIP source, a matching entry, or with two', () => {
    expect(owner(links({ [A]: 'S1' }, null))).toEqual({ reason: 'unwitnessed', position: { kind: 'no-hip2-position' } });
    expect(owner(links({ [A]: 'S0' }))).toEqual({ reason: 'no_entry_matches' });
    expect(owner(links({ [A]: 'S1', [B]: 'S1' }))).toEqual({ reason: 'several_match' });
  });

  it('takes HIP2\'s position on one entry over Gaia\'s cross-matches', () => {
    const byPosition = { owner: B, witness: { by: 'position', separations: SEPARATIONS } };
    expect(owner(links({}, null), () => ON_B)).toEqual(byPosition);
    expect(owner(links({ [A]: 'S0' }), () => ON_B)).toEqual(byPosition);
    expect(owner(links({ [A]: 'S1', [B]: 'S0' }), () => ON_B)).toEqual(byPosition);
  });

  it('asks Gaia where HIP2\'s position names no single entry', () => {
    const several = { kind: 'several', tycs: [A, B], separations: SEPARATIONS } as const;
    expect(owner(links({ [A]: 'S1' }), () => several)).toEqual({ owner: A, witness: { by: 'gaia', sourceId: 'S1' } });
  });

  it('names no owner where HIP2\'s position falls on no entry, on both, or HIP2 has none', () => {
    const none = { kind: 'none', separations: SEPARATIONS } as const;
    const several = { kind: 'several', tycs: [A, B], separations: SEPARATIONS } as const;
    expect(owner(links({}, null), () => none)).toEqual({ reason: 'unwitnessed', position: none });
    expect(owner(links({}, null), () => several)).toEqual({ reason: 'unwitnessed', position: several });
    expect(owner(links({}, null))).toEqual({ reason: 'unwitnessed', position: { kind: 'no-hip2-position' } });
  });
});

describe('pairRuleTycs', () => {
  it('is IV/25 and every pair entry, the set the build and the pull share', () => {
    const tycho2 = new Map([[A, { hip: 10 }], [B, { hip: 10 }], ['2-2-2', { hip: 20 }]]);
    expect(pairRuleTycs(['7-7-7'], tycho2)).toEqual(['7-7-7', A, B]);
  });
});
