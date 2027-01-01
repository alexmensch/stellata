import { describe, expect, it } from 'vitest';

import type { CellDisposition } from '../merge-derivation/cell-dispositions-pure';
import type { HipPlacement } from './hip-placement-pure';
import { requireRulingsHold, staleRulings, type RulingContext, type SeedLabels } from './ruling-checks-pure';

const seed = (tyc: string | null, hip: number | null, hds: number[], gl: string | null = null): SeedLabels =>
  ({ place: { tyc, hip }, hds, gl: gl === null ? null : { gl, by: 'v70a-hd' } });

/** 1-1-1 / HIP 10: IV/25 prints HD 100, the HIP's own is HD 101. 2-2-2: IV/25 prints HD 200. HIP 30: no entry. */
const context = (over: Partial<RulingContext> = {}): RulingContext => ({
  placed: new Map<number, HipPlacement>([[10, { kind: 'sole', entry: '1-1-1' }], [40, { kind: 'ruled', entry: '2-2-2' }]]),
  links: { tycHd: new Map([['1-1-1', new Set([100])], ['2-2-2', new Set([200])]]), hipHd: new Map([[10, new Set([101])]]) },
  ruled: [seed('1-1-1', 10, [101], 'GJ 2'), seed('2-2-2', null, [], 'GJ 1'), seed(null, 30, [], 'GJ 3')],
  unruled: [seed('1-1-1', 10, [100], 'GJ 1'), seed('2-2-2', null, [200]), seed(null, 30, [])],
  ...over,
});
const row = (rest: object): CellDisposition => ({ evidence: 'x', ...rest }) as unknown as CellDisposition;
const DIFFERS = { tyc: '1-1-1', divergence: 'differs', cell: 'hd', from: 'tyc', ships: '101', derived: ['100'], basis: 'issuer_record' };
const MOVE = { tyc: '1-1-1', divergence: 'derived_only', cell: 'hd', value: '100', basis: 'issuer_record', move: { leaves: '2-2-2' } };
const UNDECIDED = { tyc: '2-2-2', divergence: 'derived_only', cell: 'hd', value: '200', basis: 'undecided' };
const GJ_MOVE = { tyc: '1-1-1', divergence: 'unlinked', cell: 'gl', ships: 'GJ 1', basis: 'other_star', onto: '2-2-2' };
const GJ_ON_HIP = { tyc: null, hip: 30, divergence: 'unlinked', cell: 'gl', ships: 'GJ 3', basis: 'blend' };
const BLEND = { tyc: '2-2-2', divergence: 'unlinked', cell: 'hip', ships: '40', basis: 'blend' };
const stale = (rest: object, over: Partial<RulingContext> = {}) => staleRulings([row(rest)], context(over));

describe('staleRulings', () => {
  it('passes every kind of ruling that rests on what is printed and changes a record', () => {
    expect(staleRulings([DIFFERS, MOVE, UNDECIDED, GJ_MOVE, GJ_ON_HIP, BLEND].map(row), context())).toEqual([]);
  });

  it('refuses a differs ruling taken over another value, or shipping one neither catalogue prints', () => {
    expect(stale({ ...DIFFERS, derived: ['999'] })[0]).toMatch(/^1-1-1 hd 101: .*over HD 999, but its tyc link now reads 100/);
    expect(stale({ ...DIFFERS, ships: '102' })[0]).toMatch(/neither catalogue gives it HD 102/);
  });

  it('refuses a move whose number IV/25 no longer prints on the entry, or that leaves no record', () => {
    expect(stale({ ...MOVE, value: '300' })[0]).toMatch(/IV\/25 does not give the entry HD 300/);
    expect(stale({ ...MOVE, move: { leaves: '9-9-9' } })[0]).toMatch(/no roster record is seeded on 9-9-9/);
  });

  it('refuses a ruling that changes nothing, but an undecided differs one', () => {
    const { ruled } = context();
    const unchanged = [DIFFERS, MOVE, UNDECIDED, GJ_MOVE, GJ_ON_HIP].flatMap((d) => stale(d, { unruled: ruled }));
    expect(unchanged).toHaveLength(5);
    expect(unchanged.every((m) => m.endsWith('it changes nothing'))).toBe(true);
    expect(stale({ ...DIFFERS, basis: 'undecided' }, { unruled: ruled })).toEqual([]);
    expect(stale({ ...BLEND, ships: '10' })[0]).toMatch(/changes nothing/);
  });

  it('refuses a ruling on a place no record is seeded at, by name', () => {
    expect(stale({ ...GJ_ON_HIP, hip: 31 })).toEqual(['HIP 31 gl GJ 3: no roster record is seeded there']);
    expect(() => requireRulingsHold([row({ ...DIFFERS, tyc: '9-9-9' })], context())).toThrow(/9-9-9 hd 101: no roster record/);
  });
});
