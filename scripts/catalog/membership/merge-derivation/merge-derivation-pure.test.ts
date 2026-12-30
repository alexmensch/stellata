import { describe, expect, it } from 'vitest';

import { SPINE_COLUMNS, type SpineRow } from '../../spine/inherited-spine-pure';
import type { LinkTables } from '../../spine/association-audit-pure';
import {
  applyEveryPairMove, applyPairRule, hdToHr, hipsForAdditions, derivedOnlyDivergences, mergeDivergences, pairEntries, pairOwner, pairRuleTycs, renumberedDivergences, requestedTycHds, settlePairRule, shippedHolders, simbadRefusedMoves, derivedLabelEdits, applyLabelEdits,
  type MergeDivergence, type MergeLinks, type PairDecision, type ShippedCells, type HolderCells,
} from './merge-derivation-pure';
import type { PairDisposition } from '../pair-review-dispositions-pure';
import type { WitnessVerdict } from '../positional-witness/positional-witness-pure';
import { skyPositionAtEpoch } from '../../../../src/astro-core/equatorial-basis';
import { TYCHO2_MEAN_EPOCH } from '../../measured-position/source-positions-pure';
import { tycho2Row } from '../../tycho2-fixture';
import { DiffersDispositions, type DiffersDisposition } from './differs-dispositions-pure';

function row(cells: Partial<SpineRow>): SpineRow {
  const out = {} as SpineRow;
  for (const c of SPINE_COLUMNS) out[c] = cells[c] ?? '';
  return out;
}

const A = '1-1-1';
const B = '1-1-2';

function links(tycSources: Record<string, string>, hipSource: string | null = 'S1'): LinkTables {
  return {
    tycHd: new Map([[B, new Set([100])], ['2-2-2', new Set([300])]]),
    tycHip: new Map([[A, 10], [B, 10], ['2-2-2', 20]]),
    hipHd: new Map([[10, new Set([100])]]),
    hrHd: new Map([[7, 100]]),
    glHip: () => null,
    glHd: () => null,
    sourceOf: {
      tyc: (tyc) => tycSources[tyc] ?? null,
      hip: (hip) => (hip === 10 ? hipSource : null),
      gl: () => null,
    },
    simbad: () => undefined,
  };
}

const SEPARATIONS = [{ tyc: B, separationArcsec: 0.01 }, { tyc: A, separationArcsec: 2.8 }];
const ON_B: WitnessVerdict = { kind: 'match', tyc: B, separations: SEPARATIONS };
const noPosition = (): WitnessVerdict | null => null;

function mergeLinks(l: LinkTables, spine: readonly SpineRow[] = [], position: WitnessVerdict | null = null): MergeLinks {
  return {
    links: l,
    positionWitness: () => position,
    hipEntries: new Map([[10, [A, B]], [20, ['2-2-2']]]),
    hdHr: new Map([[100, 7], [300, 9]]),
    cns5ByHip: new Map([[20, [{ gl: 'GJ 1234', sourceId: null }]]]),
    v70aByHd: new Map([[300, ['GJ 1234']]]),
    cns5BySource: new Map(),
    holders: shippedHolders(spine.map(shippedAsIs)),
    closePairWitnesses: { iv25Hds: () => undefined, simbadTycHd: new Map(), simbadObjectOf: () => undefined },
    differsDispositions: new DiffersDispositions(),
    positional: { v70a: () => null, tycho2: () => undefined },
  };
}

const num = (cell: string): number | null => (cell === '' ? null : Number(cell));

/** The row shipped with the labels it carries, as when the label merge moves none. */
function shippedAsIs(r: SpineRow): HolderCells {
  return {
    tyc: r.tyc === '' ? null : r.tyc, hip: num(r.hip), hd: num(r.hd), hr: num(r.hr),
    gl: r.gl === '' ? null : r.gl, hdAlt: [], hrAlt: [], gaiaSourceId: r.gaia_source_id === '' ? null : r.gaia_source_id,
    originKey: `spine:${r.tyc}`,
  };
}

function divergences(
  r: SpineRow, m: MergeLinks, decided?: PairDecision, received = false, shipped = shippedAsIs(r),
): MergeDivergence[] {
  return mergeDivergences(r, shipped, derivedOnlyDivergences(r, shipped, m), m, decided, received);
}

describe('hdToHr', () => {
  it('refuses an HD V/50 gives to two HRs', () => {
    expect(hdToHr(new Map([[7, 100], [8, 200]]))).toEqual(new Map([[100, 7], [200, 8]]));
    expect(() => hdToHr(new Map([[7, 100], [8, 100]]))).toThrow(/HD 100 to both HR 7 and HR 8/);
  });
});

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

describe('mergeDivergences', () => {
  it('confirms a spine entry the HIP\'s Gaia source sits on', () => {
    const d = divergences(row({ tyc: A, hip: '10', hd: '100', hr: '7' }), mergeLinks(links({ [A]: 'S1' })));
    expect(d).toEqual([{ kind: 'pair-confirmed', hip: 10, owner: A, witness: { by: 'gaia', sourceId: 'S1' } }]);
  });

  it('refuses a row the pair rule would still move', () => {
    expect(() => divergences(row({ tyc: A, hip: '10', hd: '100', hr: '7' }), mergeLinks(links({ [B]: 'S1' }))))
      .toThrow(/pair rule not applied: HIP 10 still on Tycho-2 entry 1-1-1/);
  });

  it('reports the move applied to the row in place of its confirmation', () => {
    const move = { kind: 'pair-moves', hip: 10, owner: B, witness: { by: 'gaia', sourceId: 'S1' }, onto: 'entry' } as const;
    const d = divergences(row({ tyc: B, hip: '10', hd: '100', hr: '7' }), mergeLinks(links({ [B]: 'S1' })), move);
    expect(d).toEqual([move]);
  });

  it('queues the pair for review when Gaia names no owner', () => {
    const d = divergences(row({ tyc: A, hip: '10', hd: '100', hr: '7' }), mergeLinks(links({}, null)));
    expect(d).toEqual([{ kind: 'pair-review', hip: 10, entries: [A, B], reason: 'unwitnessed', position: { kind: 'no-hip2-position' } }]);
  });

  it('derives a shared HIP onto a HIP-less spine entry only when the pair rule names it', () => {
    const owned = divergences(row({ tyc: B }), mergeLinks(links({ [B]: 'S1' })));
    expect(owned).toContainEqual({ kind: 'derived-only', cell: 'hip', value: '10', verdict: { queued: 'no-rule', held: false } });
    const other = divergences(row({ tyc: A }), mergeLinks(links({ [B]: 'S1' })));
    expect(other.filter((x) => x.kind === 'derived-only' && x.cell === 'hip')).toEqual([]);
  });

  it('reports each empty cell a primary fills, marking a value another spine row holds', () => {
    const spine = [row({ tyc: '9-9-9', hr: '9' })];
    const d = divergences(row({ tyc: '2-2-2' }), mergeLinks(links({}), spine));
    expect(d).toEqual([
      { kind: 'derived-only', cell: 'hip', value: '20', verdict: { queued: 'no-rule', held: false } },
      { kind: 'derived-only', cell: 'hd', value: '300', verdict: { queued: 'close-pair-unanswered', held: false } },
      { kind: 'derived-only', cell: 'hr', value: '9', verdict: { queued: 'no-rule', held: true } },
      { kind: 'derived-only', cell: 'gl', value: 'GJ 1234', verdict: { queued: 'no-rule', held: false } },
    ]);
  });

  describe('settles a derived-only GJ by CNS5\'s row for the record\'s own source', () => {
    const own = row({ tyc: '2-2-2', gaia_source_id: 'S2' });
    const holder = row({ tyc: '9-9-9', gl: 'GJ 1234', gaia_source_id: 'S9' });
    const other = row({ tyc: '8-8-8', gl: 'Gl 1234', gaia_source_id: 'S8' });
    const gl = (spine: readonly SpineRow[], cns5: Record<string, string>, shipped = shippedAsIs(own)) => divergences(
      own, { ...mergeLinks(links({}), spine), cns5BySource: new Map(Object.entries(cns5).map(([k, v]) => [k, [v]])) },
      undefined, false, shipped,
    ).flatMap((d) => (d.kind === 'derived-only' && d.cell === 'gl' ? [d.verdict] : []));

    it('as shipped where the record already answers to it', () => {
      expect(gl([], {}, { ...shippedAsIs(own), gl: 'GJ 1234' })).toEqual([{ settled: 'shipped' }]);
    });
    it('fills it where no other record ships it and CNS5 names the record', () => {
      expect(gl([], { S2: 'GJ 1234' })).toEqual([{ fills: 'cns5-source' }]);
      expect(gl([], {})).toEqual([{ queued: 'no-rule', held: false }]);
    });
    it('leaves it on the record that ships it where CNS5 names that record, in either GJ form', () => {
      expect(gl([holder], { S9: 'GJ 1234' })).toEqual([{ holder: 'cns5-source' }]);
      expect(gl([other], { S8: 'GJ 1234' })).toEqual([{ holder: 'cns5-source' }]);
    });
    it('moves it where CNS5 names this record and not the holder', () => {
      expect(gl([holder], { S2: 'GJ 1234' })).toEqual([{ moves: 'cns5-source', from: 'spine:9-9-9' }]);
    });
    it('queues it where CNS5 names both records, neither, or two records ship it', () => {
      expect(gl([holder], { S2: 'GJ 1234', S9: 'GJ 1234' })).toEqual([{ queued: 'both-confirmed', held: true }]);
      expect(gl([holder], {})).toEqual([{ queued: 'no-rule', held: true }]);
      expect(gl([holder, other], { S2: 'GJ 1234' })).toEqual([{ queued: 'several-holders', held: true }]);
    });
    it('queues it where CNS5 names the record but its one GJ cell already ships another', () => {
      expect(gl([], { S2: 'GJ 1234' }, { ...shippedAsIs(own), gl: 'GJ 99' })).toEqual([{ queued: 'ships-other', held: false }]);
    });
  });

  describe('settles a GJ by the row CNS5 prints against the record\'s HIP', () => {
    const A_ROW = { gl: 'GJ 1A', sourceId: null };
    const B_ROW = { gl: 'GJ 1B', sourceId: 'SB' };
    const own = row({ tyc: '2-2-2', hip: '20', gaia_source_id: 'S2' });
    const linked = (rows: { gl: string; sourceId: string | null }[], bySource: Record<string, string> = {}, spine: readonly SpineRow[] = []): MergeLinks => ({
      ...mergeLinks(links({}), spine), cns5ByHip: new Map([[20, rows]]), cns5BySource: new Map(Object.entries(bySource).map(([k, v]) => [k, [v]])),
      v70aByHd: new Map(),
    });
    const verdicts = (m: MergeLinks) => divergences(own, m).flatMap((d) => (d.kind === 'derived-only' && d.cell === 'gl' ? [d.verdict] : []));

    it('takes the one row with no Gaia source, and gives a row with another source\'s to that star', () => {
      expect(verdicts(linked([A_ROW, B_ROW]))).toEqual([{ fills: 'cns5-hip' }, { refused: 'cns5-other-star' }]);
    });
    it('takes the HIP\'s only row whatever source it carries', () => {
      expect(verdicts(linked([B_ROW]))).toEqual([{ fills: 'cns5-hip' }]);
    });
    it('takes neither of two rows with other sources, nor of two with none', () => {
      const queued = { queued: 'no-rule', held: false };
      expect(verdicts(linked([{ gl: 'GJ 1A', sourceId: 'SA' }, B_ROW]))).toEqual([queued, queued]);
      expect(verdicts(linked([A_ROW, { gl: 'GJ 1C', sourceId: null }]))).toEqual([queued, queued]);
    });
    it('puts the record\'s own source\'s row first, so the HIP\'s other rows are other stars\'', () => {
      expect(verdicts(linked([A_ROW], { S2: 'GJ 1B' }))).toEqual([{ refused: 'cns5-other-star' }]);
    });
    it('moves the GJ off a record CNS5 does not name, and leaves it on one it does', () => {
      const holder = row({ tyc: '9-9-9', gl: 'GJ 1A', gaia_source_id: 'S9' });
      expect(verdicts(linked([A_ROW], {}, [holder]))).toEqual([{ moves: 'cns5-hip', from: 'spine:9-9-9' }]);
      expect(verdicts(linked([A_ROW], { S9: 'GJ 1A' }, [holder]))).toEqual([{ queued: 'both-confirmed', held: true }]);
    });

    describe('renumbers a GJ the record ships', () => {
      const renumbered = (gl: string, m: MergeLinks, shipped: Partial<HolderCells> = {}) => {
        const r = { ...own, gl };
        return renumberedDivergences(r, { ...shippedAsIs(r), ...shipped }, m);
      };
      it('where CNS5\'s row for the HIP names another number or component', () => {
        const to = (ships: string) => [{ kind: 'renumbered', cell: 'gl', ships, value: 'GJ 1A', rule: 'cns5-hip' }];
        expect(renumbered('Gl 806.1A', linked([A_ROW, B_ROW]))).toEqual(to('Gl 806.1A'));
        expect(renumbered('GJ 1B', linked([A_ROW, B_ROW]))).toEqual(to('GJ 1B'));
      });
      it('but not where the number agrees, the record\'s own source has a row, or another record ships the new one', () => {
        expect(renumbered('Gl 1', linked([A_ROW]))).toEqual([]);
        expect(renumbered('Gl 5', linked([A_ROW], { S2: 'GJ 5' }))).toEqual([]);
        expect(renumbered('Gl 5', linked([A_ROW], {}, [row({ tyc: '9-9-9', gl: 'GJ 1A' })]))).toEqual([]);
        expect(renumbered('Gl 5', linked([A_ROW]), { gl: null })).toEqual([]);
      });
    });
  });

  describe('settles a derived-only HR by V/50\'s pairing with the record\'s shipped HD', () => {
    const own = row({ tyc: '2-2-2' });
    const hr = (spine: readonly SpineRow[]) => divergences(
      own, mergeLinks(links({}), spine), undefined, false, { ...shippedAsIs(own), hd: 300 },
    ).flatMap((d) => (d.kind === 'derived-only' && d.cell === 'hr' ? [d.verdict] : []));

    it('fills it where no other record ships it', () => {
      expect(hr([])).toEqual([{ fills: 'v50-pair' }]);
    });
    it('moves it off a record V/50 does not pair it with', () => {
      expect(hr([row({ tyc: '9-9-9', hr: '9' })])).toEqual([{ moves: 'v50-pair', from: 'spine:9-9-9' }]);
    });
  });

  it('fills an HD both of the record\'s TYC witnesses name, and never moves one off another record', () => {
    const own = row({ tyc: '2-2-2', gaia_source_id: 'S2' });
    const closePairWitnesses = {
      iv25Hds: () => new Set([300]),
      simbadTycHd: new Map([['2-2-2', { hdIdents: ['300'], simbadOid: 1, mainId: null }]]),
      simbadObjectOf: () => undefined,
    };
    const hd = (spine: readonly SpineRow[]) => divergences(own, { ...mergeLinks(links({}), spine), closePairWitnesses })
      .flatMap((x) => (x.kind === 'derived-only' && x.cell === 'hd' ? [x.verdict] : []));
    expect(hd([])).toEqual([{ fills: 'close-pair-uncontested' }]);
    expect(hd([row({ tyc: '9-9-9', hip: '90', hd: '300' })])).toEqual([{ queued: 'close-pair-held', held: true }]);
  });

  it('leaves a derived-only HD on a holder its own TYC witnesses name, and queues one the rule refuses', () => {
    const own = row({ tyc: '2-2-2', gaia_source_id: 'S2' });
    const answered = (tycs: readonly string[], hd = '300') =>
      new Map(tycs.map((tyc) => [tyc, { hdIdents: [hd], simbadOid: 1, mainId: null }]));
    const hd = (spine: readonly SpineRow[], closePairWitnesses: MergeLinks['closePairWitnesses']) =>
      divergences(own, { ...mergeLinks(links({}), spine), closePairWitnesses })
        .flatMap((x) => (x.kind === 'derived-only' && x.cell === 'hd' ? [x.verdict] : []));
    const holder = row({ tyc: '9-9-9', hd: '300' });
    expect(hd([holder], { iv25Hds: () => new Set([300]), simbadTycHd: answered(['9-9-9']), simbadObjectOf: () => undefined }))
      .toEqual([{ holder: 'close-pair-uncontested' }]);
    expect(hd([], { iv25Hds: () => new Set([301]), simbadTycHd: answered(['2-2-2'], '301'), simbadObjectOf: () => 2 }))
      .toEqual([{ queued: 'close-pair-refuse', held: false }]);
  });

  describe('derivedLabelEdits', () => {
    const record = (originKey: string, cells: Partial<ShippedCells>) => ({
      tyc: null, hip: null, hd: null, hdAlt: [], hr: null, hrAlt: [], gl: null, gaiaSourceId: null, originKey, ...cells,
    });
    const derivedOnly = (cell: 'hd' | 'hr' | 'gl', value: string, verdict: unknown) =>
      ({ kind: 'derived-only', cell, value, verdict }) as MergeDivergence;

    it('puts a fill on its record and a move on its record, off the one it leaves', () => {
      const edits = derivedLabelEdits([
        { key: 'a', divergence: derivedOnly('hd', '300', { fills: 'close-pair-uncontested' }) },
        { key: 'b', divergence: derivedOnly('gl', 'GJ 854', { moves: 'cns5-source', from: 'c' }) },
        { key: 'd', divergence: derivedOnly('hr', '9', { moves: 'v50-pair', from: 'e' }) },
        { key: 'a', divergence: derivedOnly('gl', 'GJ 1', { queued: 'no-rule', held: false }) },
      ], [record('a', {}), record('b', {}), record('c', { gl: 'Gl 854' }), record('d', {}), record('e', { hr: 9, hrAlt: [10] })]);
      expect(Object.fromEntries(edits)).toEqual({
        a: [{ cell: 'hd', change: 'add', value: '300' }],
        b: [{ cell: 'gl', change: 'add', value: 'GJ 854' }],
        c: [{ cell: 'gl', change: 'remove', value: 'GJ 854' }],
        d: [{ cell: 'hr', change: 'add', value: '9' }],
        e: [{ cell: 'hr', change: 'remove', value: '9' }],
      });
      expect(applyLabelEdits(record('e', { hr: 9, hrAlt: [10] }), edits.get('e')!, 'e')).toMatchObject({ hr: 10, hrAlt: [] });
    });

    it('replaces a renumbered GJ', () => {
      const edits = derivedLabelEdits(
        [{ key: 'a', divergence: { kind: 'renumbered', cell: 'gl', ships: 'Gl 508.1', value: 'GJ 9441', rule: 'cns5-hip' } }], [record('a', { gl: 'Gl 508.1' })],
      );
      expect(applyLabelEdits(record('a', { gl: 'Gl 508.1' }), edits.get('a')!, 'a').gl).toBe('GJ 9441');
    });

    it('changes only the edited cell, so a label attestation will drop is still there for it to drop', () => {
      const merged = record('a', { hd: 5, hdAlt: [6], hr: 7 });
      expect(applyLabelEdits(merged, [{ cell: 'gl', change: 'add', value: 'GJ 1' }], 'a'))
        .toEqual({ ...merged, gl: 'GJ 1' });
    });

    it('refuses a fill into a filled cell, and a move off a record not shipping the value', () => {
      expect(() => derivedLabelEdits([{ key: 'a', divergence: derivedOnly('hd', '300', { fills: 'close-pair-uncontested' }) }], [record('a', { hd: 5 })]))
        .toThrow(/a takes hd 300 into a cell it already fills/);
      expect(() => derivedLabelEdits([{ key: 'b', divergence: derivedOnly('gl', 'GJ 854', { moves: 'cns5-source', from: 'c' }) }], [record('b', {}), record('c', {})]))
        .toThrow(/moving gl GJ 854 off a record that does not ship it/);
      expect(() => derivedLabelEdits([
        { key: 'a', divergence: derivedOnly('hr', '9', { fills: 'v50-pair' }) },
        { key: 'b', divergence: derivedOnly('hr', '9', { fills: 'v50-pair' }) },
      ], [record('a', {}), record('b', {})])).toThrow(/hr 9 lands on both a and b/);
    });
  });

  it('reports the identifiers only AT-HYG associates, one divergence per cell', () => {
    const d = divergences(row({ tyc: '2-2-2', hip: '20', hd: '999' }), mergeLinks(links({})));
    expect(d[0]).toEqual({
      kind: 'unlinked', cell: 'hd', witnessed: 'tyc+hip | hd', published: 'tyc+hip | hd',
      verdict: { queued: 'close-pair-unanswered' }, separations: [],
    });
  });

  it('reports a filled cell a primary\'s link fills with other values', () => {
    const d = divergences(row({ tyc: '2-2-2', hip: '20', hd: '999' }), mergeLinks(links({})));
    expect(d.filter((x) => x.kind === 'differs')).toEqual([
      { kind: 'differs', link: { to: 'hd', from: 'tyc', key: 'hd<tyc' }, ships: '999', derived: ['300'], verdict: { queued: 'close-pair-unanswered' } },
    ]);
  });

  it('leaves a pair row\'s TYC-to-HD link to the pair rule, but not its HIP-to-HD link', () => {
    const d = divergences(row({ tyc: B, hip: '10', hd: '555', hr: '7' }), mergeLinks(links({ [B]: 'S1' })));
    expect(d.filter((x) => x.kind === 'differs')).toEqual([
      { kind: 'differs', link: { to: 'hd', from: 'hip', key: 'hd<hip' }, ships: '555', derived: ['100'], verdict: { queued: 'close-pair-unanswered' } },
    ]);
  });

  it('holds the links against the record the label merge ships, not the spine row', () => {
    const spineRow = row({ tyc: '2-2-2', hip: '20', hd: '999' });
    const relabelled = { ...shippedAsIs(spineRow), hd: 300 };
    expect(divergences(spineRow, mergeLinks(links({})), undefined, false, relabelled)
      .filter((x) => x.kind === 'differs')).toEqual([]);
  });

  it('reports a spine cell a label rule emptied, and leaves a cell the spine left empty to derived-only', () => {
    const spineRow = row({ tyc: '2-2-2', hip: '20', hd: '999' });
    const dropped = { ...shippedAsIs(spineRow), hd: null };
    expect(divergences(spineRow, mergeLinks(links({})), undefined, false, dropped)
      .filter((x) => x.kind === 'differs')).toEqual([
      { kind: 'differs', link: { to: 'hd', from: 'tyc', key: 'hd<tyc' }, ships: null, derived: ['300'], verdict: { queued: 'close-pair-unanswered' } },
    ]);
    const empty = row({ tyc: '2-2-2', hip: '20' });
    const filled = { ...shippedAsIs(empty), hd: 999 };
    expect(divergences(empty, mergeLinks(links({})), undefined, false, filled)
      .filter((x) => x.kind === 'differs')).toEqual([]);
  });

  it('counts an HD the record answers to as an alias as agreement', () => {
    const spineRow = row({ tyc: '2-2-2', hip: '20', hd: '999' });
    const aliased = { ...shippedAsIs(spineRow), hdAlt: [300] };
    expect(divergences(spineRow, mergeLinks(links({})), undefined, false, aliased)
      .filter((x) => x.kind === 'differs')).toEqual([]);
  });

  it('compares a GJ on the label merge\'s specificity rule: a system names its component, another component does not', () => {
    const m = { ...mergeLinks(links({})), cns5ByHip: new Map([[20, [{ gl: 'GJ 1234A', sourceId: null }]]]) };
    const gl = (cell: string) => divergences(row({ tyc: '2-2-2', hip: '20', hd: '300', gl: cell }), m)
      .filter((x) => x.kind === 'differs' && x.link.key === 'gl<hip');
    expect(gl('GJ 1234')).toEqual([]);
    expect(gl('Gl 1234A')).toEqual([]);
    expect(gl('GJ 1234B')).toEqual([
      { kind: 'differs', link: { to: 'gl', from: 'hip', key: 'gl<hip' }, ships: 'GJ 1234B', derived: ['GJ 1234A'], verdict: { queued: 'no-rule' } },
    ]);
  });
});

describe('settling an unlinked cell', () => {
  const unlinked = (r: SpineRow, m: MergeLinks, shipped = shippedAsIs(r)) => divergences(r, m, undefined, false, shipped)
    .flatMap((x) => (x.kind === 'unlinked' ? [x] : []));
  const glRow = row({ tyc: '2-2-2', hip: '20', gl: 'Gl 852.1', gaia_source_id: 'S9' });
  const gl852 = { raB1950Deg: 333.721, decB1950Deg: 15.11, pmArcsecYr: 0.226, pmPaDeg: 105.0 };
  const atJ2000 = (raDeg: number, decDeg: number, pmRaMasyr: number, pmDecMasyr: number) => tycho2Row('2-2-2',
    skyPositionAtEpoch({ raDeg, decDeg }, { pmRaMasyr, pmDecMasyr }, 2016, TYCHO2_MEAN_EPOCH));
  const witnessing = (entry: ReturnType<typeof tycho2Row> | undefined, astrometry: typeof gl852 | null = gl852): MergeLinks => ({
    ...mergeLinks(links({})),
    cns5ByHip: new Map(),
    positional: { v70a: (gl) => (gl === 'Gl 852.1' ? astrometry : null), tycho2: (tyc) => (tyc === '2-2-2' ? entry : undefined) },
  });

  it('settles a GJ whose V/70A position lands on the record\'s own Tycho-2 entry', () => {
    const [d] = unlinked(glRow, witnessing(atJ2000(334.332478354, 15.359376989, 208.0508, -64.0310)));
    expect(d).toMatchObject({ cell: 'gl', verdict: { settled: 'v70a-position' } });
    expect(Number(d.separations[0].separationArcsec.toFixed(1))).toBe(0.7);
  });

  it('queues a GJ the witness finds no entry for, or cannot test, with the reason', () => {
    const far = atJ2000(334.4, 15.4, 208.0508, -64.0310);
    expect(unlinked(glRow, witnessing(far))[0].verdict).toEqual({ queued: 'v70a-none' });
    expect(unlinked(glRow, witnessing(far, null))[0]).toMatchObject({ verdict: { queued: 'no-v70a-astrometry' }, separations: [] });
    expect(unlinked(glRow, witnessing(undefined))[0].verdict).toEqual({ queued: 'no-tycho2-entry' });
  });

  it('settles a GJ CNS5\'s row for the record\'s own source names before the witness runs', () => {
    const m = { ...witnessing(undefined), cns5BySource: new Map([['S9', ['Gl 852.1']]]) };
    expect(unlinked(glRow, m)[0]).toMatchObject({ verdict: { settled: 'cns5-source' }, separations: [] });
  });

  it('settles a cell the label rules moved off the record', () => {
    const hdRow = row({ tyc: '2-2-2', hip: '20', hd: '999' });
    expect(unlinked(hdRow, mergeLinks(links({})), { ...shippedAsIs(hdRow), hd: null })[0].verdict)
      .toEqual({ settled: 'not-shipped' });
  });

  it('judges the spine\'s value where the record ships it only as an alias, not the display HD', () => {
    const hdRow = row({ tyc: '2-2-2', hip: '20', hd: '999' });
    const m = {
      ...mergeLinks(links({})),
      closePairWitnesses: {
        iv25Hds: (tyc: string) => (tyc === '2-2-2' ? new Set([999]) : undefined),
        simbadTycHd: new Map([['2-2-2', { hdIdents: ['999'], simbadOid: 5, mainId: null }]]),
        simbadObjectOf: () => undefined,
      },
    };
    expect(unlinked(hdRow, m, { ...shippedAsIs(hdRow), hd: 300, hdAlt: [999] })[0].verdict)
      .toEqual({ settled: 'close-pair-uncontested' });
  });

  it('settles a TYC whose record the label merge relabelled to the entry\'s own HD and HR, and only then', () => {
    const mixed = row({ tyc: '2-2-2', hd: '100', hr: '7' });
    const m = mergeLinks(links({}));
    const ships = (hd: number, hr: number) => ({ ...shippedAsIs(mixed), hd, hr });
    expect(unlinked(mixed, m, ships(300, 9))).toMatchObject([{ cell: 'tyc', verdict: { settled: 'entry-relabelled' } }]);
    expect(unlinked(mixed, m)).toMatchObject([{ cell: 'tyc', verdict: { queued: 'no-rule' } }]);
    expect(unlinked(mixed, m, ships(300, 7))).toMatchObject([{ cell: 'tyc', verdict: { queued: 'no-rule' } }]);
  });

  it('settles an HR V/50 pairs with the shipped HD, and queues a HIP on no rule', () => {
    const hrRow = row({ tyc: '2-2-2', hd: '300', hr: '9' });
    expect(unlinked(hrRow, mergeLinks(links({})))).toMatchObject([{ cell: 'hr', verdict: { settled: 'v50-pair' } }]);
    const hipRow = row({ hip: '77', gl: 'GJ 1234' });
    expect(unlinked(hipRow, mergeLinks(links({})))).toMatchObject([{ cell: 'hip', verdict: { queued: 'no-rule' } }]);
  });
});

describe('settling a differs cell', () => {
  const verdictOf = (r: SpineRow, m: MergeLinks, to: string) => divergences(r, m)
    .flatMap((x) => (x.kind === 'differs' && x.link.to === to ? [x.verdict] : []));
  const closePairWitnesses = (iv25: number[], simbad: number[], objectOfSource: number) => ({
    iv25Hds: (tyc: string) => (tyc === '2-2-2' ? new Set(iv25) : undefined),
    simbadTycHd: new Map([['2-2-2', { hdIdents: simbad.map(String), simbadOid: 5, mainId: null }]]),
    simbadObjectOf: (s: string) => (s === 'S9' ? objectOfSource : undefined),
  });
  const hdRow = row({ tyc: '2-2-2', hip: '20', hd: '999', gaia_source_id: 'S9' });

  it('runs an HD through the close-pair rule: uncontested and refused stand, the rest queue', () => {
    const at = (iv25: number[], simbad: number[], oid: number) => verdictOf(
      hdRow, { ...mergeLinks(links({})), closePairWitnesses: closePairWitnesses(iv25, simbad, oid) }, 'hd',
    );
    expect(at([999], [999], 5)).toEqual([{ settled: 'close-pair-uncontested' }]);
    expect(at([300], [300], 6)).toEqual([{ settled: 'close-pair-refuse' }]);
    expect(at([300], [300], 5)).toEqual([{ queued: 'close-pair-move' }]);
    expect(at([300], [999], 5)).toEqual([{ queued: 'close-pair-split' }]);
    expect(at([300, 301], [300, 301], 5)).toEqual([{ queued: 'close-pair-ambiguous' }]);
  });

  it('gives a queued HD its disposition, and a cell a rule settles none', () => {
    const stated: DiffersDisposition = { tyc: '2-2-2', cell: 'hd', from: 'tyc', ships: '999', derived: ['300'], basis: 'undecided', evidence: 'e' };
    const at = (iv25: number[], simbad: number[], d: DiffersDisposition = stated) => verdictOf(hdRow, {
      ...mergeLinks(links({})), closePairWitnesses: closePairWitnesses(iv25, simbad, 5), differsDispositions: new DiffersDispositions([d]),
    }, 'hd');
    expect(at([300], [999])).toEqual([{ disposed: 'undecided', queued: 'close-pair-split' }]);
    expect(at([999], [999])).toEqual([{ settled: 'close-pair-uncontested' }]);
    expect(() => at([300], [999], { ...stated, ships: '998' })).toThrow(/taken over 998 against 300, but the record ships 999/);
    expect(() => at([300], [999], { ...stated, derived: ['301'] })).toThrow(/review it again/);
  });

  it('settles an HR V/50 pairs with the shipped HD', () => {
    const m = { ...mergeLinks(links({})), hdHr: new Map([[300, 9], [999, 8]]) };
    expect(verdictOf(row({ tyc: '2-2-2', hip: '20', hd: '300', hr: '9' }), m, 'hr')).toEqual([]);
    const moved = row({ tyc: '2-2-2', hip: '20', hd: '300', hr: '9' });
    const shipped = { ...shippedAsIs(moved), hd: 999, hr: 8 };
    expect(divergences(moved, m, undefined, false, shipped)
      .flatMap((x) => (x.kind === 'differs' && x.link.to === 'hr' ? [x.verdict] : [])))
      .toEqual([{ settled: 'v50-pair' }]);
  });

  it('settles a GJ CNS5\'s row for the record\'s own source names', () => {
    const m = {
      ...mergeLinks(links({})),
      cns5ByHip: new Map([[20, [{ gl: 'GJ 1234A', sourceId: null }]]]),
      cns5BySource: new Map([['S9', ['GJ 1234B']]]),
    };
    expect(verdictOf(row({ tyc: '2-2-2', hip: '20', hd: '300', gl: 'GJ 1234B', gaia_source_id: 'S9' }), m, 'gl'))
      .toEqual([{ settled: 'cns5-source' }]);
  });
});
