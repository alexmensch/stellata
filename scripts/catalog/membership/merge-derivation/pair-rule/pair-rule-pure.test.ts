import { describe, expect, it } from 'vitest';

import type { SpineRow } from '../../../spine/inherited-spine-pure';
import type { LinkTables } from '../../../spine/association-audit-pure';
import type { PairDisposition } from '../../pair-review-dispositions-pure';
import type { WitnessVerdict } from '../../positional-witness/positional-witness-pure';
import { A, B, divergences, links, mergeLinks, noPosition, ON_B, row, SEPARATIONS } from '../merge-links-fixture';
import {
  applyEveryPairMove, applyPairRule, hipsForAdditions, pairEntries, pairOwner, pairRuleTycs, requestedTycHds, settlePairRule, simbadRefusedMoves,
} from './pair-rule-pure';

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

/** A binding derivation that ships each entry's own Gaia source, as `links` names it. */
const bindsOwn = (l: LinkTables) => (r: SpineRow): string | null => (r.tyc === '' ? null : l.sourceOf.tyc(r.tyc));

describe('applyPairRule', () => {
  it('moves a record onto the entry the HIP\'s Gaia source sits on, keeping its other cells', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100', hr: '7' })];
    const l = links({ [B]: 'S1' });
    const { rows, decided } = applyPairRule(kept, mergeLinks(l), bindsOwn(l), new Set(), new Map());
    expect(rows).toEqual([row({ tyc: B, hip: '10', hd: '100', hr: '7' })]);
    expect(decided).toEqual(new Map([[0, { kind: 'pair-moves', hip: 10, owner: B, witness: { by: 'gaia', sourceId: 'S1' }, onto: 'entry' }]]));
    expect(kept[0].tyc).toBe(A);
  });

  it('moves the HIP alone onto another spine record sitting on the owner entry', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' }), row({ tyc: B, hd: '200' })];
    const l = links({ [B]: 'S1' });
    const { rows, decided } = applyPairRule(kept, mergeLinks(l), bindsOwn(l), new Set(), new Map());
    expect(rows).toEqual([row({ tyc: A, hd: '100' }), row({ tyc: B, hip: '10', hd: '200' })]);
    expect(decided).toEqual(new Map([[0, { kind: 'pair-moves', hip: 10, owner: B, witness: { by: 'gaia', sourceId: 'S1' }, onto: 'record' }]]));
  });

  it('reports a moved HIP once, on the row it left, and no verdict on the record it moved onto', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' }), row({ tyc: B, hd: '200' })];
    const l = links({ [B]: 'S1' });
    const { rows, received } = applyPairRule(kept, mergeLinks(l), bindsOwn(l), new Set(), new Map());
    expect(received).toEqual(new Set([1]));
    const pairKinds = (i: number) => divergences(rows[i], mergeLinks(l, rows), undefined, received.has(i))
      .filter((d) => d.kind.startsWith('pair-'));
    expect(pairKinds(1)).toEqual([]);
    expect(divergences(rows[1], mergeLinks(l, rows)).map((d) => d.kind)).toContain('pair-confirmed');
  });

  it('refuses a move onto a spine record that already carries a HIP', () => {
    const kept = [row({ tyc: A, hip: '10' }), row({ tyc: B, hip: '11' })];
    const l = links({ [B]: 'S1' });
    expect(() => applyPairRule(kept, mergeLinks(l), bindsOwn(l), new Set(), new Map()))
      .toThrow(/HIP 10 moves onto 1-1-2, whose spine record carries HIP 11/);
  });

  it('leaves confirmed and queued pairs where the spine put them', () => {
    const kept = [row({ tyc: A, hip: '10' })];
    const confirmed = links({ [A]: 'S1' });
    expect(applyPairRule(kept, mergeLinks(confirmed), bindsOwn(confirmed), new Set(), new Map()).rows).toEqual(kept);
    const queued = links({}, null);
    expect(applyPairRule(kept, mergeLinks(queued), bindsOwn(queued), new Set(), new Map()).decided.size).toBe(0);
  });

  it('queues a move whose moved record the binding gates refuse the HIP\'s source, leaving the row as it was', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' })];
    const { rows, decided } = applyPairRule(kept, mergeLinks(links({ [B]: 'S1' })), () => null, new Set(), new Map());
    expect(rows).toEqual(kept);
    expect(decided).toEqual(new Map([[0, { kind: 'pair-review', hip: 10, entries: [A, B], reason: 'gate_refused' }]]));
    expect(divergences(kept[0], mergeLinks(links({ [B]: 'S1' })), decided.get(0)))
      .toContainEqual({ kind: 'pair-review', hip: 10, entries: [A, B], reason: 'gate_refused' });
  });

  it('moves a record onto the entry HIP2\'s position falls on, with no Gaia source for the gates to weigh', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' })];
    const { rows, decided } = applyPairRule(kept, mergeLinks(links({}, null), [], ON_B), () => null, new Set(), new Map());
    expect(rows).toEqual([row({ tyc: B, hip: '10', hd: '100' })]);
    expect(decided).toEqual(new Map([[0, {
      kind: 'pair-moves', hip: 10, owner: B, witness: { by: 'position', separations: SEPARATIONS }, onto: 'entry',
    }]]));
  });

  it('queues a position move SIMBAD refused', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' })];
    const m = mergeLinks(links({}, null), [], ON_B);
    const moved = applyPairRule(kept, m, () => null, new Set(), new Map());
    expect(simbadRefusedMoves(moved.rows, moved.decided, () => 100, () => [101])).toEqual(new Set([10]));
    expect(applyPairRule(kept, m, () => null, new Set([10]), new Map()).decided.get(0))
      .toEqual({ kind: 'pair-review', hip: 10, entries: [A, B], reason: 'simbad_refused' });
  });

  it('queues a move SIMBAD refused, leaving the row as it was; the gates are weighed first', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' })];
    const l = links({ [B]: 'S1' });
    const refused = new Set([10]);
    expect(applyPairRule(kept, mergeLinks(l), bindsOwn(l), refused, new Map())).toEqual({
      rows: kept,
      decided: new Map([[0, { kind: 'pair-review', hip: 10, entries: [A, B], reason: 'simbad_refused' }]]),
      received: new Set(),
      disposed: new Set(),
    });
    expect(applyPairRule(kept, mergeLinks(l), () => null, refused, new Map()).decided.get(0))
      .toEqual({ kind: 'pair-review', hip: 10, entries: [A, B], reason: 'gate_refused' });
  });
});

describe('applyPairRule with dispositions', () => {
  const dispose = (keepEntry: string, entries: string[] = [A, B]): ReadonlyMap<number, PairDisposition> => new Map([
    [10, { hip: 10, entries, keepEntry, basis: 'pair_component' as const, evidence: 'sep 0.2"' }],
  ]);
  const queued = links({}, null);

  it('puts a queued HIP on the entry its disposition keeps, as the authority', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' })];
    const { rows, decided } = applyPairRule(kept, mergeLinks(queued), () => null, new Set(), dispose(B));
    expect(rows).toEqual([row({ tyc: B, hip: '10', hd: '100' })]);
    const settled = { kind: 'pair-disposed', owner: 'unnamed', hip: 10, keep: B, basis: 'pair_component', onto: 'entry' };
    expect(decided).toEqual(new Map([[0, settled]]));
    expect(divergences(rows[0], mergeLinks(queued), decided.get(0))).toContainEqual(settled);
  });

  it('keeps the row where it is when the disposition names its own entry', () => {
    const kept = [row({ tyc: A, hip: '10' })];
    const { rows, decided } = applyPairRule(kept, mergeLinks(queued), () => null, new Set(), dispose(A));
    expect(rows).toEqual(kept);
    expect(decided.get(0)).toMatchObject({ kind: 'pair-disposed', onto: 'stays' });
  });

  it('settles a move the gates refused without weighing it again', () => {
    const kept = [row({ tyc: A, hip: '10' })];
    const { rows, decided } = applyPairRule(kept, mergeLinks(links({ [B]: 'S1' })), () => null, new Set(), dispose(B));
    expect(rows).toEqual([row({ tyc: B, hip: '10' })]);
    expect(decided.get(0)).toMatchObject({ kind: 'pair-disposed', owner: 'unnamed' });
  });

  it('moves the HIP onto another spine record\'s entry, which then reports no verdict of its own', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' }), row({ tyc: B, hd: '200' })];
    const { rows, decided, received } = applyPairRule(kept, mergeLinks(queued), () => null, new Set(), dispose(B));
    expect(rows).toEqual([row({ tyc: A, hd: '100' }), row({ tyc: B, hip: '10', hd: '200' })]);
    expect(decided.get(0)).toMatchObject({ kind: 'pair-disposed', onto: 'record' });
    expect(received).toEqual(new Set([1]));
  });

  const withIv25 = (hds: Record<string, number[]>): LinkTables => ({
    ...queued,
    tycHd: new Map(Object.entries(hds).map(([tyc, ns]) => [tyc, new Set(ns)])),
  });

  it('takes only the HIP off the record when IV/25 gives each entry an HD of its own, whatever HD the spine row carries', () => {
    for (const hd of ['200', '100', '']) {
      const kept = [row({ tyc: A, hip: '10', hd, hr: '8' })];
      const m = mergeLinks(withIv25({ [A]: [200], [B]: [100] }));
      const { rows, decided, received } = applyPairRule(kept, m, () => null, new Set(), dispose(B));
      expect(rows).toEqual([row({ tyc: A, hd, hr: '8' })]);
      expect(decided).toEqual(new Map([[0, { kind: 'pair-disposed', owner: 'unnamed', hip: 10, keep: B, basis: 'pair_component', onto: 'addition' }]]));
      expect(received).toEqual(new Set());
      expect(hipsForAdditions(decided)).toEqual(new Set([10]));
    }
  });

  it('moves the whole record where IV/25 gives either entry no HD, or both the same one', () => {
    for (const hds of [{ [B]: [100] }, { [A]: [200] }, { [A]: [100], [B]: [100] }] as Record<string, number[]>[]) {
      const { rows, decided } = applyPairRule(
        [row({ tyc: A, hip: '10', hd: '200' })], mergeLinks(withIv25(hds)), () => null, new Set(), dispose(B),
      );
      expect(rows).toEqual([row({ tyc: B, hip: '10', hd: '200' })]);
      expect(decided.get(0)).toMatchObject({ onto: 'entry' });
      expect(hipsForAdditions(decided)).toEqual(new Set());
    }
  });

  it('sends only the HIP where the rule would move the whole record onto a star with its own HD (36 Oph)', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100', gl: 'Gl 1A', proper: 'Name' })];
    const m = { ...mergeLinks(withIv25({ [A]: [200], [B]: [100] })), positionWitness: () => ON_B };
    expect(applyPairRule(kept, m, () => null, new Set(), new Map()).rows).toEqual([{ ...kept[0], tyc: B }]);
    const { rows, decided, disposed } = applyPairRule(kept, m, () => null, new Set(), dispose(B));
    expect(rows).toEqual([{ ...kept[0], hip: '' }]);
    expect(decided.get(0)).toMatchObject({ kind: 'pair-disposed', owner: 'named', onto: 'addition' });
    expect(hipsForAdditions(decided)).toEqual(new Set([10]));
    expect(disposed).toEqual(new Set([10]));
  });

  it('overrules an entry the rule names or confirms with the one the disposition keeps', () => {
    const kept = [row({ tyc: A, hip: '10' })];
    const moves = links({ [B]: 'S1' });
    expect(applyPairRule(kept, mergeLinks(moves), bindsOwn(moves), new Set(), dispose(A)).rows).toEqual(kept);
    const confirms = links({ [A]: 'S1' });
    expect(applyPairRule(kept, mergeLinks(confirms), bindsOwn(confirms), new Set(), dispose(B)).rows).toEqual([row({ tyc: B, hip: '10' })]);
  });

  it('refuses a disposition over a pair it no longer restates', () => {
    const kept = [row({ tyc: A, hip: '10' })];
    expect(() => applyPairRule(kept, mergeLinks(queued), () => null, new Set(), dispose(B, [A, '1-1-9'])))
      .toThrow('restates 1-1-1|1-1-9, but the pair is 1-1-1|1-1-2');
  });

  it('applies a disposition over every arrangement the request covers', () => {
    const kept = [row({ tyc: A, hip: '10' })];
    expect(applyEveryPairMove(kept, mergeLinks(links({ [B]: 'S1' })), dispose(A))).toEqual(kept);
    expect(() => applyEveryPairMove(kept, mergeLinks(links({ [A]: 'S1' })), dispose(A)))
      .toThrow(/change nothing the pair rule does: 10$/);
  });
});

describe('settlePairRule', () => {
  const dispose = (keepEntry: string): ReadonlyMap<number, PairDisposition> => new Map([
    [10, { hip: 10, entries: [A, B], keepEntry, basis: 'pair_component' as const, evidence: 'sep 0.2"' }],
  ]);
  const shipsOwnHd = ({ rows }: { rows: readonly SpineRow[] }) => ({ value: rows, shippedHd: (i: number) => Number(rows[i].hd) });
  const named = (hds: Record<string, number[]>) => (tyc: string): readonly number[] => hds[tyc] ?? [];
  const kept = [row({ tyc: A, hip: '10', hd: '100' })];

  it('queues a move SIMBAD refuses on a later pass, and stops when no move is refused', () => {
    const l = links({ [B]: 'S1' });
    const settled = settlePairRule(kept, mergeLinks(l), bindsOwn(l), new Map(), named({ [B]: [101] }), shipsOwnHd);
    expect(settled.value).toEqual(kept);
    expect(settled.decided.get(0)).toEqual({ kind: 'pair-review', hip: 10, entries: [A, B], reason: 'simbad_refused' });
  });

  it('applies a disposition of a SIMBAD-refused HIP, which only the later pass queues', () => {
    const l = links({ [B]: 'S1' });
    const settled = settlePairRule(kept, mergeLinks(l), bindsOwn(l), dispose(A), named({ [B]: [101] }), shipsOwnHd);
    expect(settled.rows).toEqual(kept);
    expect(settled.decided.get(0)).toEqual({ kind: 'pair-disposed', owner: 'named', hip: 10, keep: A, basis: 'pair_component', onto: 'stays' });
  });

  it('refuses a disposition that reaches what the settled rule already does', () => {
    const moved = links({ [B]: 'S1' });
    expect(() => settlePairRule(kept, mergeLinks(moved), bindsOwn(moved), dispose(B), named({}), shipsOwnHd))
      .toThrow(/change nothing the pair rule does: 10$/);
    const confirmed = links({ [A]: 'S1' });
    expect(() => settlePairRule(kept, mergeLinks(confirmed), bindsOwn(confirmed), dispose(A), named({}), shipsOwnHd))
      .toThrow(/change nothing the pair rule does: 10$/);
  });
});

describe('simbadRefusedMoves', () => {
  const tycHds = (named: Record<string, number[]>) => (tyc: string): readonly number[] => named[tyc] ?? [];

  it('refuses a move whose record ships an HD SIMBAD does not name its new entry by', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' })];
    const l = links({ [B]: 'S1' });
    const { rows, decided } = applyPairRule(kept, mergeLinks(l), bindsOwn(l), new Set(), new Map());
    const refusedWhen = (hd: number | null, named: Record<string, number[]>) => (
      simbadRefusedMoves(rows, decided, () => hd, tycHds(named))
    );
    expect(refusedWhen(100, { [B]: [101] })).toEqual(new Set([10]));
    expect(refusedWhen(100, { [B]: [100, 101] })).toEqual(new Set());
    expect(refusedWhen(100, {})).toEqual(new Set());
    expect(refusedWhen(null, { [B]: [101] })).toEqual(new Set());
  });

  it('reads the HD of the record the HIP moved onto', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' }), row({ tyc: B, hd: '200' })];
    const l = links({ [B]: 'S1' });
    const { rows, decided } = applyPairRule(kept, mergeLinks(l), bindsOwn(l), new Set(), new Map());
    const shipped = (i: number) => Number(rows[i].hd);
    expect(simbadRefusedMoves(rows, decided, shipped, tycHds({ [B]: [200] }))).toEqual(new Set());
    expect(simbadRefusedMoves(rows, decided, shipped, tycHds({ [B]: [100] }))).toEqual(new Set([10]));
  });
});

describe('requestedTycHds', () => {
  const pull = new Map([[A, { hdIdents: ['100', '100A', '101B'], simbadOid: 1, mainId: null }]]);
  const read = requestedTycHds(pull, [A, B]);

  it('names a requested entry\'s HDs, and none where SIMBAD names none', () => {
    expect(read(A)).toEqual([100, 101]);
    expect(read(B)).toEqual([]);
  });

  it('refuses an entry the pull was not asked for', () => {
    expect(() => read('9-9-9')).toThrow(/9-9-9 is neither an IV\/25 entry nor a pair's/);
  });
});

describe('pairEntries', () => {
  it('lists every entry whose HIP Tycho-2 gives to another entry too', () => {
    const tycho2 = new Map([[A, { hip: 10 }], [B, { hip: 10 }], ['2-2-2', { hip: 20 }], ['3-3-3', { hip: null }]]);
    expect(pairEntries(tycho2)).toEqual([A, B]);
  });
});

describe('pairRuleTycs', () => {
  it('is IV/25 and every pair entry, the set the build and the pull share', () => {
    const tycho2 = new Map([[A, { hip: 10 }], [B, { hip: 10 }], ['2-2-2', { hip: 20 }]]);
    expect(pairRuleTycs(['7-7-7'], tycho2)).toEqual(['7-7-7', A, B]);
  });
});

describe('applyEveryPairMove', () => {
  it('applies a move whatever the binding gates would make of it', () => {
    const kept = [row({ tyc: A, hip: '10', hd: '100' }), row({ tyc: '2-2-2', hip: '20' })];
    expect(applyEveryPairMove(kept, mergeLinks(links({ [B]: 'S1' })), new Map())).toEqual([
      row({ tyc: B, hip: '10', hd: '100' }), row({ tyc: '2-2-2', hip: '20' }),
    ]);
  });
});
