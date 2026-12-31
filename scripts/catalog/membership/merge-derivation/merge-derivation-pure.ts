// Each spine row's merge decision held against what the primaries' own links derive, row by row: the divergences the switch off the spine must settle. See README.md.

import { pushTo } from '../../../util/map-buckets-pure';
import { partitionRow, type KeyCell, type LinkTables } from '../../spine/association-audit-pure';
import { spineIds, type SpineIds, type SpineRow } from '../../spine/inherited-spine-pure';
import { bareGjKey, type PrimaryTables } from '../../spine/primaries-audit-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import type { GlieseRow, V70aAstrometry } from '../../gliese-parse-pure';
import type { Tycho2Row } from '../../tycho2-parse';
import type { Cns5Row } from '../../classic-ids/classic-ids-parse';
import { witnessV70a, type WitnessSeparation } from '../positional-witness/positional-witness-pure';
import { aliasValues, confirmsLabel, formatGlieseDisplay, overrideKey, withAliasValues, type LabelOverrides } from '../../classic-ids/label-merge/label-merge-pure';
import type { ManifestRecord } from '../membership-manifest-tsv';
import {
  closePairHdVerdict, type ClosePairVerdict, type ClosePairWitnesses,
} from '../../simbad/close-pair-hd-pure';
import { cns5Gl } from '../additions/addition-items-pure';
import {
  DISPOSED_CELLS, isUnlinkedDisposedCell, type CellDispositionBasis, type CellDispositions, type DisposedCell, type DisposedRef,
  type UnlinkedDisposedCell, type UnlinkedDisposition,
} from './cell-dispositions-pure';
import { pairVerdict, type PairDecision, type PairDivergence, type PairLinks } from './pair-rule/pair-rule-pure';

/** The cells a spine row can leave empty that a primary's link fills. */
export const DERIVED_ONLY_CELLS = ['hip', 'hd', 'hr', 'gl'] as const satisfies readonly KeyCell[];
export type DerivedOnlyCell = (typeof DERIVED_ONLY_CELLS)[number];

/** A primary's link from one cell of the row to another: `to` is the cell
 *  it fills, `from` the cell it reads. */
export const DIFFERS_LINKS = [
  { to: 'hip', from: 'tyc', key: 'hip<tyc' },
  { to: 'hd', from: 'tyc', key: 'hd<tyc' },
  { to: 'hd', from: 'hip', key: 'hd<hip' },
  { to: 'hr', from: 'hd', key: 'hr<hd' },
  { to: 'gl', from: 'hip', key: 'gl<hip' },
  { to: 'gl', from: 'hd', key: 'gl<hd' },
] as const satisfies readonly { to: KeyCell; from: KeyCell; key: string }[];
export type DiffersLink = (typeof DIFFERS_LINKS)[number];
type DiffersCell = DiffersLink['to'];

/** What settles a differs cell without review, per cell. see README.md#settling-a-differs-cell */
export const DIFFERS_SETTLEMENTS_BY_CELL = {
  hip: [],
  hd: ['close-pair-uncontested', 'close-pair-refuse'],
  hr: ['v50-pair'],
  gl: ['cns5-source', 'cns5-hip'],
} as const satisfies Record<DiffersCell, readonly string[]>;
export type DiffersSettlement<C extends DiffersCell = DiffersCell> = (typeof DIFFERS_SETTLEMENTS_BY_CELL)[C][number];
type DiffersQueueReason =
  | 'close-pair-unanswered' | 'close-pair-split' | 'close-pair-source-silent' | 'close-pair-ambiguous' | 'close-pair-move' | 'no-rule';
export type DiffersVerdict<C extends DiffersCell = DiffersCell> =
  | { readonly settled: DiffersSettlement<C> }
  | { readonly queued: DiffersQueueReason };

/** A cell no rule settles that a disposition does. see README.md#disposing-a-queued-cell */
export type DiffersDisposed = { readonly disposed: CellDispositionBasis; readonly queued: DiffersQueueReason };

/** see README.md#settling-a-derived-only-cell */
export const DERIVED_ONLY_CONFIRMS_BY_CELL = {
  hip: [],
  hd: ['close-pair-uncontested'],
  hr: ['v50-pair'],
  gl: ['cns5-source', 'cns5-hip'],
} as const satisfies { [C in DiffersCell]: readonly DiffersSettlement<C>[] };
export type DerivedOnlyConfirm<C extends DerivedOnlyCell = DerivedOnlyCell> = (typeof DERIVED_ONLY_CONFIRMS_BY_CELL)[C][number];
/** see README.md#settling-a-derived-only-cell */
export const DERIVED_ONLY_MOVES_BY_CELL = {
  hip: [],
  hd: [],
  hr: ['v50-pair'],
  gl: ['cns5-source', 'cns5-hip'],
} as const satisfies { [C in DerivedOnlyCell]: readonly DerivedOnlyConfirm<C>[] };
export type DerivedOnlyMove<C extends DerivedOnlyCell = DerivedOnlyCell> = (typeof DERIVED_ONLY_MOVES_BY_CELL)[C][number];
/** A settlement that decides a differs cell but never confirms a derived-only value. */
type DerivedOnlyRefusal = Exclude<DiffersSettlement, DerivedOnlyConfirm>;
export type DerivedOnlyQueueReason =
  | DiffersQueueReason | DerivedOnlyRefusal | 'close-pair-held' | 'both-confirmed' | 'several-holders' | 'ships-other';
/** `fills`: no other record ships the value and the rule names this record. `holder`: another record ships
 *  it and the rule stands by that record. `moves`: the rule names this record and not the holder.
 *  `refused`: the value is another star's. */
export type DerivedOnlyVerdict<C extends DerivedOnlyCell = DerivedOnlyCell> =
  | { readonly settled: 'shipped' }
  | { readonly fills: DerivedOnlyConfirm<C> }
  | { readonly holder: DiffersSettlement<C> }
  | { readonly moves: DerivedOnlyMove<C>; readonly from: string }
  | (C extends 'gl' ? { readonly refused: 'cns5-other-star' } : never)
  | (C extends DisposedCell ? DerivedOnlyDisposed : never)
  | { readonly queued: DerivedOnlyQueueReason; readonly held: boolean };

/** see README.md#disposing-a-queued-cell */
export type DerivedOnlyDisposed =
  | { readonly disposed: 'issuer_record'; readonly from: string }
  | { readonly disposed: 'undecided'; readonly queued: DerivedOnlyQueueReason; readonly held: boolean };

type DerivedOnlyOf<C extends DerivedOnlyCell> = {
  readonly kind: 'derived-only';
  readonly cell: C;
  readonly value: string;
  readonly verdict: DerivedOnlyVerdict<C>;
};

type DerivedOnly = { [C in DerivedOnlyCell]: DerivedOnlyOf<C> }[DerivedOnlyCell];

/** A GJ the record ships that CNS5 numbers otherwise for its HIP. see README.md#the-gj-of-a-hip */
export type Renumbered = {
  readonly kind: 'renumbered';
  readonly cell: 'gl';
  readonly ships: string;
  readonly value: string;
  readonly rule: 'cns5-hip';
};

/** What settles an unlinked cell without review, per cell: `not-shipped` where an earlier rule already
 *  moved the spine's value off the record, else the differs rule for that cell, and for a GJ the positional
 *  witness. see README.md#settling-an-unlinked-cell */
export const UNLINKED_SETTLEMENTS_BY_CELL = {
  tyc: ['not-shipped', 'entry-relabelled'],
  hip: ['not-shipped'],
  hd: ['not-shipped', ...DIFFERS_SETTLEMENTS_BY_CELL.hd],
  hr: ['not-shipped', ...DIFFERS_SETTLEMENTS_BY_CELL.hr],
  gl: ['not-shipped', ...DIFFERS_SETTLEMENTS_BY_CELL.gl, 'v70a-position'],
} as const satisfies Record<KeyCell, readonly string[]>;
export type UnlinkedSettlement<C extends KeyCell = KeyCell> = (typeof UNLINKED_SETTLEMENTS_BY_CELL)[C][number];
type V70aQueueReason = 'v70a-none' | 'no-v70a-astrometry' | 'no-tycho2-entry';
type UnlinkedQueueReason = DiffersQueueReason | V70aQueueReason;
/** `onto`: the landing record's Tycho-2 entry, if any. see README.md#settling-an-unlinked-cell */
export type UnlinkedLeaves = { readonly ships: string } & (
  | { readonly leaves: 'cns5-other-star' }
  | { readonly leaves: 'disposed'; readonly onto: string | null });
export const landingEntry = (v: UnlinkedLeaves): string | null => (v.leaves === 'disposed' ? v.onto : null);
/** see README.md#disposing-an-unlinked-cell */
export type UnlinkedStands = { [C in UnlinkedDisposedCell]: Exclude<Extract<UnlinkedDisposition, { cell: C }>['basis'], 'other_star'> };
export type UnlinkedVerdict<C extends KeyCell = KeyCell> =
  | { readonly settled: UnlinkedSettlement<C> }
  | (C extends UnlinkedDisposedCell ? { readonly disposed: UnlinkedStands[C]; readonly ships: string } : never)
  | (C extends 'gl' ? UnlinkedLeaves : never)
  | { readonly queued: UnlinkedQueueReason };

type UnlinkedOf<C extends KeyCell> = {
  readonly kind: 'unlinked';
  readonly cell: C;
  readonly witnessed: string;
  readonly published: string;
  readonly verdict: UnlinkedVerdict<C>;
  /** The positional witness's separations, nearest first, where it ran. */
  readonly separations: readonly WitnessSeparation[];
};

type Unlinked = { [C in KeyCell]: UnlinkedOf<C> }[KeyCell];

type DiffersOf<L extends DiffersLink> = {
  readonly kind: 'differs';
  readonly link: L;
  /** The value the record ships in the cell; null where a label rule emptied the spine's. */
  readonly ships: string | null;
  readonly derived: readonly string[];
  readonly verdict: DiffersVerdict<L['to']> | (L['to'] extends DisposedCell ? DiffersDisposed : never);
};

type Differs = { [K in DiffersLink['key']]: DiffersOf<Extract<DiffersLink, { key: K }>> }[DiffersLink['key']];
export type DisposableLink = Extract<DiffersLink, { to: DisposedCell }>;
type DisposableDiffers = Extract<Differs, { link: DisposableLink }>;

export const isDisposableLink = (link: DiffersLink): link is DisposableLink => (DISPOSED_CELLS as readonly string[]).includes(link.to);
export const isDisposable = (d: Differs): d is DisposableDiffers => isDisposableLink(d.link);

export type MergeDivergence =
  | Unlinked
  | PairDivergence
  | DerivedOnly
  | Renumbered
  | Differs;

/** One CNS5 row's GJ, in the record's form, and the Gaia source the row carries. */
export interface Cns5Named { readonly gl: string; readonly sourceId: string | null }
interface Cns5Star extends Cns5Named { readonly hip: number | null }

/** What the label cells are derived from. */
export interface LabelLinks {
  hdHr: ReadonlyMap<number, number>;
  /** CNS5's rows by their `hip`. */
  cns5ByHip: ReadonlyMap<number, readonly Cns5Named[]>;
  /** V/70A's rows by their `HD`, in the record's GJ form. */
  v70aByHd: ReadonlyMap<number, readonly string[]>;
  /** CNS5's rows by their own Gaia source, in the record's GJ form. */
  cns5BySource: ReadonlyMap<string, readonly string[]>;
  /** CNS5's rows by their bare GJ number. */
  cns5ByGj: ReadonlyMap<string, readonly Cns5Star[]>;
}

export interface MergeLinks extends PairLinks, LabelLinks {
  /** Every spine record that answers to the value in the cell, as shipped. */
  holders: (cell: DerivedOnlyCell, value: string) => readonly HolderCells[];
  closePairWitnesses: ClosePairWitnesses;
  cellDispositions: CellDispositions;
  /** The curated labels, which no renumbering replaces. */
  overrides: LabelOverrides;
  positional: {
    v70a: (gl: string) => V70aAstrometry | null;
    tycho2: (tyc: string) => Tycho2Row | undefined;
  };
}

export function labelLinksFrom(tables: PrimaryTables, { hrHd }: Pick<LinkTables, 'hrHd'>): LabelLinks {
  const cns5ByHip = new Map<number, Cns5Named[]>();
  const cns5BySource = new Map<string, string[]>();
  for (const r of tables.cns5) {
    const star = cns5Star(r);
    if (r.hip !== null) pushTo(cns5ByHip, r.hip, star);
    if (r.gaiaSourceId !== null) pushTo(cns5BySource, r.gaiaSourceId, star.gl);
  }
  const v70aByHd = new Map<number, string[]>();
  for (const r of tables.gliese.byKey.values()) if (r.hd !== null) pushTo(v70aByHd, r.hd, v70aGl(r));
  return { hdHr: hdToHr(hrHd), cns5ByHip, v70aByHd, cns5BySource, cns5ByGj: cns5StarsByGj(tables.cns5) };
}

const cns5Star = (r: Cns5Row): Cns5Star => ({ gl: cns5Gl(r)!, sourceId: r.gaiaSourceId, hip: r.hip });

/** CNS5's rows by their bare GJ number. */
export function cns5StarsByGj(rows: readonly Cns5Row[]): Map<string, Cns5Star[]> {
  const out = new Map<string, Cns5Star[]>();
  for (const star of rows.map(cns5Star)) {
    const number = gjNumber(star.gl);
    if (number !== null) pushTo(out, number, star);
  }
  return out;
}

/** A GJ's bare number, its component letter dropped; null for a cell that states none. */
function gjNumber(gl: string): string | null {
  const key = normaliseGjKey(gl);
  return key === null ? null : bareGjKey(key);
}

export function hdToHr(hrHd: ReadonlyMap<number, number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [hr, hd] of hrHd) {
    const other = out.get(hd);
    if (other !== undefined) throw new Error(`V/50 gives HD ${hd} to both HR ${other} and HR ${hr}`);
    out.set(hd, hr);
  }
  return out;
}

/** A V/70A entry in the record's GJ form, whichever of the catalogue's four prefixes it prints (../../gliese-parse-pure.ts). */
function v70aGl(row: GlieseRow): string {
  return formatGlieseDisplay(`${row.name.replace(/^(Gl|GJ|NN|Wo)\s+/i, '')}${row.comp}`.replace(/\s+/g, ''));
}

/** Each cell the spine row leaves empty that a primary's link fills, from the row's derived HIP. */
function derivedOnlyCells(
  row: SpineRow, { hd }: SpineIds, hip: number | null, shipped: HolderCells, m: MergeLinks,
): MergeDivergence[] {
  const out: MergeDivergence[] = [];
  const hds = new Set<number>(row.tyc === '' ? [] : m.links.tycHd.get(row.tyc) ?? []);
  if (hip !== null) for (const d of m.links.hipHd.get(hip) ?? []) hds.add(d);
  if (hd !== null) hds.add(hd);
  const derivedOnly = (cell: DerivedOnlyCell, values: Iterable<string>): void => {
    for (const value of [...new Set(values)].sort()) {
      const verdict = derivedOnlyVerdict(cell, value, shipped, m);
      out.push({ kind: 'derived-only', cell, value, verdict: disposedDerivedOnly(row.tyc, cell, value, verdict, shipped, m) ?? verdict } as DerivedOnly);
    }
  };
  if (row.hip === '' && hip !== null) derivedOnly('hip', [String(hip)]);
  if (hd === null) derivedOnly('hd', [...hds].map(String));
  if (row.hr === '') derivedOnly('hr', [...hds].flatMap((d) => one(m.hdHr.get(d))).map(String));
  if (row.gl === '') {
    const gls = [
      ...(hip === null ? [] : m.cns5ByHip.get(hip) ?? []).map((r) => r.gl),
      ...[...hds].flatMap((d) => m.v70aByHd.get(d) ?? []),
    ];
    const byKey = new Map<string, string>();
    for (const gl of gls) {
      const key = normaliseGjKey(gl);
      if (key !== null && !byKey.has(key)) byKey.set(key, gl);
    }
    derivedOnly('gl', byKey.values());
  }
  return out;
}

const one = <T>(v: T | undefined): T[] => (v === undefined ? [] : [v]);

/** The GJ CNS5 gives the record, and which of its rows says so. see README.md#the-gj-of-a-hip */
function cns5Naming(
  { hip, gaiaSourceId }: Pick<ShippedCells, 'hip' | 'gaiaSourceId'>, m: Pick<LabelLinks, 'cns5ByHip' | 'cns5BySource'>,
): { readonly gls: readonly string[]; readonly by: 'cns5-source' | 'cns5-hip' } | null {
  const own = gaiaSourceId === null ? undefined : m.cns5BySource.get(gaiaSourceId);
  if (own !== undefined) return { gls: own, by: 'cns5-source' };
  const rows = hip === null ? [] : m.cns5ByHip.get(hip) ?? [];
  const unsourced = rows.filter((r) => r.sourceId === null);
  const [row, ...others] = unsourced.length > 0 ? unsourced : rows;
  return row === undefined || others.length > 0 ? null : { gls: [row.gl], by: 'cns5-hip' };
}

/** The record as it would ship carrying `value` in `cell`. */
function carrying<R extends LabelCells>(record: R, cell: DerivedOnlyCell, value: string): R {
  return cell === 'gl' ? { ...record, gl: value } : { ...record, [cell]: Number(value) };
}

/** see README.md#settling-a-derived-only-cell */
function derivedOnlyVerdict<C extends DerivedOnlyCell>(
  cell: C, value: string, shipped: HolderCells, m: MergeLinks,
): DerivedOnlyVerdict<C> {
  if (answersTo(shipped)[cell].some((h) => confirmsLabel(cell, value, h))) return { settled: 'shipped' };
  const rule: (s: ShippedCells, m: MergeLinks) => DiffersVerdict<C> = DIFFERS_VERDICT[cell];
  const own = rule(carrying(shipped, cell, value), m);
  const confirms = DERIVED_ONLY_CONFIRMS_BY_CELL[cell] as readonly DiffersSettlement<C>[];
  const ownConfirm = 'settled' in own && confirms.includes(own.settled) ? own.settled as DerivedOnlyConfirm<C> : null;
  const ownQueue: DerivedOnlyQueueReason = 'queued' in own ? own.queued : own.settled as DerivedOnlyRefusal;
  const unconfirmed = (held: boolean): DerivedOnlyVerdict<C> => (cell === 'gl' && isOtherStarsGj(value, shipped, m)
    ? { refused: 'cns5-other-star' } as DerivedOnlyVerdict<C> : { queued: ownQueue, held });
  const holders = m.holders(cell, value).filter((h) => h.originKey !== shipped.originKey);
  if (ownConfirm !== null && answersTo(shipped)[cell].length > 0) return { queued: 'ships-other', held: holders.length > 0 };
  if (holders.length === 0) return ownConfirm === null ? unconfirmed(false) : { fills: ownConfirm };
  if (holders.length > 1) return { queued: 'several-holders', held: true };
  const theirs = rule(carrying(holders[0], cell, value), m);
  if ('settled' in theirs) return ownConfirm === null ? { holder: theirs.settled } : { queued: 'both-confirmed', held: true };
  if (ownConfirm === null) return unconfirmed(true);
  const moves = DERIVED_ONLY_MOVES_BY_CELL[cell] as readonly DerivedOnlyConfirm<C>[];
  return moves.includes(ownConfirm)
    ? { moves: ownConfirm as DerivedOnlyMove<C>, from: holders[0].originKey }
    : { queued: 'close-pair-held', held: true };
}

/** see README.md#disposing-a-queued-cell */
function disposedDerivedOnly(
  tyc: string, cell: DerivedOnlyCell, value: string, verdict: DerivedOnlyVerdict, shipped: HolderCells, m: MergeLinks,
): DerivedOnlyDisposed | null {
  if (!('queued' in verdict) || 'disposed' in verdict) return null;
  const disposition = m.cellDispositions.ofValue({ divergence: 'derived_only', tyc, cell, value });
  if (disposition === null) return null;
  const { basis } = disposition;
  if (basis === 'undecided') return { disposed: basis, queued: verdict.queued, held: verdict.held };
  const holders = m.holders(cell, value).filter((h) => h.originKey !== shipped.originKey);
  const { leaves } = disposition.move;
  if (holders.length !== 1 || holders[0].tyc !== leaves) {
    throw new Error(`derived-only disposition moves ${cell} ${value} off TYC ${leaves} onto TYC ${tyc}, but it ships on ${holders.map((h) => `TYC ${h.tyc}`).join(', ') || 'no other record'}: review it again`);
  }
  return { disposed: basis, from: holders[0].originKey };
}

function departureOf(d: MergeDivergence): { readonly cell: 'gl'; readonly ships: string; readonly onto: string | null } | null {
  return d.kind === 'unlinked' && d.cell === 'gl' && 'leaves' in d.verdict
    ? { cell: d.cell, ships: d.verdict.ships, onto: landingEntry(d.verdict) } : null;
}

/** The cells of one row's divergences a disposition settled, for `CellDispositions.requireAllUsed`. */
export function disposedRefs(tyc: string, divergences: readonly MergeDivergence[]): DisposedRef[] {
  return divergences.flatMap((d): DisposedRef[] => {
    if (d.kind === 'unlinked') {
      const { verdict } = d;
      return 'disposed' in verdict || ('leaves' in verdict && verdict.leaves === 'disposed')
        ? [{ divergence: 'unlinked', tyc: tyc === '' ? null : tyc, cell: d.cell, ships: verdict.ships }] : [];
    }
    if ((d.kind !== 'differs' && d.kind !== 'derived-only') || !('disposed' in d.verdict)) return [];
    return [d.kind === 'differs'
      ? { divergence: 'differs', tyc, cell: d.link.to, from: d.link.from }
      : { divergence: 'derived_only', tyc, cell: d.cell, value: d.value }];
  });
}

/** Whether CNS5 prints the GJ against the record's HIP on a row that is not the record's. */
function isOtherStarsGj(gl: string, shipped: ShippedCells, m: LabelLinks): boolean {
  const naming = cns5Naming(shipped, m);
  return naming !== null && !naming.gls.includes(gl) && (m.cns5ByHip.get(shipped.hip!) ?? []).some((r) => r.gl === gl);
}

/** One change to one cell of a record. see README.md#settling-a-derived-only-cell */
export interface LabelEdit {
  readonly cell: DerivedOnlyCell;
  readonly change: 'add' | 'remove';
  readonly value: string;
}

/** The identifier cells a derived-only edit reads and writes. */
type LabelCells = Pick<ShippedCells, 'hip' | 'hd' | 'hdAlt' | 'hr' | 'hrAlt' | 'gl'>;

/** see README.md#settling-a-derived-only-cell */
export function derivedLabelEdits(
  verdicts: readonly { readonly key: string; readonly divergence: MergeDivergence }[],
  records: readonly HolderCells[],
): Map<string, LabelEdit[]> {
  const shipped = new Map<string, LabelCells>(records.map((r) => [r.originKey, r]));
  const edits = new Map<string, LabelEdit[]>();
  const edit = (key: string, e: LabelEdit): void => {
    const record = shipped.get(key);
    if (record === undefined) throw new Error(`label edit: no spine record ${key} to edit`);
    shipped.set(key, applyLabelEdits(record, [e], key));
    edits.set(key, [...(edits.get(key) ?? []), e]);
  };
  const landedOn = new Map<string, string>();
  const land = (cell: DerivedOnlyCell, value: string, key: string): void => {
    const landing = `${cell}:${cell === 'gl' ? normaliseGjKey(value) ?? value : value}`;
    const other = landedOn.get(landing);
    if (other !== undefined && other !== key) throw new Error(`label edit: ${cell} ${value} lands on both ${other} and ${key}`);
    landedOn.set(landing, key);
  };
  const leaving = verdicts.flatMap(({ key, divergence }) => {
    const departure = departureOf(divergence);
    return departure === null ? [] : [{ key, ...departure }];
  });
  // Every departure before any landing: two records can exchange their numbers.
  for (const { key, cell, ships } of leaving) edit(key, { cell, change: 'remove', value: ships });
  for (const { key: from, cell, ships, onto } of leaving) {
    if (onto === null) continue;
    const landing = records.filter((r) => r.tyc === onto);
    if (landing.length !== 1) throw new Error(`label edit: ${cell} ${ships} moves onto TYC ${onto}, which ${landing.length} spine records sit on`);
    if (landing[0].originKey === from) throw new Error(`label edit: ${cell} ${ships} moves onto TYC ${onto}, the record it leaves`);
    land(cell, ships, landing[0].originKey);
    edit(landing[0].originKey, { cell, change: 'add', value: ships });
  }
  for (const { key, divergence: d } of verdicts) {
    const moves = d.kind === 'derived-only' && 'from' in d.verdict ? d.verdict.from : null;
    if (d.kind !== 'renumbered' && (d.kind !== 'derived-only' || (moves === null && !('fills' in d.verdict)))) continue;
    const { cell, value } = d;
    land(cell, value, key);
    if (d.kind === 'renumbered') edit(key, { cell, change: 'remove', value: d.ships });
    edit(key, { cell, change: 'add', value });
    if (moves !== null) edit(moves, { cell, change: 'remove', value });
  }
  return edits;
}

/** The record with each edit applied in order; throws on an add into a filled cell or a remove of a value it lacks. */
export function applyLabelEdits<R extends LabelCells>(record: R, edits: readonly LabelEdit[], key: string): R {
  return edits.reduce((r, { cell, change, value }) => {
    if (change === 'remove') return without(r, cell, value);
    if (answersTo(r)[cell].length > 0) throw new Error(`label edit: ${key} takes ${cell} ${value} into a cell it already fills`);
    return carrying(r, cell, value);
  }, record);
}

/** The record with `value` gone from the cell, its first surviving alias promoted into the display cell. */
function without<R extends LabelCells>(record: R, cell: DerivedOnlyCell, value: string): R {
  const kept = answersTo(record)[cell].filter((v) => !confirmsLabel(cell, value, v));
  if (kept.length === answersTo(record)[cell].length) throw new Error(`label edit: moving ${cell} ${value} off a record that does not ship it`);
  if (cell === 'gl' || cell === 'hip') return { ...record, [cell]: null };
  return withAliasValues(record, cell, kept.map(Number));
}

/** Every shipped record by each value it answers to, for `MergeLinks.holders`. */
export function shippedHolders(records: readonly HolderCells[]): MergeLinks['holders'] {
  const byCell: Record<DerivedOnlyCell, Map<string, HolderCells[]>> = {
    hip: new Map(), hd: new Map(), hr: new Map(), gl: new Map(),
  };
  for (const r of records) {
    const values = answersTo(r);
    for (const cell of ['hip', 'hd', 'hr'] as const) for (const v of values[cell]) pushTo(byCell[cell], v, r);
    for (const gl of values.gl) {
      const base = gjNumber(gl);
      if (base !== null) pushTo(byCell.gl, base, r);
    }
  }
  return (cell, value) => {
    if (cell !== 'gl') return byCell[cell].get(value) ?? [];
    const base = gjNumber(value);
    return (base === null ? [] : byCell.gl.get(base) ?? []).filter((r) => confirmsLabel('gl', value, r.gl!));
  };
}

type LinkKey = DiffersLink['key'];

/** The record as the spine side ships it: what `differs` holds the primaries' links against. */
export type ShippedCells = Pick<ManifestRecord, 'tyc' | 'hip' | 'hd' | 'hdAlt' | 'hr' | 'hrAlt' | 'gl' | 'gaiaSourceId'>;
/** A record another's derived-only value may be held by, with the origin key a move names it by. */
export type HolderCells = ShippedCells & Pick<ManifestRecord, 'originKey'>;

const CLOSE_PAIR_QUEUE = {
  unanswered: 'close-pair-unanswered',
  split: 'close-pair-split',
  'source-silent': 'close-pair-source-silent',
  ambiguous: 'close-pair-ambiguous',
  move: 'close-pair-move',
} as const satisfies Partial<Record<ClosePairVerdict['kind'], DiffersQueueReason>>;

/** see README.md#settling-a-differs-cell */
const DIFFERS_VERDICT: { [C in DiffersCell]: (shipped: ShippedCells, m: MergeLinks) => DiffersVerdict<C> } = {
  hd: (shipped, m) => {
    const { kind } = closePairHdVerdict(shipped, m.closePairWitnesses);
    if (kind === 'uncontested') return { settled: 'close-pair-uncontested' };
    if (kind === 'refuse') return { settled: 'close-pair-refuse' };
    return { queued: CLOSE_PAIR_QUEUE[kind] };
  },
  hr: (shipped, m) =>
    shipped.hd !== null && m.hdHr.get(shipped.hd) === shipped.hr ? { settled: 'v50-pair' } : { queued: 'no-rule' },
  gl: (shipped, m) => {
    const naming = cns5Naming(shipped, m);
    const gl = shipped.gl;
    return gl !== null && naming?.gls.some((c) => confirmsLabel('gl', c, gl)) ? { settled: naming.by } : { queued: 'no-rule' };
  },
  hip: () => ({ queued: 'no-rule' }),
};

/** Every value the record answers to in each label cell: display and aliases. */
function answersTo(shipped: LabelCells): Record<DiffersCell, readonly string[]> {
  return {
    hip: shipped.hip === null ? [] : [String(shipped.hip)],
    hd: aliasValues(shipped, 'hd').map(String),
    hr: aliasValues(shipped, 'hr').map(String),
    gl: shipped.gl === null ? [] : [shipped.gl],
  };
}

const NOT_WITNESSED: readonly WitnessSeparation[] = [];

function v70aVerdict(shipped: ShippedCells, m: MergeLinks): Pick<UnlinkedOf<'gl'>, 'verdict' | 'separations'> {
  const entry = shipped.tyc === null ? undefined : m.positional.tycho2(shipped.tyc);
  if (entry === undefined) return { verdict: { queued: 'no-tycho2-entry' }, separations: NOT_WITNESSED };
  const astrometry = shipped.gl === null ? null : m.positional.v70a(shipped.gl);
  if (astrometry === null) return { verdict: { queued: 'no-v70a-astrometry' }, separations: NOT_WITNESSED };
  const witness = witnessV70a(astrometry, [entry]);
  if (witness.kind === 'several') throw new Error(`positional witness: one candidate, ${shipped.tyc}, read as several`);
  return {
    verdict: witness.kind === 'match' ? { settled: 'v70a-position' } : { queued: 'v70a-none' },
    separations: witness.separations,
  };
}

/** see README.md#settling-an-unlinked-cell */
function relabelledOntoEntry(row: SpineRow, shipped: ShippedCells, m: MergeLinks): boolean {
  const entryHds = [...(m.links.tycHd.get(row.tyc) ?? [])];
  const own = { hd: entryHds, hr: entryHds.flatMap((hd) => one(m.hdHr.get(hd))) };
  const held = answersTo(shipped);
  const ships = (cell: 'hd' | 'hr', value: string): boolean => held[cell].some((h) => confirmsLabel(cell, value, h));
  const replaced = (cell: 'hd' | 'hr'): boolean => row[cell] === ''
    || (!ships(cell, row[cell]) && own[cell].some((v) => ships(cell, String(v))));
  return (row.hd !== '' || row.hr !== '') && replaced('hd') && replaced('hr');
}

/** see README.md#settling-an-unlinked-cell */
export function isAnotherStarsByCns5(
  shipped: Pick<ShippedCells, 'hip' | 'gl' | 'gaiaSourceId'>, letters: 'exact' | 'system', m: Pick<LabelLinks, 'cns5ByGj'>,
): boolean {
  const gl = shipped.gl;
  const number = gl === null ? null : gjNumber(gl);
  if (gl === null || number === null) return false;
  const rows = (m.cns5ByGj.get(number) ?? []).filter((r) => (
    letters === 'system' ? confirmsLabel('gl', r.gl, gl) : normaliseGjKey(r.gl) === normaliseGjKey(gl)));
  const same = (a: string | number | null, b: string | number | null): boolean => a !== null && a === b;
  const differs = (a: string | number | null, b: string | number | null): boolean => a !== null && b !== null && a !== b;
  return rows.length > 0 && rows.every((r) => (
    !same(r.hip, shipped.hip) && !same(r.sourceId, shipped.gaiaSourceId)
    && (differs(r.hip, shipped.hip) || differs(r.sourceId, shipped.gaiaSourceId))));
}

/** see README.md#disposing-an-unlinked-cell */
function unlinkedDisposed(tyc: string, cell: KeyCell, ships: string, m: MergeLinks): UnlinkedVerdict | null {
  if (!isUnlinkedDisposedCell(cell)) return null;
  const d = m.cellDispositions.ofUnlinked({ divergence: 'unlinked', tyc: tyc === '' ? null : tyc, cell, ships });
  if (d === null) return null;
  return d.basis === 'other_star' ? { leaves: 'disposed', onto: d.onto, ships } : { disposed: d.basis, ships };
}

/** see README.md#settling-an-unlinked-cell */
function unlinkedOf(
  cell: KeyCell, row: SpineRow, partition: { witnessed: string; published: string }, shipped: ShippedCells, m: MergeLinks,
): Unlinked {
  const base = { kind: 'unlinked' as const, ...partition, separations: NOT_WITNESSED };
  const shipsSpineValue = cell === 'tyc'
    ? shipped.tyc === row.tyc
    : answersTo(shipped)[cell].some((h) => confirmsLabel(cell, row[cell], h));
  if (!shipsSpineValue) return { ...base, cell, verdict: { settled: 'not-shipped' } };
  if (cell === 'tyc') {
    return { ...base, cell, verdict: relabelledOntoEntry(row, shipped, m) ? { settled: 'entry-relabelled' } : { queued: 'no-rule' } };
  }
  const judged = carrying(shipped, cell, row[cell]);
  const verdict = DIFFERS_VERDICT[cell](judged, m);
  if ('settled' in verdict) return { ...base, cell, verdict } as Unlinked;
  const weighed = cell === 'gl' ? { ...base, ...v70aVerdict(judged, m) } : { ...base, verdict };
  if (!('queued' in weighed.verdict)) return { ...weighed, cell } as Unlinked;
  if (cell === 'gl' && isAnotherStarsByCns5(judged, weighed.verdict.queued === 'v70a-none' ? 'system' : 'exact', m)) {
    return { ...weighed, cell, verdict: { leaves: 'cns5-other-star', ships: judged.gl! } };
  }
  return { ...weighed, cell, verdict: unlinkedDisposed(row.tyc, cell, row[cell], m) ?? weighed.verdict } as Unlinked;
}

/** One row's unlinked cells, weighed against the record with its derived-only and renumbering edits applied. */
export function unlinkedDivergences(row: SpineRow, edited: ShippedCells, m: MergeLinks): Unlinked[] {
  const partition = partitionRow(row, m.links);
  return partition === null ? [] : partition.minority.witnessed.map((cell) => unlinkedOf(
    cell, row, { witnessed: partition.partition.witnessed, published: partition.partition.published }, edited, m,
  ));
}

function differsOf<L extends DiffersLink>(
  link: L, ships: string | null, derived: readonly string[], shipped: ShippedCells, m: MergeLinks,
): DiffersOf<L> {
  const verdict: (s: ShippedCells, m: MergeLinks) => DiffersVerdict<L['to']> = DIFFERS_VERDICT[link.to];
  return { kind: 'differs', link, ships, derived, verdict: verdict(shipped, m) };
}

/** see README.md#disposing-a-queued-cell */
function withDisposition(tyc: string, d: DisposableDiffers, m: MergeLinks): DisposableDiffers {
  if (!('queued' in d.verdict)) return d;
  const { queued } = d.verdict;
  const basis = m.cellDispositions.basisOfLink({ divergence: 'differs', tyc, cell: d.link.to, from: d.link.from }, d.ships, d.derived);
  return basis === null ? d : { ...d, verdict: { disposed: basis, queued } };
}

/** see README.md#the-divergence-ledger */
function differsCells(
  row: SpineRow, { hip, hd }: SpineIds, shipped: ShippedCells, inPair: boolean, m: MergeLinks, edits: readonly LabelEdit[],
): MergeDivergence[] {
  const derivedBy = {
    'hip<tyc': () => one(m.links.tycHip.get(row.tyc)),
    'hd<tyc': () => (inPair ? [] : [...(m.links.tycHd.get(row.tyc) ?? [])]),
    'hd<hip': () => [...(m.links.hipHd.get(hip!) ?? [])],
    'hr<hd': () => one(m.hdHr.get(hd!)),
    'gl<hip': () => (m.links.glHip(row.gl) === hip ? [] : (m.cns5ByHip.get(hip!) ?? []).map((r) => r.gl)),
    'gl<hd': () => (m.links.glHd(row.gl) === hd ? [] : m.v70aByHd.get(hd!) ?? []),
  } satisfies Record<LinkKey, () => readonly (number | string)[]>;
  const shippedValues = answersTo(shipped);
  const out: MergeDivergence[] = [];
  for (const link of DIFFERS_LINKS) {
    const held = shippedValues[link.to];
    if (row[link.from] === '' || row[link.to] === '') continue;
    const derived = [...new Set(derivedBy[link.key]().map(String))].sort();
    const movedOff = (d: string): boolean => edits.some((e) => e.change === 'remove' && e.cell === link.to && confirmsLabel(link.to, d, e.value));
    if (derived.every(movedOff) || derived.some((d) => held.some((h) => confirmsLabel(link.to, d, h)))) continue;
    const differs = differsOf(link, held[0] ?? null, derived, shipped, m) as Differs;
    out.push(isDisposable(differs) ? withDisposition(row.tyc, differs, m) : differs);
  }
  return out;
}

/** One row's derived-only cells, weighed against the record as the label merge ships it, before any edit. */
export function derivedOnlyDivergences(row: SpineRow, merged: HolderCells, m: MergeLinks): MergeDivergence[] {
  const ids = spineIds(row);
  return derivedOnlyCells(row, ids, pairVerdict(row, ids.hip, m).hip, merged, m);
}

/** The renumbering of a spine row's GJ, weighed against the record as the label merge ships it. see README.md#the-gj-of-a-hip */
export function renumberedDivergences(row: SpineRow, merged: HolderCells, m: MergeLinks): Renumbered[] {
  const { gl: ships } = merged;
  const naming = cns5Naming(merged, m);
  const curated = merged.gaiaSourceId !== null && m.overrides.has(overrideKey(merged.gaiaSourceId, 'gl'));
  if (curated || row.gl === '' || ships === null || naming?.by !== 'cns5-hip') return [];
  const [value] = naming.gls;
  const held = m.holders('gl', value).some((h) => h.originKey !== merged.originKey);
  return held || confirmsLabel('gl', value, ships) ? [] : [{ kind: 'renumbered', cell: 'gl', ships, value, rule: naming.by }];
}

/** The spine rows without the GJs that left their record for a star no spine record is, which the additions may then admit. */
export function withoutDepartedGjs(rows: readonly SpineRow[], divergences: readonly (readonly MergeDivergence[])[]): SpineRow[] {
  return rows.map((row, i) => (
    divergences[i].some((d) => departureOf(d)?.onto === null) ? { ...row, gl: '' } : row));
}

/** `edited` is the record with `edits` already applied, `row` the spine row with `decided` already applied; `received`:
 *  a HIP moved onto it, whose verdict is on the row it left. */
export function mergeDivergences(
  row: SpineRow, edited: HolderCells, editing: readonly MergeDivergence[], edits: readonly LabelEdit[], m: MergeLinks,
  decided?: PairDecision, received = false,
): MergeDivergence[] {
  const ids = spineIds(row);
  const pair = pairVerdict(row, ids.hip, m);
  if (!received && decided === undefined && pair.divergence?.kind === 'pair-moves') {
    throw new Error(`pair rule not applied: HIP ${pair.divergence.hip} still on Tycho-2 entry ${row.tyc}`);
  }
  const verdict = received ? null : decided ?? pair.divergence;
  return [
    ...(verdict === null ? [] : [verdict]),
    ...editing,
    ...differsCells(row, ids, edited, received || verdict !== null, m, edits),
  ];
}
