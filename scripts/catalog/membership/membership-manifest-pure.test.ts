import { describe, expect, it } from 'vitest';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../src/astro-core/astronomy-constants';
import { movingAt, stillAt } from '../measured-position/measured-position-fixture';

import {
  type ClassicIdOverlay,
  type OverlayEntry,
} from '../classic-ids/classic-id-overlay-pure';
import { parseGlieseTsv } from '../gliese-parse-pure';
import { SPINE_COLUMNS, spineDesignations, type SpineRow } from '../spine/inherited-spine-pure';
import type { PrimaryTables } from '../spine/primaries-audit-pure';
import { printedVLookups } from '../photometry/v-magnitude-pure';
import { bindingEvidence } from './binding/binding-gate-pure';
import type { Tycho2Row } from '../tycho2-parse';
import { tycho2Row } from '../tycho2-fixture';
import { GLIESE } from '../gliese-source';
import { glieseTsv } from '../gliese-fixture';
import { decideMembership, membershipRecords, type MembershipInput, type MembershipResult } from './membership-manifest-pure';
import { matchSpineToManifest, withRecordMoves } from './spine-match-pure';
import {
  parseBindingDispositionsTsv,
  type BindingDispositionRow,
} from './binding/binding-review-dispositions-pure';
import { additionItemCells } from './additions/addition-items-pure';
import type { SpineCorrectionRow } from './spine-corrections/spine-corrections-pure';
import { ADDITIONS_LEDGER } from './additions-ledger-tsv';
import {
  ADDITION_REASONS, BINDING_CLASSES, COMPONENT_REASON_PREFIX, LABEL_DROP_COLUMNS, LEDGER_COLUMNS,
} from './ledger-rows-pure';
import { BINDING_REVIEW } from './binding-review-tsv';
import { bindingReviewKey, type LabelDropCell } from './ledger-rows-pure';
import { LABEL_DROPS } from './label-drops-tsv';
import { MERGE_DIVERGENCE } from './merge-divergence-tsv';
import { CellDispositions, type UnlinkedDisposition } from './merge-derivation/cell-dispositions-pure';
import { PAIR_REVIEW } from './pair-review-tsv';
import { derivedOnlyDivergences, labelLinksFrom, shippedHolders, type MergeDivergence } from './merge-derivation/merge-derivation-pure';
import { pairLinksFrom, type UnwitnessedPosition } from './merge-derivation/pair-rule/pair-rule-pure';
import {
  isSolRecord,
  MEMBERSHIP_MANIFEST,
  manifestDesignations,
  manifestRecord,
  type ManifestColumn,
  type ManifestRecord,
} from './membership-manifest-tsv';
import { identityRow, recordKey } from '../lineage/identity/identity-pure';
import { diffLineage, stageDiffText } from '../lineage/lineage-diff-pure';
import {
  decodeLineageLine, paramsOf, sortLineageLines, stageLineageLine, type LineageLine, type LineageRow,
} from '../lineage/lineage-row-pure';
import { invariantViolations } from '../lineage/invariants/lineage-invariant-pure';
import {
  CONTESTED_LEADS, MEMBERSHIP_CODES, MEMBERSHIP_INVARIANTS, membershipLedgers, membershipLineageRow, withLead, membershipSummary, membershipTotals,
  type MembershipCounts, type MembershipDerivedCounts,
} from './membership-lineage-pure';
import { SEEDED_BRANCH, seededCodeCheck } from '../lineage/count-block-fixture';
import { foldStageLines } from '../lineage/lineage-row-pure';
import { BINDING_SOURCES } from './binding/binding-derivation-pure';
import { LABEL_FIELDS } from '../classic-ids/label-merge/label-merge-pure';
import { fold } from '../../util/counts/tally-pure';
import { ORIGIN_KEYS } from './origin-keys';
import { printedHipTable } from '../photometry/photometry-fixture';
import type { PrintedHipValue } from '../photometry/hip-photometry-parse-pure';
import { NO_MEASURED_POSITIONS } from './binding/measured-positions-fixture';
import type { SimbadTycHdRow } from '../simbad/simbad-tyc-hd-parse';
import { classifySimbadFlamsteed, type SimbadIdentsObject } from '../simbad/simbad-flamsteed-pure';
import type { CrossIndexRow } from '../classic-ids/classic-ids-parse';

const FROM = { file: 'fixture.tsv', hint: 'h' };

type Branch = Parameters<typeof MEMBERSHIP_CODES.liveCode>[0];
const buildMembership = (i: MembershipInput): MembershipResult => membershipRecords(decideMembership(i));
const folded = (r: MembershipResult) => foldStageLines(MEMBERSHIP_CODES, r.lineage.map((row) => stageLineageLine(MEMBERSHIP_CODES, row)));
/** A result's code counts, keyed on the branch. */
const codes = (r: MembershipResult): Readonly<Record<Branch, number>> => Object.fromEntries(
  Object.entries(folded(r)).map(([code, n]) => [code.slice(MEMBERSHIP_CODES.stage.length + 1), n]),
) as Record<Branch, number>;
const totals = (r: MembershipResult) => membershipTotals(folded(r));
const derivation = (r: MembershipResult) => totals(r).derivation;
const leads = (r: MembershipResult) => totals(r).spineLeads;
const ownCandidates = (r: MembershipResult) => totals(r).ownCandidates;


function spineRow(cells: Partial<SpineRow>): SpineRow {
  const out = {} as SpineRow;
  for (const c of SPINE_COLUMNS) out[c] = cells[c] ?? '';
  return out;
}

function manifestRow(cells: Partial<Record<ManifestColumn, string>>): ManifestRecord {
  const defaults: Partial<Record<ManifestColumn, string>> = { binding: 'none', term: 'primaries', origin_key: 'spine:1' };
  return manifestRecord((c) => cells[c] ?? defaults[c] ?? '', (m) => { throw new Error(m); });
}

function tycho2(vtMag: number, hip: number | null = null): Tycho2Row {
  return tycho2Row('1-1-1', { vtMag, hip });
}

function entry(e: Partial<OverlayEntry>): OverlayEntry {
  return { hd: [], hr: [], hip: [], gj: [], bayer: [], flamsteed: [], ...e };
}

const GLIESE_TSV = glieseTsv('Gl 165\tAB\t9.0\t\t\t\t\t\t');

/** Spine: Sol; HD 100001 / HIP 10 bound and reproduced by both walks; HD 5
 *  bound by AT-HYG alone, SIMBAD's object for that id carrying its TYC; HD 40
 *  bound by AT-HYG alone with no source reaching it; Gl 165A with a HIP the HIP
 *  walk binds; HIP 70 carrying an HD and a Flamsteed number no primary
 *  publishes. */
const spine: SpineRow[] = [
  spineRow({ proper: 'Sol' }),
  spineRow({ tyc: '1-1-1', hip: '10', hd: '100001', gaia_source_id: '111' }),
  spineRow({ tyc: '1-2-1', hd: '5', gaia_source_id: '222' }),
  spineRow({ tyc: '9-8-1', hd: '40', gaia_source_id: '888' }),
  spineRow({ tyc: '7-7-1', hip: '20', gl: 'Gl 165A', gaia_source_id: '333' }),
  spineRow({ hip: '70', hd: '70000', flam: '5' }),
];

const HD40_KEY = bindingReviewKey({ tyc: '9-8-1', hip: '', hd: '40', gl: '' });

function disposition(cells: Partial<BindingDispositionRow>): BindingDispositionRow {
  return {
    tyc: '9-8-1', hip: '', hd: '40', gl: '', derived_source_id: '',
    keep_source_id: '888', basis: 'tycho2_position', evidence: '0.1"', ...cells,
  };
}

const IV27A: CrossIndexRow[] = [
  { hd: 100001, hip: 10, bayer: 'alf', flamsteed: 1, cst: 'And' },
  { hd: 60, hip: null, bayer: null, flamsteed: 7, cst: 'Cas' },
];

/** SIMBAD's numbered idents against IV/27A's Cas range (to 7): HIP 20 (Gl 165A)
 *  carries one accepted number and no cell; HD 200500 two; HIP 40 one; HIP 10's
 *  `9 Cas` lies past it, and HIP 99's on no catalogue star. */
const SIMBAD_OBJECTS: SimbadIdentsObject[] = [
  { oid: 1, hips: [10], hds: [], sourceIds: [], idents: ['* 9 Cas'] },
  { oid: 5, hips: [99], hds: [], sourceIds: [], idents: ['* 8 Cas'] },
  { oid: 2, hips: [20], hds: [], sourceIds: [], idents: ['* 3 Cas'] },
  { oid: 3, hips: [], hds: [200500], sourceIds: [], idents: ['* 2 Cas', '* 4 Cas'] },
  { oid: 4, hips: [40], hds: [], sourceIds: [], idents: ['* 6 Cas'] },
];

/** Primaries admitting, beyond the spine: TYC 2-1-1 (HD 60, below the link
 *  floor, with HIP 30 through Tycho-2's own column); TYC 2-2-1 (HD 200500);
 *  TYC 2-3-1 carrying only HD 100001, a spine record's; TYC 2-4-1 (HD 61)
 *  whose walk binds the spine record's own source; TYC 2-5-1 (HD 62) whose
 *  source the gate refused; HIP 40 alone; CNS5's GJ 10001. Two IV/25 pairs
 *  resolve one HD onto two Tycho-2 stars with no spine record to lose it to:
 *  HD 60 again on TYC 2-6-1, and HD 70 on TYC 2-7-1 (unbound) + 2-8-1.
 *  TYC 3-1-1 / 3-2-1 reach one raw source between them; TYC 3-3-1's TYC and
 *  HIP routes bind different ones; CNS5 numbers GJ 10002 on two census rows;
 *  TYC 3-4-1 carries HD 83 alongside HD 5, which a spine record holds. */
const tycToSource = new Map<string, string>([
  ['1-1-1', '111'], ['2-1-1', '444'], ['2-2-1', '666'], ['2-4-1', '111'], ['2-5-1', '777'],
  ['2-8-1', '1010'], ['3-1-1', '1212'], ['3-2-1', '1212'], ['3-3-1', '1313'],
]);

const tables: PrimaryTables = {
  iv25: [
    { tyc: '1-1-1', hd: 100001, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '1-2-1', hd: 5, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '9-8-1', hd: 40, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '2-1-1', hd: 60, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '2-2-1', hd: 200500, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '2-3-1', hd: 100001, nHd: 1, nTyc: 2, statedBy: 'iv25' as const },
    { tyc: '2-4-1', hd: 61, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '2-5-1', hd: 62, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '2-6-1', hd: 60, nHd: 1, nTyc: 2, statedBy: 'iv25' as const },
    { tyc: '2-7-1', hd: 70, nHd: 1, nTyc: 2, statedBy: 'iv25' as const },
    { tyc: '2-8-1', hd: 70, nHd: 1, nTyc: 2, statedBy: 'iv25' as const },
    { tyc: '3-1-1', hd: 80, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '3-2-1', hd: 81, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '3-3-1', hd: 82, nHd: 1, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '3-4-1', hd: 83, nHd: 2, nTyc: 1, statedBy: 'iv25' as const },
    { tyc: '3-4-1', hd: 5, nHd: 2, nTyc: 1, statedBy: 'iv25' as const },
  ],
  v50: [
    { hr: 1, hd: 100001, name: null },
    { hr: 2, hd: 60, name: null },
  ],
  iv27a: IV27A,
  cns5: [
    { cns5: 1, gj: '165', gjComp: 'AB', gaiaSourceId: null, hip: 20, astrometry: null },
    { cns5: 2, gj: '10001', gjComp: null, gaiaSourceId: '555', hip: null, astrometry: null },
    { cns5: 3, gj: '10002', gjComp: null, gaiaSourceId: null, hip: null, astrometry: null },
    { cns5: 4, gj: '10002', gjComp: null, gaiaSourceId: null, hip: null, astrometry: null },
    { cns5: 0, gj: 'Sun', gjComp: null, gaiaSourceId: null, hip: null, astrometry: null },
  ],
  gliese: parseGlieseTsv(GLIESE_TSV, GLIESE),
  hipI239: new Set([10, 20, 30, 40, 50, 70]),
  hdI239: new Set<number>(),
  i239HipHd: new Map<number, number>(),
  simbadHdsByHip: new Map<number, Set<number>>(),
  glAliases: new Map<string, string[]>(),
  hip2: { hips: new Set<number>(), astrometry: new Map() },
  wgsn: {
    names: new Set<string>(),
    hd: new Set<number>(),
    hip: new Set<number>(),
    flamByHd: new Map<number, Set<number>>(),
    flamByHip: new Map<number, Set<number>>(),
  },
  tycho2: new Map([
    ['1-1-1', tycho2(8.5, 10)], ['1-2-1', tycho2(10.2)], ['2-1-1', tycho2(9.1, 30)],
    ['2-2-1', tycho2(9.9)], ['2-3-1', tycho2(11)], ['2-4-1', tycho2(11)], ['2-5-1', { ...tycho2(11), btMag: 11.2 }],
    ['2-6-1', tycho2(11)], ['2-7-1', tycho2(11)], ['2-8-1', tycho2(11)],
    ['3-1-1', tycho2(11)], ['3-2-1', tycho2(11)], ['3-3-1', tycho2(11, 50)],
    ['3-4-1', tycho2(11)],
  ]),
  simbadFlamsteed: classifySimbadFlamsteed(SIMBAD_OBJECTS, IV27A),
  tycToSource,
  hipToSource: new Map([[10, '111'], [20, '333'], [30, '444'], [40, '999'], [50, '1414']]),
  simbadSourceless: [],
  simbadBySourceId: new Map([
    ['222', { oid: 0, hip: null, tyc: '1-2-1', gj: null }],
    ['888', { oid: 0, hip: null, tyc: '9-9-9', gj: null }],
  ]),
};

const overlay: ClassicIdOverlay = new Map([
  ['111', entry({ hd: [100001], hr: [1], hip: [10], flamsteed: ['1 And'] })],
  ['444', entry({ hd: [60], hr: [2], hip: [30] })],
  ['666', entry({ hd: [200500] })],
  ['555', entry({ gj: ['10001'] })],
  ['999', entry({ hip: [40] })],
  ['333', entry({ hip: [20], gj: ['165AB'] })],
  ['1010', entry({ hd: [70] })],
  ['1212', entry({ hd: [80, 81] })],
  ['1313', entry({ hd: [82] })],
]);

/** The gates read every printed tier off the evidence, so it is built from the
 *  same tables a case passes: a case adding a Tycho-2 star adds its V too. */
function gateEvidence(
  t: PrimaryTables,
  gMag: ReadonlyMap<string, number> = new Map([['777', 14.0]]),
  hipVMag: ReadonlyMap<number, PrintedHipValue> = new Map(),
  pulled: ReadonlySet<string> | null = new Set(['888', '6060', '777']),
) {
  return bindingEvidence(gMag, null, printedVLookups(hipVMag, t.tycho2, t.gliese), pulled);
}

const input = {
  spine, tables, overlay, overrides: new Map(), siblingRenderedSourceIds: new Set<string>(),
  evidence: gateEvidence(tables),
  positions: { ...NO_MEASURED_POSITIONS, keptNearHip: new Map() },
  dispositions: new Map<string, BindingDispositionRow>(),
  corrections: [] as SpineCorrectionRow[],
  simbadTycHd: new Map<string, SimbadTycHdRow>(),
  pairDispositions: new Map(),
  cellDispositions: new CellDispositions(),
  magnitudeTerm: null,
  publishesGaiaParallax: (_sourceId: string) => true,
  keys: ORIGIN_KEYS,
};
function withTables(t: PrimaryTables) {
  return { ...input, tables: t, evidence: gateEvidence(t) };
}

const result = buildMembership(input);
/** The fixture's one contested addition group, which every build queues. */
const CONTESTED_ADDITION_TYC = '3-3-1';
const spineQueue = (r: { bindingReview: readonly { tyc: string }[] }) =>
  r.bindingReview.filter((row) => row.tyc !== CONTESTED_ADDITION_TYC);
const byTyc = new Map(result.rows.map((r) => [r.tyc, r]));

describe('buildMembership — the spine side', () => {
  it('derives every spine binding on the committed sources alone', () => {
    expect(totals(result).spineRows).toBe(6);
    expect(byTyc.get('1-1-1')?.binding).toBe('crosswalk_gated');
    expect(byTyc.get('1-2-1')?.binding).toBe('simbad_corroborated');
    expect(byTyc.get('1-2-1')?.gaiaSourceId).toBe('222');
    expect(derivation(result)).toEqual({
      bound: 3, rescued: 0, identified: 0, 'position-placed': 0, 'position-nearest': 0, refused: 2, contested: 0, 'position-disputed': 0, collision: 0, sol: 1,
    });
    expect(leads(result)).toEqual({ tyc: 1, hip: 1, cns5: 0, simbad: 1 });
    expect(codes(result)['binding.consensus']).toBe(1);
  });

  it('ships the id a committed disposition names, and queues the row as disposed', () => {
    const disposed = buildMembership({
      ...input, dispositions: new Map([[HD40_KEY, disposition({})]]),
    });
    const row = disposed.rows.find((r) => r.tyc === '9-8-1')!;
    expect(row).toMatchObject({ gaiaSourceId: '888', binding: 'reviewed' });
    expect(spineQueue(disposed)).toHaveLength(1);
    expect(disposed.rows.filter((r) => r.binding === 'reviewed').length).toBe(1);
    expect(totals(disposed).dispositions).toEqual({ derived: 0, other: 1, none: 0 });
    expect(codes(disposed)['disposition.asserted']).toBe(1);
    expect(disposed.bindingReview[0].verdict).toBe('disposed');
  });

  it('leaves the cell empty where the disposition settles on neither value', () => {
    const disposed = buildMembership({
      ...input, dispositions: new Map([[HD40_KEY, disposition({ keep_source_id: '' })]]),
    });
    expect(disposed.rows.find((r) => r.tyc === '9-8-1'))
      .toMatchObject({ gaiaSourceId: null, binding: 'none' });
    expect(disposed.rows.filter((r) => r.binding === 'reviewed').length).toBe(0);
  });

  it('refuses a disposition the derivation has moved under', () => {
    expect(() => buildMembership({
      ...input, dispositions: new Map([[HD40_KEY, disposition({ derived_source_id: '1' })]]),
    })).toThrow(/re-review/);
    expect(() => buildMembership({
      ...input,
      dispositions: new Map([['x|||', disposition({ tyc: 'x', hd: '' })]]),
    })).toThrow(/disposes no spine row/);
  });

  // An asserted id — one no source proposes — rests on the review's cited basis
  // alone, so Gaia carrying a row for it is the only second witness left that a
  // mistyped digit cannot pass.
  it.each(['tycho2_position', 'simbad_dr2_object'] as const)(
    'refuses an asserted id the Gaia DR3 catalogue has no row for, on basis %s',
    (basis) => {
      expect(() => buildMembership({
        ...input, dispositions: new Map([[HD40_KEY, disposition({ keep_source_id: '999', basis })]]),
      })).toThrow(/no source proposes and the Gaia DR3 astrometry catalogue has no row for/);
    },
  );

  it('ships a cleanly bound row unqueued, and lets a disposition override it', () => {
    const differingInput = {
      ...input,
      spine: [...spine, spineRow({ tyc: '6-6-1', hip: '60', hd: '600', gaia_source_id: '6060' })],
      tables: {
        ...tables,
        hipI239: new Set([...tables.hipI239, 60]),
        tycToSource: new Map([...tycToSource, ['6-6-1', '6061']]),
        hipToSource: new Map([...tables.hipToSource, [60, '6061']]),
      },
    };
    const differing = buildMembership(differingInput);
    expect(differing.rows.find((r) => r.tyc === '6-6-1'))
      .toMatchObject({ gaiaSourceId: '6061', binding: 'crosswalk_gated' });
    expect(differing.bindingReview.map((r) => r.tyc)).not.toContain('6-6-1');
    expect(derivation(differing).bound).toBe(4);
    const key = bindingReviewKey({ tyc: '6-6-1', hip: '60', hd: '600', gl: '' });
    const reverted = buildMembership({
      ...differingInput,
      dispositions: new Map([[key, disposition({
        tyc: '6-6-1', hip: '60', hd: '600', derived_source_id: '6061',
        keep_source_id: '6060', basis: 'pair_component',
      })]]),
    });
    expect(reverted.rows.find((r) => r.tyc === '6-6-1'))
      .toMatchObject({ gaiaSourceId: '6060', binding: 'reviewed' });
  });

  it('binds a row the sources reach', () => {
    const filled = buildMembership({
      ...input,
      tables: { ...tables, hipToSource: new Map([...tables.hipToSource, [70, '7070']]) },
    });
    expect(filled.rows.find((r) => r.hip === 70))
      .toMatchObject({ gaiaSourceId: '7070', binding: 'crosswalk_gated' });
    expect(derivation(filled).bound).toBe(4);
    expect(spineQueue(filled)).toHaveLength(0);
  });

  it('queues a contested row, ships its winner, and honours a disposition', () => {
    const contestedInput = {
      ...input,
      tables: {
        ...tables,
        hipToSource: new Map([...tables.hipToSource, [70, '7070']]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['7071', { oid: 0, hip: 70, tyc: null, gj: null }]]),
      },
    };
    const contested = buildMembership(contestedInput);
    expect(contested.rows.find((r) => r.hip === 70))
      .toMatchObject({ gaiaSourceId: '7070', binding: 'crosswalk_gated' });
    expect(contested.bindingReview).toContainEqual(expect.objectContaining({
      hip: '70', verdict: 'contested', derived_source_id: '7070', candidates: 'hip:7070|simbad:7071',
    }));
    const key = bindingReviewKey({ tyc: '', hip: '70', hd: '70000', gl: '' });
    const settled = buildMembership({
      ...contestedInput,
      dispositions: new Map([[key, disposition({
        tyc: '', hip: '70', hd: '70000', derived_source_id: '7070',
        keep_source_id: '7071', basis: 'gaia_photometry',
      })]]),
    });
    expect(settled.rows.find((r) => r.hip === 70)).toMatchObject({ gaiaSourceId: '7071', binding: 'reviewed' });
    expect(totals(settled).dispositions).toEqual({ derived: 0, other: 1, none: 0 });
  });

  // The counterpart to the test above, and the reason the derivation weighs
  // the candidates behind its winner: a rival the magnitude gate refuses is
  // not a disagreement, so the row is an ordinary fill and no human is asked
  // to adjudicate it. Gl 864 shipped as a `contested` review row on exactly
  // this shape — its rival was 3.9 mag below the star.
  it('binds rather than queues where the gate refuses the runner-up', () => {
    const settled = buildMembership({
      ...input,
      tables: {
        ...tables,
        hipToSource: new Map([...tables.hipToSource, [70, '7070']]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['7071', { oid: 0, hip: 70, tyc: null, gj: null }]]),
      },
      evidence: gateEvidence(tables, new Map([['7070', 5.0], ['7071', 12.0]]), printedHipTable([[70, 5.0]]), null),
    });
    expect(settled.rows.find((r) => r.hip === 70))
      .toMatchObject({ gaiaSourceId: '7070', binding: 'crosswalk_gated' });
    expect(derivation(settled)).toMatchObject({ bound: 4, contested: 0 });
    expect(spineQueue(settled)).toHaveLength(0);
  });

  it('withholds a derived source from every row that reaches it', () => {
    const colliding = buildMembership({
      ...input,
      tables: { ...tables, hipToSource: new Map([...tables.hipToSource, [70, '111']]) },
    });
    expect(colliding.rows.find((r) => r.hip === 70))
      .toMatchObject({ gaiaSourceId: null, binding: 'none' });
    expect(colliding.rows.find((r) => r.tyc === '1-1-1')?.gaiaSourceId).toBeNull();
    expect(colliding.bindingReview).toContainEqual(expect.objectContaining({
      hip: '70', verdict: 'collision', derived_source_id: '111',
    }));
    expect(derivation(colliding).collision).toBe(2);
  });

  // Both gates run through the one `weighBinding` the overlay gate calls:
  // a candidate whose G sits more than a magnitude below the printed V is not
  // the star, and the derivation falls through to the next source.
  it('refuses a candidate the magnitude gate rejects and falls through', () => {
    const gated = buildMembership({
      ...input,
      spine: [...spine, spineRow({ tyc: '6-6-1', hip: '60', hd: '600' })],
      tables: {
        ...tables,
        hipI239: new Set([...tables.hipI239, 60]),
        tycToSource: new Map([...tycToSource, ['6-6-1', '6061']]),
        hipToSource: new Map([...tables.hipToSource, [60, '6062']]),
      },
      evidence: gateEvidence(tables, new Map([['6061', 12.0], ['6062', 5.1], ['333', 8.5]]), printedHipTable([[60, 5.0]]), null),
    });
    expect(gated.rows.find((r) => r.tyc === '6-6-1'))
      .toMatchObject({ gaiaSourceId: '6062', binding: 'crosswalk_gated' });
    expect([codes(gated)['binding.gate-mag'], codes(gated)['binding.gate-sibling']]).toEqual([1, 0]);
    expect(leads(gated).hip).toBe(2);
    expect(gated.lineage.filter((r) => r.code === 'membership.binding.unweighed-no-pulled-row' && r.key.startsWith('spine:'))).toEqual([]);
  });

  // The merge keys on the binding the derivation settled, so a fill takes the
  // labels the overlay hangs on the source the record is NOW bound to. Keyed on
  // the frozen cell this row would reach no overlay entry at all.
  it('labels a bound row from the source it derived', () => {
    const filled = buildMembership({
      ...withTables({
        ...tables,
        iv25: [...tables.iv25, { tyc: '4-4-1', hd: 400, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
        hipI239: new Set([...tables.hipI239, 44]),
        tycho2: new Map([...tables.tycho2, ['4-4-1', tycho2(11)]]),
        tycToSource: new Map([...tycToSource, ['4-4-1', '1616']]),
      }),
      spine: [...spine, spineRow({ tyc: '4-4-1', hd: '400' })],
      overlay: new Map([...overlay, ['1616', entry({ hd: [400], hip: [44] })]]),
    });
    expect(filled.rows.find((r) => r.tyc === '4-4-1'))
      .toMatchObject({ gaiaSourceId: '1616', hd: 400, hip: 44, binding: 'crosswalk_gated' });
    expect(derivation(filled).bound).toBe(4);
    expect(filled.flips).toContainEqual(expect.objectContaining({
      sourceId: '1616', field: 'hip', spine: '', applied: '44', disposition: 'added',
    }));
  });

  // The display cell is not privileged: when it is the cell no primary
  // attests, the first alias that survives takes its place rather than the
  // record shipping HD-less beside an HD a primary does publish.
  it('promotes a surviving hd alias into the display cell', () => {
    const promoted = buildMembership({
      ...input,
      spine: [...spine, spineRow({ tyc: '5-5-1', hd: '70002', gaia_source_id: '1515' })],
      tables: {
        ...tables,
        hdI239: new Set([70003]),
        tycToSource: new Map([...tycToSource, ['5-5-1', '1515']]),
      },
      overlay: new Map([...overlay, ['1515', entry({ hd: [70002, 70003] })]]),
    });
    expect(promoted.rows.find((r) => r.tyc === '5-5-1')).toMatchObject({ hd: 70003 });
    expect(promoted.labelDrops).toContainEqual(expect.objectContaining({
      cell: 'hd', value: 70002, reason: 'hd_unattested',
    }));
  });

  describe('an HD I/239 and SIMBAD both give to another spine HIP', () => {
    const withOther = (t: Partial<PrimaryTables>) => buildMembership({
      ...withTables({
        ...tables,
        hdI239: new Set([70100]),
        i239HipHd: new Map([[71, 70100]]),
        simbadHdsByHip: new Map([[71, new Set([70100])]]),
        ...t,
      }),
      spine: [...spine, spineRow({ hip: '72', hd: '70100' }), spineRow({ hip: '71', hd: '70100' })],
    });

    it('leaves the record whose own HIP I/239 prints no HD for', () => {
      const built = withOther({});
      expect(built.rows.find((r) => r.hip === 72)).toMatchObject({ hd: null });
      expect(built.rows.find((r) => r.hip === 71)).toMatchObject({ hd: 70100 });
      expect(built.labelDrops).toContainEqual(expect.objectContaining({
        hip: 72, cell: 'hd', value: 70100, reason: 'hd_other_hip',
      }));
    });

    it.each([
      ['I/239 prints an HD for the record\'s own HIP', { i239HipHd: new Map([[71, 70100], [72, 70101]]) }],
      ['SIMBAD gives the other HIP another HD', { simbadHdsByHip: new Map([[71, new Set([70109])]]) }],
      ['no spine record carries the other HIP', { i239HipHd: new Map([[73, 70100]]), simbadHdsByHip: new Map([[73, new Set([70100])]]) }],
    ])('keeps the HD where %s', (_, t) => {
      const built = withOther(t);
      expect(built.rows.find((r) => r.hip === 72)).toMatchObject({ hd: 70100 });
      expect(built.labelDrops.some((d) => d.reason === 'hd_other_hip')).toBe(false);
      expect(codes(built)['label-drop.not-taken.hd-simbad-silent']).toBe(0);
    });

    it('keeps the HD, and says so in lineage, where SIMBAD\'s pull holds no object for the other HIP', () => {
      const built = withOther({ simbadHdsByHip: new Map<number, Set<number>>() });
      expect(built.rows.find((r) => r.hip === 72)).toMatchObject({ hd: 70100 });
      expect(built.labelDrops.some((d) => d.reason === 'hd_other_hip')).toBe(false);
      expect(codes(built)['label-drop.not-taken.hd-simbad-silent']).toBe(1);
    });

    it('keeps the HD where the other HIP\'s record ships a different HD', () => {
      const built = buildMembership({
        ...withTables({
          ...tables,
          hdI239: new Set([70100, 70101]),
          i239HipHd: new Map([[71, 70100]]),
          simbadHdsByHip: new Map([[71, new Set([70100])]]),
        }),
        spine: [...spine, spineRow({ hip: '72', hd: '70100' }), spineRow({ hip: '71', hd: '70101' })],
      });
      expect(built.rows.find((r) => r.hip === 72)).toMatchObject({ hd: 70100 });
      expect(built.labelDrops.some((d) => d.reason === 'hd_other_hip')).toBe(false);
    });
  });

  it('drops the spine labels no primary attests onto the label ledger', () => {
    const row = result.rows.find((r) => r.hip === 70)!;
    expect(row).toMatchObject({ hd: null, flam: null, routes: 'hip:i239' });
    expect(result.labelDrops).toEqual([
      { tyc: null, hip: 70, hd: null, gl: null, gaiaSourceId: null, cell: 'hd', value: 70000, reason: 'hd_unattested' },
      { tyc: null, hip: 70, hd: null, gl: null, gaiaSourceId: null, cell: 'flam', value: 5, reason: 'flamsteed_unattested' },
    ]);
    expect(totals(result).labelDropsByReason).toEqual({ flamsteed_unattested: 1, hd_unattested: 1, hd_other_hip: 0 });
  });

  it('leaves an empty Flamsteed cell empty whatever SIMBAD numbers the star', () => {
    expect(result.rows.find((r) => r.hip === 20)).toMatchObject({ flam: null, routes: 'hip:i239|gl:cns5' });
    expect(result.rows.find((r) => r.hip === 40)!.flam).toBeNull();
    expect(result.rows.find((r) => r.hd === 200500)!.flam).toBeNull();
  });

  it('ledgers the SIMBAD numbers the rule refuses on a catalogue star, and only those', () => {
    expect(result.flamsteedRefusals).toEqual([{
      simbadOid: 1, hip: '10', hd: '', designation: '9 Cas',
      reason: 'beyond_iv27a_range', evidence: 'IV/27A\'s highest Cas Flamsteed number is 7',
    }]);
    expect(result.derived.flamsteedRefusals).toBe(1);
  });

  it('refuses a row no source reaches, and queues nothing', () => {
    const row = byTyc.get('9-8-1')!;
    expect(row.gaiaSourceId).toBeNull();
    expect(row.binding).toBe('none');
    expect(spineQueue(result)).toEqual([]);
  });

  it('queues a contested addition group as a contested spine row is queued', () => {
    expect(result.bindingReview.map((r) => [r.tyc, r.verdict])).toEqual([[CONTESTED_ADDITION_TYC, 'contested']]);
    expect(totals(result).reviewByVerdict).toEqual({ contested: 1, collision: 0, unconfirmed: 0, disposed: 0 });
    expect(derivation(result).contested).toBe(0);
  });

  describe('an unconfirmed identity witness', () => {
    const unconfirmedInput = {
      ...input,
      spine: [...spine, spineRow({ hip: '60', hd: '600' })],
      tables: {
        ...tables,
        hipI239: new Set([...tables.hipI239, 60]),
        hipToSource: new Map([...tables.hipToSource, [60, '6062']]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['6062', { oid: 0, hip: 60, tyc: null, gj: null }]]),
      },
      evidence: gateEvidence(tables, new Map([['6062', 8.0]]), printedHipTable([[60, 5.0]]), null),
      magnitudeTerm: { keptSourceIds: new Set(['6062']), keptNearHip: new Map(), nearHipSourceIds: new Set<string>(), counts: { rows: 1, kept: 1, above_floor: 0, no_v: 0 } },
    };
    const key = bindingReviewKey({ tyc: '', hip: '60', hd: '600', gl: '' });
    const hip60 = (r: MembershipResult) => r.bindingReview.filter((row) => row.hip === '60');

    it('queues where the magnitude term admits the source SIMBAD names', () => {
      const queued = buildMembership(unconfirmedInput);
      expect(hip60(queued)).toEqual([expect.objectContaining({
        verdict: 'unconfirmed', derived_source_id: '', identity_source_id: '6062', identity_g: '8.000', identity_separation_arcsec: '',
      })]);
      expect(codes(queued)['binding.unconfirmed']).toBe(1);
    });

    it('records the blend the gate refused on beside the witness', () => {
      const [witness] = buildMembership(unconfirmedInput).lineage.filter((r) => r.code === 'membership.binding.identity-witness');
      expect(JSON.parse(witness.params)).toEqual({ source_id: '6062', separation_arcsec: '', g_mag: '8.000', v_mag: '5.000' });
    });

    it("letters the queue row from the named source's WDS cross-ID", () => {
      const wdsXids = {
        bySource: new Map([['6062', [{ wdsId: '00001+0001', component: 'A' }]]]),
        byHip: new Map(), primarySourceLetterByWds: new Map(),
      };
      const lettered = buildMembership({
        ...unconfirmedInput,
        evidence: bindingEvidence(new Map([['6062', 8.0]]), wdsXids, printedVLookups(printedHipTable([[60, 5.0]]), tables.tycho2, tables.gliese), null),
      });
      const [queued] = lettered.lineage.filter((r) => r.code === 'membership.binding.unconfirmed');
      expect(JSON.parse(queued.params)).toMatchObject({ source_letters: '00001+0001:A' });
    });

    it('leaves the queue as disposed once a disposition settles it on no source', () => {
      const settled = buildMembership({
        ...unconfirmedInput,
        dispositions: new Map([[key, disposition({
          tyc: '', hip: '60', hd: '600', keep_source_id: '', basis: 'tycho2_position',
        })]]),
      });
      expect(hip60(settled).map((r) => r.verdict)).toEqual(['disposed']);
      expect(codes(settled)['binding.unconfirmed']).toBe(0);
      expect(codes(settled)['disposition.none.settled']).toBe(1);
    });
  });

  it('carries the label merge onto the row and attests the merged cells', () => {
    const row = byTyc.get('1-1-1')!;
    expect(row.hr).toBe(1);
    expect(row.flam).toBe(1);
    expect(row.routes).toBe('hd:iv25|hr:v50|hip:i239|flam:iv27a|tyc:tycho2');
    expect(result.flips.map((f) => `${f.field}:${f.applied}:${f.disposition}`).sort())
      .toEqual(['flam:1:added', 'hr:1:added']);
  });

  it('puts Sol first, on its own term alone', () => {
    expect(result.rows[0]).toMatchObject({ term: 'sol', binding: 'none', routes: '' });
    expect(manifestDesignations(result.rows[0])).toEqual(['sol:sun']);
  });
});

function correction(cells: Partial<SpineCorrectionRow>): SpineCorrectionRow {
  return {
    tyc: '', hip: '', hd: '', gl: '', op: 'set', cell: 'tyc', value: '',
    evidence: 'measured', ...cells,
  } as SpineCorrectionRow;
}

// The spine is frozen, so a merge decision review finds wrong is corrected by a
// committed row here — the one class of defect no other curated file covers.
describe('spine corrections', () => {
  it('derives and attests a set cell from the corrected value, not the frozen one', () => {
    const fixed = buildMembership({
      ...input,
      tables: { ...tables, tycToSource: new Map([...tycToSource, ['1-9-1', '999']]) },
      corrections: [correction({ tyc: '1-2-1', hd: '5', cell: 'tyc', value: '1-9-1' })],
    });
    const row = fixed.rows.find((r) => r.hd === 5)!;
    expect(row).toMatchObject({ tyc: '1-9-1', gaiaSourceId: '999' });
    expect(fixed.derived['spineCellsCorrected.tyc']).toBe(1);
    expect(codes(fixed).fold).toBe(0);
  });

  it('folds a duplicate row onto its survivor and leaves the survivor keying it', () => {
    const twin = spineRow({ gl: 'Gl 165A', gaia_source_id: '333' });
    const folded = buildMembership({
      ...input,
      spine: [...spine, twin],
      corrections: [correction({
        gl: 'Gl 165A', op: 'fold', cell: '',
        value: bindingReviewKey({ tyc: '7-7-1', hip: '20', hd: '', gl: 'Gl 165A' }),
      })],
    });
    expect(codes(folded).fold).toBe(1);
    expect(folded.rows.filter((r) => r.gl === 'Gl 165A')).toHaveLength(1);
    expect(folded.rows.find((r) => r.gl === 'Gl 165A'))
      .toMatchObject({ hip: 20, gaiaSourceId: '333' });
    expect(totals(folded).manifestRows).toBe(totals(result).manifestRows);
  });

  // The fold asserts a merge, so the survivor has to answer to everything the
  // folded row did — otherwise it is a silent record drop.
  it('refuses a fold whose survivor does not answer to the folded designations', () => {
    const twin = spineRow({ hd: '4242', gl: 'Gl 165A' });
    expect(() => buildMembership({
      ...input,
      spine: [...spine, twin],
      tables: { ...tables, hdI239: new Set([4242]) },
      corrections: [correction({
        hd: '4242', gl: 'Gl 165A', op: 'fold', cell: '',
        value: bindingReviewKey({ tyc: '7-7-1', hip: '20', hd: '', gl: 'Gl 165A' }),
      })],
    })).toThrow(/loses hd:4242/);
  });

  it('refuses a key no spine row carries, rather than silently doing nothing', () => {
    expect(() => buildMembership({
      ...input,
      corrections: [correction({ tyc: '404-404-1', cell: 'tyc', value: '1-9-1' })],
    })).toThrow(/matches no spine row/);
  });

  it('refuses a set writing the value the spine already states', () => {
    expect(() => buildMembership({
      ...input,
      corrections: [correction({ tyc: '1-2-1', hd: '5', cell: 'tyc', value: '1-2-1' })],
    })).toThrow(/the value the spine already states/);
  });

  it('refuses a fold onto a row that is itself folded', () => {
    expect(() => buildMembership({
      ...input,
      spine: [
        ...spine,
        spineRow({ gl: 'Gl 165B', gaia_source_id: '444' }),
        spineRow({ gl: 'Gl 165C', gaia_source_id: '555' }),
      ],
      corrections: [
        correction({
          gl: 'Gl 165C', op: 'fold', cell: '',
          value: bindingReviewKey({ tyc: '', hip: '', hd: '', gl: 'Gl 165B' }),
        }),
        correction({
          gl: 'Gl 165B', op: 'fold', cell: '',
          value: bindingReviewKey({ tyc: '7-7-1', hip: '20', hd: '', gl: 'Gl 165A' }),
        }),
      ],
    })).toThrow(/a fold target is itself folded/);
  });

  // What makes spine-corrections' empty-key refusal necessary: the empty key
  // resolves, to the Sun, rather than failing to match.
  it('keys Sol on the empty key', () => {
    expect(bindingReviewKey(spine[0])).toBe(bindingReviewKey({
      tyc: '', hip: '', hd: '', gl: '',
    }));
  });
});

describe('buildMembership — the additions', () => {
  it('enumerates every addition item\'s cells off the primaries and the spine alone', () => {
    const cells = additionItemCells(tables, spine);
    expect(cells).toContainEqual({ tyc: '2-3-1', hip: '', gl: '' });
    expect(cells).toContainEqual({ tyc: '', hip: '40', gl: '' });
    expect(cells).toContainEqual({ tyc: '', hip: '', gl: 'GJ 10001' });
    expect(cells.filter((c) => c.tyc === '1-1-1')).toEqual([]);
    expect(cells).toHaveLength(12 + 3 + 3); // IV/25 TYCs, I/239 HIPs, CNS5 rows the spine lacks
  });

  it('admits an IV/25 star and merges the HIP Tycho-2 names for it into one row', () => {
    const row = byTyc.get('2-1-1')!;
    expect(row).toMatchObject({
      hip: 30, hd: 60, hr: 2, flam: 7, gaiaSourceId: '444', binding: 'crosswalk_gated',
    });
    expect(row.routes).toBe('hd:iv25|hr:v50|hip:i239|flam:iv27a|tyc:tycho2');
    expect(result.rows.filter((r) => r.hip === 30)).toHaveLength(1);
  });

  it('ledgers each admitted row under the record-parity reason its designation earns', () => {
    const reasons = new Map(result.ledger.map((l) => [recordKey(l), l.reason]));
    expect(reasons.get(recordKey(byTyc.get('2-1-1')!))).toBe('admitted:hd_link_gap');
    expect(reasons.get(recordKey(byTyc.get('2-2-1')!))).toBe('admitted:hd_omitted');
    const hip40 = result.rows.find((r) => r.hip === 40)!;
    expect(reasons.get(recordKey(hip40))).toBe('admitted:hip_omitted');
    const gj = result.rows.find((r) => r.gl === 'GJ 10001')!;
    expect(reasons.get(recordKey(gj))).toBe('admitted:cns5_census');
    expect(gj.gaiaSourceId).toBe('555');
    expect(totals(result).additionsByReason).toEqual({
      'admitted:hd_link_gap': 8, 'admitted:hd_omitted': 1,
      'admitted:hip_omitted': 1, 'admitted:cns5_census': 2,
    });
    for (const l of result.ledger) {
      expect(
        (ADDITION_REASONS as readonly string[]).includes(l.reason)
          || l.reason.startsWith(COMPONENT_REASON_PREFIX),
      ).toBe(true);
    }
  });

  it('resolves a TYC carrying only a spine record\'s HD onto that record, not into a row', () => {
    expect(byTyc.has('2-3-1')).toBe(false);
    expect(result.ledger).toContainEqual({
      tyc: '2-3-1', hip: null, hd: 100001, gl: null, gaiaSourceId: null, reason: 'component:hd:100001',
    });
    expect(codes(result).component).toBe(4);
  });

  // IV/25 resolving one HD onto two Tycho-2 stars, neither on the spine: the
  // second is a component of the first, never a second record answering to the
  // same designation — which would key no SID for either (/docs/sid.md#41-same-as-equivalence-graph).
  it('admits one record per designation when two groups arrive with the same HD', () => {
    expect(byTyc.has('2-6-1')).toBe(false);
    expect(result.ledger).toContainEqual({
      tyc: '2-6-1', hip: null, hd: 60, gl: null, gaiaSourceId: null, reason: 'component:hd:60',
    });
    expect(byTyc.get('2-1-1')?.hd).toBe(60);
    expect(result.derived.sharedDesignations).toBe(0);
  });

  // The contested designation goes to the component a gated walk bound, not to
  // the lower TYC: the other would park for want of the parallax this one has.
  it('gives a contested designation to the group whose binding survives', () => {
    expect(byTyc.get('2-8-1')).toMatchObject({ hd: 70, gaiaSourceId: '1010' });
    expect(byTyc.has('2-7-1')).toBe(false);
    expect(result.ledger).toContainEqual({
      tyc: '2-7-1', hip: null, hd: 70, gl: null, gaiaSourceId: null, reason: 'component:hd:70',
    });
  });

  it('gives a designation both groups bind to the one whose source has a parallax (HD 86269)', () => {
    const pair = (publishesGaiaParallax: (sourceId: string) => boolean) => buildMembership({
      ...withTables({
        ...tables,
        iv25: [...tables.iv25, { tyc: '6-1-1', hd: 90, nHd: 1, nTyc: 2, statedBy: 'iv25' as const }, { tyc: '6-2-1', hd: 90, nHd: 1, nTyc: 2, statedBy: 'iv25' as const }],
        tycho2: new Map([...tables.tycho2, ['6-1-1', tycho2(9)], ['6-2-1', tycho2(9)]]),
        tycToSource: new Map([...tycToSource, ['6-1-1', '6101'], ['6-2-1', '6201']]),
      }),
      publishesGaiaParallax,
    });
    const holder = (r: ReturnType<typeof pair>) => r.rows.find((row) => row.hd === 90)?.tyc;
    expect(holder(pair((id) => id !== '6101'))).toBe('6-2-1');
    expect(holder(pair(() => true))).toBe('6-1-1');
  });

  it('leaves the source empty where the walk binds a spine record\'s own source', () => {
    expect(byTyc.get('2-4-1')).toMatchObject({ hd: 61, gaiaSourceId: null, binding: 'none' });
    expect(codes(result)['addition-binding.on-spine']).toBe(1);
  });

  it('leaves the source empty where the gate refused the binding', () => {
    expect(byTyc.get('2-5-1')).toMatchObject({ hd: 62, gaiaSourceId: null });
    expect(codes(result)['addition-binding.refused']).toBe(1);
  });

  // Two census rows under one GJ number are one star, and the second resolves
  // onto the first — the anchor naming that record's own cell. A component
  // letter is a different star and keeps its own record (GJ 3131B is not
  // GJ 3131A), so the guard is keyed on the normalised GJ, letter included.
  it('resolves a second census row under one GJ onto the first', () => {
    expect(result.rows.filter((r) => r.gl === 'GJ 10002')).toHaveLength(1);
    expect(result.ledger).toContainEqual({
      tyc: null, hip: null, hd: null, gl: 'GJ 10002', gaiaSourceId: null,
      reason: 'component:gl:GJ_10002',
    });
  });

  it('leaves a source no group takes where two groups reach it', () => {
    expect(byTyc.get('3-1-1')).toMatchObject({ hd: 80, gaiaSourceId: null });
    expect(byTyc.get('3-2-1')).toMatchObject({ hd: 81, gaiaSourceId: null });
    expect(codes(result)['addition-binding.shared']).toBe(2);
  });

  // The HD route (/docs/catalog-driver.md#4-how-hd-reaches-gaia) carries label authority; the source follows it too.
  it("takes the TYC route's source where the HIP route binds another", () => {
    expect(byTyc.get('3-3-1')).toMatchObject({ hip: 50, gaiaSourceId: '1313' });
    expect(codes(result)['addition-binding.route-disagree']).toBe(1);
  });

  it('binds an addition through SIMBAD and dedupes the magnitude term against it', () => {
    const viaSimbad = buildMembership({
      ...withTables({
        ...tables,
        iv25: [...tables.iv25, { tyc: '5-5-1', hd: 500, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
        tycho2: new Map([...tables.tycho2, ['5-5-1', tycho2(9)]]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['5050', { oid: 0, hip: null, tyc: '5-5-1', gj: null }]]),
      }),
      magnitudeTerm: {
        keptSourceIds: new Set(['5050', '777']),
        keptNearHip: new Map(),
        nearHipSourceIds: new Set<string>(),
        counts: { rows: 2, kept: 2, above_floor: 0, no_v: 0 },
      },
    });
    expect(viaSimbad.rows.find((r) => r.tyc === '5-5-1'))
      .toMatchObject({ hd: 500, gaiaSourceId: '5050', binding: 'simbad_corroborated' });
    expect(viaSimbad.rows.filter((r) => r.gaiaSourceId === '5050')).toHaveLength(1);
    expect(totals(viaSimbad).magnitudeRows).toBe(1);
    expect(ownCandidates(viaSimbad))
      .toEqual({ refused_mag: 1, refused_sibling: 0, withheld: 0, runner_up: 0, component: 0 });
    const magnitude = viaSimbad.lineage.filter((r) => r.code.startsWith('membership.admit.magnitude.'));
    expect(magnitude.map((r) => [r.key, r.code, r.evidence.length]))
      .toEqual([['gaia-dr3:777', 'membership.admit.magnitude.refused-mag', 1]]);
    const lines = viaSimbad.lineage.map((r) => stageLineageLine(MEMBERSHIP_CODES, r));
    const [own] = invariantViolations(MEMBERSHIP_INVARIANTS, lines);
    expect(own.rows).toEqual([]);
  });

  // 44 Boo's shape: the derivation reaches the companion's source, review
  // declines it as the other component, and the companion keeps its own record.
  it('reads a source a pair_component disposition declines as the record\'s component, not a withheld binding', () => {
    const key = bindingReviewKey({ tyc: '1-2-1', hip: '', hd: '5', gl: '' });
    const declined = (basis: BindingDispositionRow['basis']) => buildMembership({
      ...input,
      dispositions: new Map([[key, disposition({
        tyc: '1-2-1', hd: '5', derived_source_id: '222', keep_source_id: '', basis,
      })]]),
      magnitudeTerm: { keptSourceIds: new Set(['222']), keptNearHip: new Map(), nearHipSourceIds: new Set<string>(), counts: { rows: 1, kept: 1, above_floor: 0, no_v: 0 } },
    });
    const component = declined('pair_component');
    expect(component.rows.filter((r) => r.gaiaSourceId === '222')).toHaveLength(1);
    expect(codes(component)['admit.magnitude.component']).toBe(1);
    const lines = component.lineage.map((r) => stageLineageLine(MEMBERSHIP_CODES, r));
    expect(invariantViolations(MEMBERSHIP_INVARIANTS, lines)[0].rows).toEqual([]);
    expect(codes(declined('tycho2_position'))['admit.magnitude.withheld']).toBe(1);
  });

  it('fails the own-candidate invariant on a withheld source, naming the row', () => {
    const seeded = stageLineageLine(MEMBERSHIP_CODES, membershipLineageRow({
      key: 'gaia-dr3:42', outcome: { kind: 'admit-magnitude', ownCandidate: { reason: 'withheld', of: 'spine:7' } },
    }));
    const [own] = invariantViolations(MEMBERSHIP_INVARIANTS, [seeded]);
    expect(own.rows.map((r) => [r.key, r.evidence])).toEqual([['gaia-dr3:42', ['spine:7']]]);
  });

  it('groups a HIP item with the TYC item whose derived source it shares', () => {
    const oneStar = buildMembership({
      ...withTables({
        ...tables,
        iv25: [...tables.iv25, { tyc: '5-6-1', hd: 501, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
        hipI239: new Set([...tables.hipI239, 61]),
        tycho2: new Map([...tables.tycho2, ['5-6-1', tycho2(9)]]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['5151', { oid: 0, hip: 61, tyc: '5-6-1', gj: null }]]),
      }),
    });
    expect(oneStar.rows.filter((r) => r.gaiaSourceId === '5151'))
      .toEqual([expect.objectContaining({ tyc: '5-6-1', hd: 501, hip: 61 })]);
    expect(codes(oneStar)['addition-binding.shared']).toBe(codes(result)['addition-binding.shared']);
  });

  // The TYC item and the merged group each weigh 5151 against Tycho-2's V with
  // no pulled row; the HIP item has no printed V to weigh it against.
  it('names an unpulled candidate the item and group derivations weigh, once per record, and fails on it', () => {
    const oneStar = buildMembership({
      ...withTables({
        ...tables,
        iv25: [...tables.iv25, { tyc: '5-6-1', hd: 501, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
        hipI239: new Set([...tables.hipI239, 61]),
        tycho2: new Map([...tables.tycho2, ['5-6-1', { ...tycho2(9), btMag: 9.2 }]]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['5151', { oid: 0, hip: 61, tyc: '5-6-1', gj: null }]]),
      }),
    });
    const unweighed = (r: LineageRow): boolean => r.code === 'membership.binding.unweighed-no-pulled-row';
    const of5151 = (r: LineageRow): boolean => unweighed(r) && paramsOf(r).source_id === '5151';
    expect(result.lineage.filter(of5151)).toEqual([]);
    const rows = oneStar.lineage.filter(of5151);
    expect(rows.map((r) => [r.key, paramsOf(r).source_id, r.evidence])).toEqual([['iv25:5-6-1', '5151', []]]);
    const lines = oneStar.lineage.map((r) => stageLineageLine(MEMBERSHIP_CODES, r));
    const named = invariantViolations(MEMBERSHIP_INVARIANTS, lines).flatMap((v) => v.rows);
    expect(named.filter(of5151).map((r) => r.key)).toEqual(['iv25:5-6-1']);
  });

  it('cites the non-anchor item whose own derivation weighed the unpulled source', () => {
    const t = {
      ...tables,
      iv25: [...tables.iv25, { tyc: '5-6-1', hd: 501, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
      hipI239: new Set([...tables.hipI239, 61]),
      tycho2: new Map([...tables.tycho2, ['5-6-1', { ...tycho2(9), btMag: 9.2 }]]),
      simbadBySourceId: new Map([...tables.simbadBySourceId, ['5151', { oid: 0, hip: 61, tyc: '5-6-1', gj: null }]]),
    };
    const oneStar = buildMembership({ ...withTables(t), evidence: gateEvidence(t, undefined, printedHipTable([[61, 9.0]])) });
    const rows = oneStar.lineage
      .filter((r) => r.code === 'membership.binding.unweighed-no-pulled-row' && paramsOf(r).source_id === '5151');
    expect(rows.map((r) => [r.key, r.evidence])).toEqual([['iv25:5-6-1', ['i239:61']]]);
  });

  it('writes the spine derivation\'s unpulled candidate, and the invariant names its record', () => {
    const spineRows = result.lineage.filter((r) => r.code === 'membership.binding.unweighed-no-pulled-row'
      && r.key.startsWith('spine:'));
    expect(spineRows.map((r) => [r.key, paramsOf(r).source_id])).toEqual([['spine:6', '333']]);
    const lines = result.lineage.map((r) => stageLineageLine(MEMBERSHIP_CODES, r));
    const named = invariantViolations(MEMBERSHIP_INVARIANTS, lines).flatMap((v) => v.rows);
    expect(named.map((r) => r.key)).toContain('spine:6');
  });

  it('counts an admitted addition whose winner has a passing runner-up as contested', () => {
    const twoSources = buildMembership({
      ...withTables({
        ...tables,
        iv25: [...tables.iv25, { tyc: '5-7-1', hd: 502, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
        tycho2: new Map([...tables.tycho2, ['5-7-1', tycho2(9)]]),
        tycToSource: new Map([...tycToSource, ['5-7-1', '5171']]),
        simbadBySourceId: new Map([...tables.simbadBySourceId, ['5172', { oid: 0, hip: null, tyc: '5-7-1', gj: null }]]),
      }),
    });
    expect(twoSources.rows.find((r) => r.tyc === '5-7-1')?.gaiaSourceId).toBe('5171');
    expect(codes(twoSources)['addition-binding.contested'] - codes(result)['addition-binding.contested']).toBe(1);
  });

  // Admitted, but one designation short: HD 5 is a spine record's, so the
  // record ships without a number the primaries publish for it.
  it('counts an admitted row the guard withheld a designation from', () => {
    expect(byTyc.get('3-4-1')).toMatchObject({ hd: 83, hdAlt: [] });
    expect(codes(result)['addition.blocked-designation']).toBe(1);
  });

  it('carries no duplicate source_id and keys every row on a classical designation', () => {
    const ids = result.rows.map((r) => r.gaiaSourceId).filter((s) => s !== null);
    expect(new Set(ids).size).toBe(ids.length);
    // Never the Gaia id alone: a group with no classical designation left is
    // ledgered, not admitted, so SID allocation keys every mint hd / hip / gl.
    for (const row of result.rows) {
      expect(manifestDesignations(row).filter((d) => !d.startsWith('gaia_dr3:')).length)
        .toBeGreaterThan(0);
    }
    expect(totals(result).manifestRows).toBe(18);
  });
});

// Record parity (/docs/catalog-driver.md#61-record-parity) forbids a silent drop, and admission reads one item per cohort: a
// group holding two would leave a primary's row in no manifest row and on no
// ledger line. Two IV/25 TYCs naming one HIP is the shape that gets there.
describe('a group holding two items of one cohort', () => {
  it('refuses to build rather than admit the first and drop the rest', () => {
    const twoTycsOneHip: PrimaryTables = {
      ...tables,
      iv25: [...tables.iv25, { tyc: '4-1-1', hd: 90, nHd: 1, nTyc: 2, statedBy: 'iv25' as const },
        { tyc: '4-2-1', hd: 91, nHd: 1, nTyc: 2, statedBy: 'iv25' as const }],
      hipI239: new Set([...tables.hipI239, 60]),
      tycho2: new Map([...tables.tycho2,
        ['4-1-1', tycho2(11, 60)], ['4-2-1', tycho2(11, 60)]]),
    };
    expect(() => buildMembership(withTables(twoTycsOneHip)))
      .toThrow(/2 hd items \(tyc:4-1-1, tyc:4-2-1\)/);
  });
});

describe('codecs', () => {
  it('decodes a ledger reason only as an admitted reason or a component of a designation', () => {
    const ledger = (reason: string) => `tyc\thip\thd\tgl\tgaia_source_id\treason\n1-2-1\t\t5\t\t\t${reason}\n`;
    expect(ADDITIONS_LEDGER.parse(ledger('admitted:hd_omitted'))[0].reason).toBe('admitted:hd_omitted');
    expect(ADDITIONS_LEDGER.parse(ledger('component:hd:187260'))[0].reason).toBe('component:hd:187260');
    for (const bad of ['admitted:typo', 'component:', 'component:hd187260']) {
      expect(() => ADDITIONS_LEDGER.parse(ledger(bad))).toThrow(/additions-ledger\.tsv:2: reason ".*" is not one of/);
    }
  });

  it('round-trips the manifest, the ledger, the review queue and the label drops', () => {
    expect(MEMBERSHIP_MANIFEST.parse(MEMBERSHIP_MANIFEST.serialize(result.rows))).toEqual(result.rows);
    expect(BINDING_REVIEW.parse(BINDING_REVIEW.serialize(result.bindingReview)))
      .toEqual(result.bindingReview);
    const ledger = ADDITIONS_LEDGER.parse(ADDITIONS_LEDGER.serialize(result.ledger));
    expect(ledger).toHaveLength(result.ledger.length);
    expect(new Set(ledger.map(recordKey))).toEqual(new Set(result.ledger.map(recordKey)));
    const drops = LABEL_DROPS.parse(LABEL_DROPS.serialize(result.labelDrops));
    expect(new Set(drops.map((d) => JSON.stringify(d))))
      .toEqual(new Set(result.labelDrops.map((d) => JSON.stringify(d))));
  });

  it('refuses a manifest whose header is not the column list byte for byte', () => {
    expect(() => MEMBERSHIP_MANIFEST.parse('hip\ttyc\n')).toThrow(/header mismatch/);
  });

  // One reader behind all four codecs, so a short row throws wherever it lands
  // rather than parsing into blanks the ledger's key columns cannot tell from
  // a genuinely empty cell.
  it('refuses a row that does not carry every column', () => {
    const ledger = `${LEDGER_COLUMNS.join('\t')}\n`;
    expect(() => ADDITIONS_LEDGER.parse(`${ledger}1-1-1\t\t\n`)).toThrow(/3 cells, expected 6/);
    const drops = `${LABEL_DROP_COLUMNS.join('\t')}\n`;
    expect(() => LABEL_DROPS.parse(`${drops}1-1-1\t\t\n`)).toThrow(/3 cells, expected 8/);
  });

  it('refuses a malformed key cell or drop value, naming the file and line', () => {
    const ledger = `${LEDGER_COLUMNS.join('\t')}\n`;
    expect(() => ADDITIONS_LEDGER.parse(`${ledger}1-1-1\tx\t\t\t\tadmitted:hd_omitted\n`))
      .toThrow(new RegExp(`${ADDITIONS_LEDGER.file}:2: .*not an integer`));
    expect(() => ADDITIONS_LEDGER.parse(`${ledger}1-1-1\t\t\t\t01\tadmitted:hd_omitted\n`))
      .toThrow(new RegExp(`${ADDITIONS_LEDGER.file}:2:`));
    const drops = `${LABEL_DROP_COLUMNS.join('\t')}\n`;
    expect(() => LABEL_DROPS.parse(`${drops}\t70\t\t\t\thd\t\thd_unattested\n`))
      .toThrow(new RegExp(`${LABEL_DROPS.file}:2: value`));
    expect(() => LABEL_DROPS.parse(`${drops}\t70\t\t\t\tbayer\t5\thd_unattested\n`))
      .toThrow(new RegExp(`${LABEL_DROPS.file}:2: cell`));
  });

  it('refuses a label-drop lineage row whose cell or value the ledger cannot carry', () => {
    const key = 'spine:9';
    const identity = new Map([[key, identityRow(key, { tyc: '', hip: '70', hd: '', gl: '', gaia_source_id: '' }, [])]]);
    const dropRow = (cell: string, value: string) => membershipLineageRow({
      key, outcome: { kind: 'label-drop', reason: 'hd_unattested', cell: cell as LabelDropCell, value },
    });
    expect(() => membershipLedgers([dropRow('hd', '')], identity)).toThrow(/spine:9's label drop: the value is empty/);
    expect(() => membershipLedgers([dropRow('bayer', '5')], identity)).toThrow(/spine:9's label drop: "bayer" is not one of hd \| flam/);
    expect(membershipLedgers([dropRow('hd', '70000')], identity).labelDrops).toEqual([{
      tyc: null, hip: 70, hd: null, gl: null, gaiaSourceId: null, cell: 'hd', value: 70000, reason: 'hd_unattested',
    }]);
  });

  it('builds the merge links from the primaries, writing every GJ in the record\'s form', () => {
    const gliese = glieseTsv(
      'Wo 9390\tA\t9.0\t\t\t\t\t\t300',
      'NN 3002\t\t9.0\t\t\t\t\t\t301',
    );
    const t: PrimaryTables = {
      ...tables,
      iv25: [...tables.iv25, { tyc: '4-1-1', hd: 300, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }, { tyc: '4-2-1', hd: 301, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
      cns5: [...tables.cns5, { cns5: 9, gj: '9390', gjComp: 'A', gaiaSourceId: null, hip: 90, astrometry: null }],
      gliese: parseGlieseTsv(gliese, GLIESE),
      tycho2: new Map([...tables.tycho2, ['4-1-1', tycho2(9, 90)], ['4-2-1', tycho2(9)]]),
    };
    const closePairWitnesses = { iv25Hds: () => undefined, simbadTycHd: new Map(), simbadObjectOf: () => undefined };
    const pairLinks = pairLinksFrom(t);
    const m = { ...pairLinks, ...labelLinksFrom(t, pairLinks.links), holders: shippedHolders([]), overrides: new Map(), closePairWitnesses, cellDispositions: new CellDispositions(), positional: { v70a: () => null, tycho2: () => undefined } };
    const shipsNothing = { tyc: null, hip: null, hd: null, hdAlt: [], hr: null, hrAlt: [], gl: null, gaiaSourceId: null, originKey: 'spine:0' };
    const derivedOnly = (row: SpineRow) => derivedOnlyDivergences(row, shipsNothing, m)
      .flatMap((d) => (d.kind === 'derived-only' ? [`${d.cell}:${d.value}`] : []));
    expect(derivedOnly(spineRow({ tyc: '4-1-1' }))).toEqual(['hip:90', 'hd:300', 'gl:GJ 9390A']);
    expect(derivedOnly(spineRow({ tyc: '4-2-1' }))).toEqual(['hd:301', 'gl:GJ 3002']);
    expect(derivedOnly(spineRow({ tyc: '2-1-1', hd: '60' }))).toEqual(['hip:30', 'hr:2']);
    expect(derivedOnly(spineRow({ tyc: '7-7-1', hip: '20' }))).toEqual(['gl:GJ 165AB']);
  });

  it('cites what HIP2\'s position found on an unwitnessed queue row', () => {
    const evidenceOf = (position: UnwitnessedPosition): string => (JSON.parse(membershipLineageRow({
      key: 'spine:9',
      outcome: { kind: 'merge', divergence: { kind: 'pair-review', hip: 70, entries: ['1-1-1', '1-1-2'], reason: 'unwitnessed', position } },
    }).params) as { evidence: string }).evidence;
    const separations = [{ tyc: '1-1-1', separationArcsec: 0.11 }, { tyc: '1-1-2', separationArcsec: 0.12 }];
    expect(evidenceOf({ kind: 'several', tycs: ['1-1-1', '1-1-2'], separations }))
      .toBe('unwitnessed; several; 1-1-1 0.110"|1-1-2 0.120"');
    expect(evidenceOf({ kind: 'no-hip2-position' })).toBe('unwitnessed; no-hip2-position');
  });

  it('ledgers every merge divergence but a confirmed pair and a move onto an entry, queues a review, and round-trips both', () => {
    const key = 'spine:9';
    const identity = new Map([[key, identityRow(key, { tyc: '1-1-1', hip: '70', hd: '', gl: '', gaia_source_id: '' }, [])]]);
    const merge = (divergence: MergeDivergence) => membershipLineageRow({ key, outcome: { kind: 'merge', divergence } });
    const ids = { tyc: '1-1-1', hip: 70, hd: null, gl: null, gaiaSourceId: null };
    const hip2Near = [{ tyc: '1-1-4', separationArcsec: 0.0134 }, { tyc: '1-1-1', separationArcsec: 2.81 }];
    const { mergeDivergence: ledger, pairReview } = membershipLedgers([
      merge({ kind: 'pair-confirmed', hip: 70, owner: '1-1-1', witness: { by: 'gaia', sourceId: '5' } }),
      merge({ kind: 'pair-moves', hip: 70, owner: '1-1-2', witness: { by: 'gaia', sourceId: '5' }, onto: 'entry' }),
      merge({ kind: 'pair-moves', hip: 70, owner: '1-1-3', witness: { by: 'gaia', sourceId: '5' }, onto: 'record' }),
      merge({ kind: 'pair-confirmed', hip: 70, owner: '1-1-1', witness: { by: 'position', separations: hip2Near } }),
      merge({ kind: 'pair-moves', hip: 70, owner: '1-1-2', witness: { by: 'position', separations: hip2Near }, onto: 'entry' }),
      merge({ kind: 'pair-moves', hip: 70, owner: '1-1-4', witness: { by: 'position', separations: hip2Near }, onto: 'record' }),
      merge({
        kind: 'pair-review', hip: 70, entries: ['1-1-1', '1-1-2'], reason: 'unwitnessed',
        position: { kind: 'several', tycs: ['1-1-1', '1-1-2'], separations: hip2Near },
      }),
      merge({ kind: 'derived-only', cell: 'hd', value: '400', verdict: { queued: 'no-rule', held: false } }),
      merge({ kind: 'derived-only', cell: 'hd', value: '401', verdict: { settled: 'shipped' } }),
      merge({
        kind: 'unlinked', cell: 'gl', witnessed: 'tyc+hip | gl', published: 'tyc | hip | gl',
        verdict: { queued: 'v70a-none' }, separations: [{ tyc: '1-1-1', separationArcsec: 20.71 }],
      }),
      merge({
        kind: 'unlinked', cell: 'gl', witnessed: 'tyc+hip | gl', published: 'tyc | hip | gl',
        verdict: { settled: 'v70a-position' }, separations: [{ tyc: '1-1-1', separationArcsec: 5.3 }],
      }),
    ], identity);
    expect(ledger).toHaveLength(4);
    expect(ledger).toEqual(expect.arrayContaining([
      { ...ids, divergence: 'pair_moves', cells: 'hip', derived: '1-1-3', evidence: '5' },
      { ...ids, divergence: 'pair_moves', cells: 'hip', derived: '1-1-4', evidence: '1-1-4 0.013"|1-1-1 2.810"' },
      { ...ids, divergence: 'derived_only', cells: 'hd', derived: '400', evidence: 'free; no-rule' },
      { ...ids, divergence: 'unlinked', cells: 'gl', derived: 'tyc+hip | gl', evidence: 'tyc | hip | gl; v70a-none; v70a 20.7"' },
    ]));
    expect(pairReview).toEqual([{ ...ids, entries: ['1-1-1', '1-1-2'], reason: 'unwitnessed' }]);
    const text = MERGE_DIVERGENCE.serialize(ledger);
    expect(MERGE_DIVERGENCE.serialize(MERGE_DIVERGENCE.parse(text))).toBe(text);
    const queue = PAIR_REVIEW.serialize(pairReview);
    expect(PAIR_REVIEW.serialize(PAIR_REVIEW.parse(queue))).toBe(queue);
  });

  it('parses dispositions under the closed enums, refusing an unstated basis or evidence', () => {
    const header = 'tyc\thip\thd\tgl\tderived_source_id\tkeep_source_id\tbasis\tevidence\n';
    const row = (rest: string): string => `${header}9-8-1\t\t40\t\t\t${rest}\n`;
    const parsed = parseBindingDispositionsTsv(row('888\ttycho2_position\tsep 0.1"'), FROM);
    expect(parsed.get(HD40_KEY)).toEqual(disposition({ evidence: 'sep 0.1"' }));
    expect(() => parseBindingDispositionsTsv(row('888\tguesswork\tx'), FROM)).toThrow(/basis/);
    expect(() => parseBindingDispositionsTsv(row('keep\ttycho2_position\tx'), FROM)).toThrow(/keep_source_id: "keep" is not a source_id/);
    expect(() => parseBindingDispositionsTsv(row('888\ttycho2_position\t'), FROM)).toThrow(/evidence/);
    expect(() => parseBindingDispositionsTsv(
      `${row('888\ttycho2_position\tx')}9-8-1\t\t40\t\t\t\ttycho2_position\ty\n`, FROM,
    )).toThrow(/duplicate/);
  });

  it('is deterministic across a re-run', () => {
    const again = buildMembership(input);
    expect(MEMBERSHIP_MANIFEST.serialize(again.rows)).toBe(MEMBERSHIP_MANIFEST.serialize(result.rows));
    expect(ADDITIONS_LEDGER.serialize(again.ledger)).toBe(ADDITIONS_LEDGER.serialize(result.ledger));
    expect(LABEL_DROPS.serialize(again.labelDrops)).toBe(LABEL_DROPS.serialize(result.labelDrops));
  });
});

describe('matchSpineToManifest', () => {
  // Rows 2 and 7 are a mutual HD swap: the merge moved HD 6 off the HIP 12
  // record onto its sibling and HD 7 the other way, as the overlay does for
  // resolved pairs whose components AT-HYG had crossed.
  const manifest = [
    manifestRow({ term: 'sol' }),
    manifestRow({ hip: '10', hd: '100001', gaia_source_id: '111' }),
    manifestRow({ hip: '12', hd: '7', gaia_source_id: '222' }),
    manifestRow({ gl: 'GJ 9140', gaia_source_id: '333' }),
    manifestRow({ hd: '50', gaia_source_id: '444' }),
    manifestRow({ hd: '50', gaia_source_id: '555' }),
    manifestRow({ hd: '70' }),
    manifestRow({ hip: '13', hd: '6', gaia_source_id: '777' }),
  ];
  const designations = [
    spineRow({ proper: 'Sol' }),
    spineRow({ hip: '10', hd: '100001', gaia_source_id: '111' }),
    spineRow({ hip: '12', hd: '6', gaia_source_id: '222' }),
    spineRow({ gl: 'Gl 157.1', gaia_source_id: '333' }),
    spineRow({ hd: '50' }),
    spineRow({ hd: '999' }),
    spineRow({ hip: '13', hd: '7', gaia_source_id: '777' }),
  ].map(spineDesignations);
  const match = matchSpineToManifest(designations, manifest, [
    { a: 'gl:Gl_157.1', b: 'gl:GJ_9140' },
  ]);

  it('keys each spine row on its canonical designation, through a bridge where one is stored', () => {
    expect(match.manifestIndex.slice(0, 4)).toEqual([0, 1, 2, 3]);
  });

  it('resolves both sides of a mutual swap to their own rows', () => {
    expect(match.manifestIndex[6]).toBe(7);
  });

  it('drops a designation two manifest rows carry, so it keys through nothing', () => {
    expect(match.unmatched).toEqual([4, 5]);
    expect(match.multiple).toEqual([]);
  });

  it('reports the manifest rows no spine row reaches', () => {
    expect(match.unreached).toEqual([4, 5, 6]);
  });
});

describe('withRecordMoves', () => {
  const spine = [
    spineRow({ tyc: '8-1-2', hip: '77', hd: '60' }),
    spineRow({ tyc: '8-1-1', hd: '61' }),
  ];
  const manifest = [manifestRow({ tyc: '8-1-2', hd: '60' }), manifestRow({ tyc: '8-1-1', hip: '77', hd: '61' })];

  it('matches both spine rows on their own records once the HIP has moved', () => {
    const moved = withRecordMoves(spine, [{ divergence: 'pair_moves', tyc: '8-1-2', hd: 60, gl: null, derived: '8-1-1' }]);
    expect(moved).toEqual([spineRow({ tyc: '8-1-2', hd: '60' }), spineRow({ tyc: '8-1-1', hip: '77', hd: '61' })]);
    expect(matchSpineToManifest(moved.map(spineDesignations), manifest, []).manifestIndex).toEqual([0, 1]);
    expect(matchSpineToManifest(spine.map(spineDesignations), manifest, []).manifestIndex).toEqual([1, 1]);
  });

  it('matches the spine row on its record\'s own HD when the HIP leaves for an addition on no spine row', () => {
    const withAddition = [manifestRow({ tyc: '8-1-2', hd: '60' }), manifestRow({ tyc: '8-1-3', hip: '77', hd: '62' })];
    for (const hd of ['60', '62']) {
      const lone = [spineRow({ tyc: '8-1-2', hip: '77', hd })];
      const moved = withRecordMoves(lone, [{ divergence: 'hip_leaves', tyc: '8-1-2', hd: 60, gl: null, derived: '8-1-3' }]);
      expect(moved).toEqual([spineRow({ tyc: '8-1-2', hd: '60' })]);
      expect(matchSpineToManifest(moved.map(spineDesignations), withAddition, []).manifestIndex).toEqual([0]);
    }
  });

  it('refuses a move naming no spine row, or one onto a row that carries a HIP', () => {
    expect(() => withRecordMoves(spine, [{ divergence: 'pair_moves', tyc: '8-1-9', hd: null, gl: null, derived: '8-1-1' }])).toThrow(/8-1-9 -> 8-1-1/);
    expect(() => withRecordMoves(spine, [{ divergence: 'pair_moves', tyc: '8-1-1', hd: 61, gl: null, derived: '8-1-2' }])).toThrow(/8-1-1 -> 8-1-2/);
  });

  it('refuses a record move whose receiver is no spine row, and a HIP leaving for an addition onto a spine row', () => {
    expect(() => withRecordMoves(spine, [{ divergence: 'pair_moves', tyc: '8-1-2', hd: 60, gl: null, derived: '8-1-3' }]))
      .toThrow(/pair_moves 8-1-2 -> 8-1-3/);
    expect(() => withRecordMoves(spine, [{ divergence: 'hip_leaves', tyc: '8-1-2', hd: 60, gl: null, derived: '8-1-1' }]))
      .toThrow(/hip_leaves 8-1-2 -> 8-1-1/);
  });
});

describe('membership lineage — per-row facts', () => {
  const rowsOf = (r: MembershipResult, branch: Branch) => r.lineage.filter((row) => row.code === MEMBERSHIP_CODES.code(branch));

  it('writes ships-none for exactly the spine rows that ship no source, and the V <= 3 split for Sol', () => {
    const unbound = result.rows.filter((r) => r.originKey.startsWith('spine:') && r.gaiaSourceId === null).map((r) => r.originKey);
    expect(rowsOf(result, 'binding.ships-none').map((r) => r.key).sort()).toEqual(unbound.sort());
    const sol = result.rows.find(isSolRecord)!;
    expect(rowsOf(result, 'overlay.bright.no-entry').map((r) => r.key)).toEqual([sol.originKey]);
    expect(rowsOf(result, 'overlay.bright.entry')).toEqual([]);
    expect(codes(result)['binding.ungateable']).toBe(2);
  });

  it('names both routes\' sources on a route disagreement, and the withheld designations on a blocked admission', () => {
    const [disagree] = rowsOf(result, 'addition-binding.route-disagree');
    const { tyc_source_id: tyc, hip_source_id: hip } = paramsOf(disagree);
    expect(tyc).not.toBe('');
    expect(hip).not.toBe('');
    expect(tyc).not.toBe(hip);
    const [blocked] = rowsOf(result, 'addition.blocked-designation');
    expect(String(paramsOf(blocked).designations)).not.toBe('');
  });

  it('writes a weighed-null-g row for a candidate whose pulled row publishes no G', () => {
    const nullG = buildMembership({
      ...input,
      spine: [...spine, spineRow({ tyc: '6-6-1', hip: '60', hd: '600' })],
      tables: {
        ...tables,
        hipI239: new Set([...tables.hipI239, 60]),
        tycToSource: new Map([...tycToSource, ['6-6-1', '6061']]),
        hipToSource: new Map([...tables.hipToSource, [60, '6062']]),
      },
      evidence: gateEvidence(tables, new Map([['6062', 5.1], ['777', 14.0]]), printedHipTable([[60, 5.0]]), new Set(['888', '6060', '777', '6061', '6062'])),
    });
    expect(rowsOf(nullG, 'binding.weighed-null-g').map((r) => paramsOf(r).source_id)).toEqual(['6061']);
  });

  it('codes a disposition on a row the derivation settled as settled, not queued', () => {
    const disposed = buildMembership({ ...input, dispositions: new Map([[HD40_KEY, disposition({})]]) });
    expect([codes(disposed)['disposition.other.settled'], codes(disposed)['disposition.other.queued']]).toEqual([1, 0]);
  });

  it('refuses a lead outside the set an outcome may name, and a led outcome with no source', () => {
    expect(() => withLead('contested', ['contested'], ['simbad'], CONTESTED_LEADS)).toThrow(/cannot rest on simbad alone/);
    expect(() => withLead('bound', ['bound'], [], BINDING_SOURCES)).toThrow(/names no source/);
    expect(withLead('refused', ['bound'], [], BINDING_SOURCES)).toEqual({ outcome: 'refused' });
  });
});

describe('membership lineage', () => {
  const xids = {
    bySource: new Map([
      ['222', [{ wdsId: 'W1', component: 'A' }]],
      ['2223', [{ wdsId: 'W1', component: 'B' }]],
    ]),
    byHip: new Map(),
    primarySourceLetterByWds: new Map([['W1', 'A']]),
  };
  const withXids = (t: PrimaryTables) => ({
    ...input,
    tables: t,
    evidence: bindingEvidence(
      new Map([['777', 14.0]]), xids, printedVLookups(new Map(), t.tycho2, t.gliese), null,
    ),
  });
  const sorted = (rows: readonly LineageRow[]) => sortLineageLines(rows.map((r) => stageLineageLine(MEMBERSHIP_CODES, r)));

  it('writes an admission row for every record, folded and component ones included', () => {
    const admitted = new Set(result.lineage
      .filter((r) => /^membership\.(admit\.[a-z0-9.-]+|component|fold)$/.test(r.code)).map((r) => r.key));
    expect(new Set(result.identity.map((r) => r.key))).toEqual(admitted);
    expect(result.lineage.every((r) => MEMBERSHIP_CODES.has(r.code))).toBe(true);
  });

  it('folds totals that agree with the manifest and the spine it was built from', () => {
    expect(totals(result).manifestRows).toBe(result.rows.length);
    expect(totals(result).spineRows).toBe(input.spine.length);
    expect(totals(result).reviewRows).toBe(result.bindingReview.length);
    expect(totals(result).bindingByClass).toEqual(fold(BINDING_CLASSES, result.rows, (r) => r.binding));
  });

  it('logs the fold\'s totals and the derivation beside its codes', () => {
    const summary = membershipSummary(folded(result), result.derived);
    expect(summary).toContain(`manifest: ${result.rows.length} rows`);
    const d = derivation(result);
    expect(summary).toContain(`derivation: bound ${d.bound}, rescued ${d.rescued}, identified ${d.identified}, position-placed ${d['position-placed']}, position-nearest ${d['position-nearest']}, refused ${d.refused}`);
    const fieldLines = summary.split('\n').filter((l) => /^  \S/.test(l)).map((l) => l.trim().split(' ')[0]);
    expect(fieldLines).toEqual([...LABEL_FIELDS]);
  });

  it('logs a label field no row keys as n/a coverage', () => {
    const zeroed = Object.fromEntries(Object.keys(result.derived).map((k) => [k, 0])) as MembershipDerivedCounts;
    const fieldLines = membershipSummary(foldStageLines(MEMBERSHIP_CODES, []), zeroed).split('\n').filter((l) => /^  \S/.test(l));
    expect(fieldLines).toHaveLength(LABEL_FIELDS.length);
    for (const line of fieldLines) expect(line).toContain('0 /       0 (n/a)');
  });

  it('carries a new reason code to the snapshot, failing it until the snapshot is refreshed', () => {
    const { drift, refreshed } = seededCodeCheck(MEMBERSHIP_CODES, sorted(result.lineage));
    expect(drift.drifted).toBe(true);
    expect(drift.report).toContain(`membership.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });

  it('types both count blocks on their keys', () => {
    const counts: MembershipCounts = folded(result);
    const derived: MembershipDerivedCounts = result.derived;
    // @ts-expect-error a membership count with no code behind it is no key of the block
    const unkeyed: MembershipCounts = { ...counts, 'membership.unkeyed': 1 };
    // @ts-expect-error a derived count with no key in the block
    const undeclared: MembershipDerivedCounts = { ...derived, undeclared: 1 };
    expect([unkeyed, undeclared]).toHaveLength(2);
  });

  it('shows a row re-bound onto a companion, with its component letters and code', () => {
    const before = buildMembership(withXids(tables));
    const simbad = new Map([...tables.simbadBySourceId, ['2223', { oid: 0, hip: null, tyc: '1-2-1', gj: null }]]);
    simbad.set('222', { oid: 0, hip: null, tyc: '9-9-8', gj: null });
    const after = buildMembership(withXids({ ...tables, simbadBySourceId: simbad }));
    const changes = diffLineage(sorted(before.lineage), sorted(after.lineage));
    const rebound = changes.find((c) => c.key === 'spine:4')!;
    expect(rebound.kind).toBe('changed');
    const binding = (lines: readonly LineageLine[]) =>
      lines.map(decodeLineageLine).find((r) => r.code.startsWith('membership.binding.bound.'))!;
    expect(paramsOf(binding(rebound.removed)))
      .toMatchObject({ derived_source_id: '222', source_letters: 'W1:A' });
    expect(paramsOf(binding(rebound.added)))
      .toMatchObject({ derived_source_id: '2223', source_letters: 'W1:B' });
    expect(Buffer.from(stageDiffText(changes)).toString('utf8'))
      .toMatch(/changed\t\+\tmembership\tspine:4\toutcome\tmembership\.binding\.bound\.[a-z0-9]+\t.*"source_letters":"W1:B"/);
  });

  it('writes an empty diff when nothing changed', () => {
    expect(diffLineage(sorted(result.lineage), sorted(buildMembership(input).lineage))).toEqual([]);
  });
});

/** HIP 90 on TYC 5-5-1 (HD 500), which Tycho-2 also gives to 5-5-2, the entry
 *  whose Gaia neighbour is the HIP's own source 5050. */
describe('buildMembership — the pair rule', () => {
  const pairTables: PrimaryTables = {
    ...tables,
    iv25: [...tables.iv25, { tyc: '5-5-1', hd: 500, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }, { tyc: '5-5-2', hd: 501, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }],
    hipI239: new Set([...tables.hipI239, 90]),
    tycho2: new Map([...tables.tycho2, ['5-5-1', tycho2(8.5, 90)], ['5-5-2', tycho2(8.6, 90)]]),
    tycToSource: new Map([...tycToSource, ['5-5-2', '5050']]),
    hipToSource: new Map([...tables.hipToSource, [90, '5050']]),
  };
  const pairInput = {
    ...input,
    spine: [...spine, spineRow({ tyc: '5-5-1', hip: '90', hd: '500' })],
    tables: pairTables,
    evidence: gateEvidence(pairTables, new Map([['777', 14.0], ['5050', 8.6]]), new Map(), new Set(['888', '6060', '777', '5050'])),
  };
  const simbadNames = (hd: string) => new Map([['5-5-2', { hdIdents: [hd], simbadOid: 1, mainId: null }]]);
  const hip90 = (r: MembershipResult) => r.rows.find((row) => row.hip === 90);

  it('moves the record onto the entry Gaia names', () => {
    const moved = buildMembership(pairInput);
    expect(hip90(moved)?.tyc).toBe('5-5-2');
    expect(codes(moved)['merge.pair.moves']).toBe(1);
  });

  it('queues the move SIMBAD names the new entry by another HD for, on a later pass', () => {
    const queued = buildMembership({ ...pairInput, simbadTycHd: simbadNames('502') });
    expect(hip90(queued)?.tyc).toBe('5-5-1');
    expect(queued.pairReview.map((r) => [r.hip, r.reason])).toEqual([[90, 'simbad_refused']]);
  });

  it('settles a SIMBAD-refused pair by its disposition', () => {
    const disposed = buildMembership({
      ...pairInput,
      simbadTycHd: simbadNames('502'),
      pairDispositions: new Map([[90, {
        hip: 90, entries: ['5-5-1', '5-5-2'], keepEntry: '5-5-2', basis: 'pair_component' as const, evidence: 'sep 0.2"',
      }]]),
    });
    expect(hip90(disposed)).toMatchObject({ tyc: '5-5-2', hd: 501, term: 'primaries' });
    expect(disposed.rows.find((row) => row.tyc === '5-5-1')).toMatchObject({ hip: null, hd: 500 });
    expect(disposed.pairReview).toEqual([]);
    expect(codes(disposed)['merge.pair.disposed-named-addition']).toBe(1);
    expect(disposed.mergeDivergence.filter((r) => r.divergence === 'hip_leaves').map((r) => [r.tyc, r.derived]))
      .toEqual([['5-5-1', '5-5-2']]);
  });

  describe('a HIP SIMBAD letters as the other star', () => {
    const wdsXids = {
      bySource: new Map([['5050', [{ wdsId: '00005+0005', component: 'B' }]]]),
      byHip: new Map([[90, [{ wdsId: '00005+0005', component: 'A' }]]]),
      primarySourceLetterByWds: new Map(),
    };
    const measured = {
      ...input.positions,
      hipparcos: () => stillAt(10, 0, HIPPARCOS_EPOCH_JYEAR),
      gaia: () => movingAt(10, 0, 2016, [0, 0]),
      hipCrossMatch: (hip: number) => (hip === 90 ? '5050' : null),
    };
    const lettered = (over: Partial<MembershipInput>) => buildMembership({
      ...pairInput,
      evidence: bindingEvidence(
        new Map([['777', 14.0], ['5050', 8.6]]), wdsXids,
        printedVLookups(new Map(), pairTables.tycho2, pairTables.gliese), new Set(['888', '6060', '777', '5050']),
      ),
      ...over,
    });
    const pairDispositions = new Map([[90, {
      hip: 90, entries: ['5-5-1', '5-5-2'], keepEntry: '5-5-2', basis: 'pair_component' as const, evidence: 'sep 0.2"',
    }]]);

    it('queues where nothing measured which star the HIP is', () => {
      const queued = lettered({});
      expect(queued.pairReview.map((r) => [r.hip, r.reason])).toEqual([[90, 'gate_refused']]);
      expect(queued.rows.find((row) => row.tyc === '5-5-1')).toMatchObject({ hip: 90, gaiaSourceId: null });
    });

    it('binds the source its own position names, placed by the rule or by a disposition', () => {
      expect(hip90(lettered({ positions: measured }))).toMatchObject({ tyc: '5-5-2', gaiaSourceId: '5050' });
      const disposed = lettered({ positions: measured, pairDispositions });
      expect(hip90(disposed)).toMatchObject({ tyc: '5-5-2', gaiaSourceId: '5050' });
      expect(codes(disposed)['addition-binding.sibling-overruled-by-position']).toBe(1);
    });

    it('is still gated where a disposition placed it and no position names its source', () => {
      const disposed = lettered({ pairDispositions });
      expect(hip90(disposed)).toMatchObject({ tyc: '5-5-2', gaiaSourceId: null });
      expect(codes(disposed)['addition-binding.gate-sibling']).toBe(1);
    });
  });

  it('refuses a derived-only edit on a record the pair rule moved', () => {
    const t = { ...pairTables, cns5: [...pairTables.cns5, { cns5: 9, gj: '900', gjComp: null, gaiaSourceId: '5050', hip: 90, astrometry: null }] };
    expect(() => buildMembership({ ...pairInput, tables: t })).toThrow(/is a pair-rule record/);
  });
});

describe('buildMembership — derived-only edits', () => {
  /** HIP 80 bound to 8080, which CNS5 numbers GJ 900; HIP 81 on TYC 8-2-1, bound to 8181, ships Gl 900,
   *  which no primary links to the rest of its row. */
  const moveTables: PrimaryTables = {
    ...tables,
    cns5: [...tables.cns5, { cns5: 8, gj: '900', gjComp: null, gaiaSourceId: '8080', hip: 80, astrometry: null }],
    hipI239: new Set([...tables.hipI239, 80, 81]),
    tycho2: new Map([...tables.tycho2, ['8-1-1', tycho2(9, 80)], ['8-2-1', tycho2(9, 81)]]),
    tycToSource: new Map([...tycToSource, ['8-1-1', '8080'], ['8-2-1', '8181']]),
    hipToSource: new Map([...tables.hipToSource, [80, '8080'], [81, '8181']]),
  };
  const moved = buildMembership({
    ...input,
    spine: [...spine, spineRow({ tyc: '8-1-1', hip: '80' }), spineRow({ tyc: '8-2-1', hip: '81', gl: 'Gl 900' })],
    tables: moveTables,
    evidence: gateEvidence(moveTables, new Map([['777', 14.0]]), new Map(), new Set(['888', '6060', '777', '8080', '8181'])),
  });
  const onTyc = (tyc: string) => moved.rows.find((r) => r.tyc === tyc);

  it('moves a GJ CNS5 places on this record by its own source off the record holding it', () => {
    expect(codes(moved)['merge.derived-only.gl.moves.cns5-source']).toBe(1);
    expect(onTyc('8-1-1')?.gl).toBe('GJ 900');
    expect(onTyc('8-2-1')?.gl).toBeNull();
  });

  it('weighs the holder\'s unlinked GJ against the record after the move', () => {
    expect(codes(moved)['merge.unlinked.gl.not-shipped']).toBe(1);
    expect(codes(moved)['merge.unlinked.gl.queued']).toBe(0);
  });

  describe('a GJ that leaves its record', () => {
    /** The same two records, CNS5's one row for GJ 900 being neither's. */
    const leaving = (gaiaSourceId: string | null, dispositions: UnlinkedDisposition[] = []): MembershipResult => {
      const t: PrimaryTables = {
        ...moveTables, cns5: [...tables.cns5, { cns5: 8, gj: '900', gjComp: null, gaiaSourceId, hip: null, astrometry: null }],
      };
      return buildMembership({
        ...input,
        spine: [...spine, spineRow({ tyc: '8-1-1', hip: '80' }), spineRow({ tyc: '8-2-1', hip: '81', gl: 'Gl 900' })],
        tables: t,
        evidence: gateEvidence(t, new Map([['777', 14.0]]), new Map(), new Set(['888', '6060', '777', '8080', '8181', '9090'])),
        cellDispositions: new CellDispositions(dispositions),
      });
    };
    const shipping = (r: MembershipResult) => r.rows.filter((x) => x.gl !== null && /900$/.test(x.gl))
      .map(({ tyc, gl, gaiaSourceId, originKey }) => ({ tyc, gl, gaiaSourceId, originKey }));

    it('frees CNS5\'s own star for the additions', () => {
      const r = leaving('9090');
      expect(codes(r)['merge.unlinked.gl.leaves.cns5-other-star']).toBe(1);
      expect(shipping(r)).toEqual([{ tyc: null, gl: 'GJ 900', gaiaSourceId: '9090', originKey: 'cns5:8' }]);
    });

    it('lands on the record a disposition names, admitting no addition for it', () => {
      const r = leaving(null, [
        { divergence: 'unlinked', tyc: '8-2-1', cell: 'gl', ships: 'Gl 900', basis: 'other_star', onto: '8-1-1', evidence: 'e' },
      ]);
      expect(codes(r)['merge.unlinked.gl.leaves.disposed']).toBe(1);
      expect(shipping(r)).toMatchObject([{ tyc: '8-1-1', gl: 'Gl 900', gaiaSourceId: '8080' }]);
    });
  });
});
