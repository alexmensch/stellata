import { describe, expect, it } from 'vitest';

import type { SpineRow } from '../../spine/inherited-spine-pure';
import { skyPositionAtEpoch } from '../../../../src/astro-core/equatorial-basis';
import { TYCHO2_MEAN_EPOCH } from '../../measured-position/source-positions-pure';
import { overrideKey } from '../../classic-ids/label-merge/label-merge-pure';
import { tycho2Row } from '../../tycho2-fixture';
import { CellDispositions, type DerivedOnlyDisposition, type DiffersDisposition, type UnlinkedDisposition } from './cell-dispositions-pure';
import {
  applyLabelEdits, derivedLabelEdits, disposedRefs, hdToHr, renumberedDivergences, withoutDepartedGjs,
  type HolderCells, type LabelEdit, type MergeDivergence, type MergeLinks, type ShippedCells,
} from './merge-derivation-pure';
import { A, B, divergences, links, mergeLinks, row, shippedAsIs } from './merge-links-fixture';

describe('hdToHr', () => {
  it('refuses an HD V/50 gives to two HRs', () => {
    expect(hdToHr(new Map([[7, 100], [8, 200]]))).toEqual(new Map([[100, 7], [200, 8]]));
    expect(() => hdToHr(new Map([[7, 100], [8, 100]]))).toThrow(/HD 100 to both HR 7 and HR 8/);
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
      it('but not where a curated override settles the record\'s GJ, stated or kept', () => {
        for (const value of ['Gl 5', null]) {
          const overrides = new Map([[overrideKey('S2', 'gl'), value]]);
          expect(renumbered('Gl 5', { ...linked([A_ROW]), overrides })).toEqual([]);
        }
        expect(renumbered('Gl 5', { ...linked([A_ROW]), overrides: new Map([[overrideKey('S2', 'hd'), null]]) })).toHaveLength(1);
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

  describe('settles a queued derived-only HD by its disposition', () => {
    const own = row({ tyc: '2-2-2' });
    const holder = row({ tyc: '9-9-9', hip: '90', hd: '300' });
    const disposed = (basis: DerivedOnlyDisposition['basis'], spine: readonly SpineRow[] = [holder]) => {
      const at = { divergence: 'derived_only', tyc: '2-2-2', cell: 'hd', value: '300', evidence: 'e' } as const;
      const cellDispositions = new CellDispositions([basis === 'undecided' ? { ...at, basis } : { ...at, basis, move: { leaves: '9-9-9', authority: 'simbad', printed: null } }]);
      return divergences(own, { ...mergeLinks(links({}), spine), cellDispositions });
    };
    const hd = (ds: readonly MergeDivergence[]) => ds.flatMap((d) => (d.kind === 'derived-only' && d.cell === 'hd' ? [d.verdict] : []));

    it('moves it off its one holder, or leaves it there undecided', () => {
      expect(hd(disposed('issuer_record'))).toEqual([{ disposed: 'issuer_record', from: 'spine:9-9-9' }]);
      expect(hd(disposed('undecided'))).toEqual([{ disposed: 'undecided', queued: 'close-pair-unanswered', held: true }]);
    });
    it('refuses to move one no other record, two, or another than the one it names ship', () => {
      expect(() => disposed('issuer_record', [])).toThrow(/off TYC 9-9-9 onto TYC 2-2-2, but it ships on no other record/);
      expect(() => disposed('issuer_record', [holder, row({ tyc: '8-8-8', hd: '300' })])).toThrow(/ships on TYC 9-9-9, TYC 8-8-8/);
      expect(() => disposed('issuer_record', [row({ tyc: '8-8-8', hd: '300' })])).toThrow(/ships on TYC 8-8-8: review it again/);
    });
    it('names each cell it settled', () => {
      expect(disposedRefs('2-2-2', disposed('undecided'))).toEqual([{ divergence: 'derived_only', tyc: '2-2-2', cell: 'hd', value: '300' }]);
      expect(disposedRefs('2-2-2', divergences(own, mergeLinks(links({}), [holder])))).toEqual([]);
    });
    it('leaves no differs row on the holder, whose primaries still name the number', () => {
      const atHolder = (edits: LabelEdit[]) => divergences(
        row({ tyc: '3-3-3', hip: '10', hd: '100' }), mergeLinks(links({})), undefined, false,
        { ...shippedAsIs(row({ tyc: '3-3-3', hip: '10' })) }, edits,
      ).filter((d) => d.kind === 'differs' && d.link.key === 'hd<hip');
      expect(atHolder([])).toHaveLength(1);
      expect(atHolder([{ cell: 'hd', change: 'remove', value: '100' }])).toEqual([]);
    });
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
        { key: 'f', divergence: derivedOnly('hd', '7', { disposed: 'issuer_record', from: 'g' }) },
        { key: 'a', divergence: derivedOnly('hd', '8', { disposed: 'undecided', queued: 'no-rule', held: true }) },
      ], [record('a', {}), record('b', {}), record('c', { gl: 'Gl 854' }), record('d', {}), record('e', { hr: 9, hrAlt: [10] }), record('f', {}), record('g', { hd: 7 })]);
      expect(Object.fromEntries(edits)).toEqual({
        a: [{ cell: 'hd', change: 'add', value: '300' }],
        f: [{ cell: 'hd', change: 'add', value: '7' }],
        g: [{ cell: 'hd', change: 'remove', value: '7' }],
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

  it('takes a GJ off a record where every CNS5 row for it names another star', () => {
    const far = atJ2000(334.4, 15.4, 208.0508, -64.0310);
    const verdict = (rows: { gl: string; sourceId: string | null; hip: number | null }[], astrometry: typeof gl852 | null = gl852) =>
      unlinked(glRow, { ...witnessing(far, astrometry), cns5ByGj: new Map([['852.1', rows]]) })[0].verdict;
    const leaves = { leaves: 'cns5-other-star', onto: null, ships: 'Gl 852.1' };
    expect(verdict([{ gl: 'GJ 852.1', sourceId: 'S7', hip: null }])).toEqual(leaves);
    expect(verdict([{ gl: 'GJ 852.1A', sourceId: 'S7', hip: 99 }])).toEqual(leaves);
    expect(verdict([{ gl: 'GJ 852.1', sourceId: 'S7', hip: null }], null)).toEqual(leaves);
    expect(verdict([{ gl: 'GJ 852.1A', sourceId: 'S7', hip: 99 }], null)).toEqual({ queued: 'no-v70a-astrometry' });
    expect(verdict([{ gl: 'GJ 852.1', sourceId: 'S7', hip: 20 }])).toEqual({ queued: 'v70a-none' });
    expect(verdict([{ gl: 'GJ 852.1', sourceId: null, hip: null }])).toEqual({ queued: 'v70a-none' });
    expect(verdict([])).toEqual({ queued: 'v70a-none' });
  });

  it('settles a queued GJ or HIP by its disposition, and names the cell it used', () => {
    const at = { divergence: 'unlinked', tyc: '2-2-2', cell: 'gl', ships: 'Gl 852.1', evidence: 'e' } as const;
    const disposing = (d: UnlinkedDisposition): MergeLinks => ({
      ...witnessing(atJ2000(334.4, 15.4, 0, 0)), cellDispositions: new CellDispositions([d]),
    });
    const [stands] = unlinked(glRow, disposing({ ...at, basis: 'issuer_record' }));
    expect(stands.verdict).toEqual({ disposed: 'issuer_record', ships: 'Gl 852.1' });
    const [leaves] = unlinked(glRow, disposing({ ...at, basis: 'other_star', onto: '3-3-3' }));
    expect(leaves.verdict).toEqual({ leaves: 'disposed', onto: '3-3-3', ships: 'Gl 852.1' });
    for (const d of [stands, leaves]) {
      expect(disposedRefs('2-2-2', [d])).toEqual([{ divergence: 'unlinked', tyc: '2-2-2', cell: 'gl', ships: 'Gl 852.1' }]);
    }
    const hipRow = row({ hip: '77', gl: 'GJ 1234' });
    const blend = { divergence: 'unlinked', tyc: null, cell: 'hip', ships: '77', basis: 'blend', evidence: 'e' } as const;
    expect(unlinked(hipRow, { ...mergeLinks(links({})), cellDispositions: new CellDispositions([blend]) })[0].verdict)
      .toEqual({ disposed: 'blend', ships: '77' });
  });

  it('moves a departing GJ onto the entry it names, two records exchanging theirs included', () => {
    const at = (tyc: string, gl: string | null): HolderCells => ({ ...shippedAsIs(row({ tyc })), gl });
    const departure = (tyc: string, ships: string, onto: string | null) => ({
      key: `spine:${tyc}`,
      divergence: {
        kind: 'unlinked', cell: 'gl', witnessed: '', published: '', separations: [], verdict: { leaves: 'disposed', onto, ships },
      } as const satisfies MergeDivergence,
    });
    const swap = derivedLabelEdits([departure(A, 'GJ 5A', B), departure(B, 'GJ 5B', A)], [at(A, 'GJ 5A'), at(B, 'GJ 5B')]);
    expect(applyLabelEdits(at(A, 'GJ 5A'), swap.get(`spine:${A}`)!, 'a').gl).toBe('GJ 5B');
    expect(applyLabelEdits(at(B, 'GJ 5B'), swap.get(`spine:${B}`)!, 'b').gl).toBe('GJ 5A');
    expect([...derivedLabelEdits([departure(A, 'GJ 5A', null)], [at(A, 'GJ 5A')]).keys()]).toEqual([`spine:${A}`]);
    expect(() => derivedLabelEdits([departure(A, 'GJ 5A', B)], [at(A, 'GJ 5A')])).toThrow(/onto TYC 1-1-2, which 0/);
    expect(() => derivedLabelEdits([departure(A, 'GJ 5A', A)], [at(A, 'GJ 5A')])).toThrow(/label edit: gl GJ 5A moves onto TYC 1-1-1, the record it leaves/);
    expect(() => derivedLabelEdits([departure(A, 'GJ 5A', B)], [at(A, 'GJ 5A'), at(B, 'GJ 9')])).toThrow(/^label edit: .* already fills/);
  });

  it('frees a departed GJ for the additions only where no spine record takes it', () => {
    const left = (onto: string | null): MergeDivergence => ({
      kind: 'unlinked', cell: 'gl', witnessed: '', published: '', separations: [], verdict: { leaves: 'disposed', onto, ships: 'GJ 5A' },
    });
    const rows = [row({ tyc: A, gl: 'GJ 5A' }), row({ tyc: B, gl: 'GJ 5B' })];
    expect(withoutDepartedGjs(rows, [[left(null)], [left(A)]]).map((r) => r.gl)).toEqual(['', 'GJ 5B']);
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
    const stated: DiffersDisposition = { divergence: 'differs', tyc: '2-2-2', cell: 'hd', from: 'tyc', ships: '999', derived: ['300'], basis: 'undecided', evidence: 'e' };
    const at = (iv25: number[], simbad: number[], d: DiffersDisposition = stated) => verdictOf(hdRow, {
      ...mergeLinks(links({})), closePairWitnesses: closePairWitnesses(iv25, simbad, 5), cellDispositions: new CellDispositions([d]),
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
