// The queued cells' dispositions: columns, reader, lookup. See README.md#disposing-a-queued-cell.

import { PRINTED_FIT_AUTHORITIES, type PrintedFitAuthority } from '../../classic-ids/crossed-hd/printed-fit-pure';
import type { Declared } from '../../../util/sources/source';
import { readTable, type TableRow } from '../../../util/tsv/table-pure';
import { evidenceOf } from '../../../util/tsv/cell-corrections-pure';

export const CELL_DISPOSITION_COLUMNS = ['tyc', 'divergence', 'cell', 'from', 'ships', 'derived', 'basis', 'leaves', 'onto', 'authority', 'printed', 'evidence'] as const;
const DISPOSED_DIVERGENCES = ['differs', 'derived_only', 'unlinked'] as const;
/** The cells a differs or derived-only disposition can settle. */
export const DISPOSED_CELLS = ['hd'] as const;
export type DisposedCell = (typeof DISPOSED_CELLS)[number];
/** The record cells a primary's link to a disposed cell reads. */
const DISPOSED_FROM = ['tyc', 'hip'] as const;
/** Meanings: README.md#disposing-a-queued-cell. */
const CELL_DISPOSITION_BASES = ['issuer_record', 'undecided'] as const;
export type CellDispositionBasis = (typeof CELL_DISPOSITION_BASES)[number];
/** What can settle an unlinked cell. Meanings: README.md#disposing-an-unlinked-cell. */
export const UNLINKED_BASES_BY_CELL = {
  hip: ['blend'],
  gl: ['issuer_record', 'other_star'],
} as const;
export type UnlinkedDisposedCell = keyof typeof UNLINKED_BASES_BY_CELL;
const UNLINKED_DISPOSED_CELLS = ['hip', 'gl'] as const satisfies readonly UnlinkedDisposedCell[];
export const isUnlinkedDisposedCell = (cell: string): cell is UnlinkedDisposedCell => (UNLINKED_DISPOSED_CELLS as readonly string[]).includes(cell);

interface Disposed {
  readonly tyc: string;
  readonly cell: DisposedCell;
  readonly evidence: string;
}

/** see README.md#disposing-a-queued-cell */
export type MoveEvidence = { readonly leaves: string } & (
  | { readonly authority: PrintedFitAuthority; readonly printed: string }
  | { readonly authority: 'simbad'; readonly printed: null });

export interface DiffersDisposition extends Disposed {
  readonly divergence: 'differs';
  readonly basis: CellDispositionBasis;
  /** The record cell the differing link reads: two links can contradict one cell differently. */
  readonly from: (typeof DISPOSED_FROM)[number];
  /** The value the record ships and the ones the primary names, restated: a disposition taken over others is stale. */
  readonly ships: string;
  readonly derived: readonly string[];
}

export type DerivedOnlyDisposition = Disposed & { readonly divergence: 'derived_only'; readonly value: string } & (
  | { readonly basis: 'issuer_record'; readonly move: MoveEvidence }
  | { readonly basis: 'undecided' });

/** `ships` is the value the record ships that only AT-HYG ties to it. */
export type UnlinkedDisposition = {
  readonly divergence: 'unlinked';
  /** Null where the record has none. */
  readonly tyc: string | null;
  readonly ships: string;
  readonly evidence: string;
} & (
  | { readonly cell: 'hip'; readonly basis: 'blend' }
  | { readonly cell: 'gl'; readonly basis: 'issuer_record' }
  /** `onto` is the Tycho-2 entry of the record the number names, null where no spine record is that star. */
  | { readonly cell: 'gl'; readonly basis: 'other_star'; readonly onto: string | null });

export type CellDisposition = DiffersDisposition | DerivedOnlyDisposition | UnlinkedDisposition;

/** What names the cell a disposition settles. */
export type DisposedRef =
  | { readonly divergence: 'differs'; readonly tyc: string; readonly cell: string; readonly from: string }
  | { readonly divergence: 'derived_only'; readonly tyc: string; readonly cell: string; readonly value: string }
  | { readonly divergence: 'unlinked'; readonly tyc: string | null; readonly cell: string; readonly ships: string };

function keyOf(r: DisposedRef): string {
  switch (r.divergence) {
    case 'differs': return `${r.tyc} ${r.cell} from ${r.from}`;
    case 'derived_only': return `${r.tyc} ${r.cell} ${r.value} derived only`;
    case 'unlinked': return `${r.tyc ?? 'no TYC'} ${r.cell} ${r.ships} unlinked`;
  }
}

export class CellDispositions {
  private readonly byKey = new Map<string, CellDisposition>();

  constructor(dispositions: Iterable<CellDisposition> = []) {
    for (const d of dispositions) this.byKey.set(keyOf(d), d);
  }

  /** A derived-only value's disposition, null where it has none. */
  ofValue(ref: Extract<DisposedRef, { divergence: 'derived_only' }>): DerivedOnlyDisposition | null {
    const d = this.byKey.get(keyOf(ref));
    return d?.divergence === 'derived_only' ? d : null;
  }

  /** An unlinked value's disposition, null where it has none. */
  ofUnlinked(ref: Extract<DisposedRef, { divergence: 'unlinked' }>): UnlinkedDisposition | null {
    const d = this.byKey.get(keyOf(ref));
    return d?.divergence === 'unlinked' ? d : null;
  }

  /** A differs link's basis; throws on one taken over other values. */
  basisOfLink(ref: Extract<DisposedRef, { divergence: 'differs' }>, ships: string | null, derived: readonly string[]): CellDispositionBasis | null {
    const d = this.byKey.get(keyOf(ref));
    if (d === undefined || d.divergence !== 'differs') return null;
    if (d.ships !== ships || d.derived.join('|') !== derived.join('|')) {
      throw new Error(`differs disposition for TYC ${keyOf(ref)} was taken over ${d.ships} against ${d.derived.join('|')}, but the record ships ${ships ?? 'none'} against ${derived.join('|')}: review it again`);
    }
    return d.basis;
  }

  /** Throws where a disposition settled no queued cell. `used` names each cell one did. */
  requireAllUsed(used: Iterable<DisposedRef>): void {
    const keys = new Set([...used].map(keyOf));
    const unused = [...this.byKey.keys()].filter((k) => !keys.has(k));
    if (unused.length > 0) throw new Error(`cell dispositions settle no queued cell: ${unused.join(', ')}`);
  }
}

type DispositionRow = TableRow<(typeof CELL_DISPOSITION_COLUMNS)[number]>;

/** Refuses a value in a column the row's kind gives no meaning. */
function requireBlank(row: DispositionRow, columns: readonly (typeof CELL_DISPOSITION_COLUMNS)[number][]): void {
  const filled = columns.filter((c) => row.text(c) !== null);
  if (filled.length > 0) row.fail(`this row states no ${filled.join(', ')}`);
}

function moveEvidence(row: DispositionRow): MoveEvidence {
  const leaves = row.requiredText('leaves');
  const authority = row.oneOf('authority', [...PRINTED_FIT_AUTHORITIES, 'simbad'] as const);
  if (authority !== 'simbad') return { leaves, authority, printed: row.requiredText('printed') };
  requireBlank(row, ['printed']);
  return { leaves, authority, printed: null };
}

function unlinkedDisposition(row: DispositionRow): UnlinkedDisposition {
  requireBlank(row, ['from', 'derived', 'leaves', 'authority', 'printed']);
  const cell = row.oneOf('cell', UNLINKED_DISPOSED_CELLS);
  const ships = row.requiredText('ships');
  const at = { divergence: 'unlinked', tyc: row.text('tyc'), ships, evidence: evidenceOf(row, 'evidence', ships) } as const;
  if (cell === 'gl') {
    const basis = row.oneOf('basis', UNLINKED_BASES_BY_CELL.gl);
    if (basis === 'other_star') return { ...at, cell, basis, onto: row.text('onto') };
    requireBlank(row, ['onto']);
    return { ...at, cell, basis };
  }
  requireBlank(row, ['onto']);
  return { ...at, cell, basis: row.oneOf('basis', UNLINKED_BASES_BY_CELL.hip) };
}

function dispositionOf(row: DispositionRow): CellDisposition {
  const divergence = row.oneOf('divergence', DISPOSED_DIVERGENCES);
  if (divergence === 'unlinked') return unlinkedDisposition(row);
  requireBlank(row, ['onto']);
  const at = { tyc: row.requiredText('tyc'), cell: row.oneOf('cell', DISPOSED_CELLS), evidence: evidenceOf(row, 'evidence', row.requiredText('tyc')) };
  const derived = row.requiredText('derived').split('|');
  const basis = row.oneOf('basis', CELL_DISPOSITION_BASES);
  if (divergence === 'derived_only' && basis === 'issuer_record') {
    requireBlank(row, ['from', 'ships']);
    return { ...at, divergence, value: derived[0], basis, move: moveEvidence(row) };
  }
  requireBlank(row, ['leaves', 'authority', 'printed']);
  if (divergence === 'differs') return { ...at, divergence, from: row.oneOf('from', DISPOSED_FROM), ships: row.requiredText('ships'), derived, basis };
  requireBlank(row, ['from', 'ships']);
  return { ...at, divergence, value: derived[0], basis: 'undecided' };
}

export function parseCellDispositionsTsv(text: string, from: Declared): CellDisposition[] {
  const out: CellDisposition[] = [];
  const seen = new Set<string>();
  for (const row of readTable({ ...from, columns: CELL_DISPOSITION_COLUMNS, exact: true }, text)) {
    const d = dispositionOf(row);
    if (d.divergence === 'derived_only' && row.requiredText('derived').includes('|')) row.fail('a derived_only row names one value');
    const key = keyOf(d);
    if (seen.has(key)) row.fail(`duplicate ${key}`);
    seen.add(key);
    out.push(d);
  }
  return out;
}
