// The reviewed cells' dispositions: columns and reader. See README.md#disposing-a-queued-cell.

import { PRINTED_FIT_AUTHORITIES, type PrintedFitAuthority } from '../../classic-ids/crossed-hd/printed-fit-pure';
import type { Declared } from '../../../util/sources/source';
import { readTable, type TableRow } from '../../../util/tsv/table-pure';
import { evidenceOf } from '../../../util/tsv/cell-corrections-pure';

export const CELL_DISPOSITION_COLUMNS = ['tyc', 'divergence', 'cell', 'from', 'ships', 'derived', 'basis', 'leaves', 'onto', 'authority', 'printed', 'fault', 'evidence'] as const;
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
const UNLINKED_BASES_BY_CELL = {
  hip: ['blend', 'simbad_entry'],
  gl: ['issuer_record', 'cns5_position', 'blend', 'other_star'],
} as const;
export type UnlinkedDisposedCell = keyof typeof UNLINKED_BASES_BY_CELL;
const UNLINKED_DISPOSED_CELLS = Object.keys(UNLINKED_BASES_BY_CELL) as UnlinkedDisposedCell[];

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
  readonly ships: string;
  readonly evidence: string;
} & (
  | { readonly cell: 'hip'; readonly tyc: string; readonly basis: 'blend' | 'simbad_entry' }
  /** The record, by its Tycho-2 entry or by its HIP where it has none. */
  | { readonly cell: 'gl'; readonly basis: 'issuer_record' | 'cns5_position' | 'blend' } & (
    | { readonly tyc: string; readonly hip: null }
    | { readonly tyc: null; readonly hip: number })
  /** `onto` is the Tycho-2 entry of the record the number names, null where no Tycho-2 entry's record is that star. */
  | { readonly cell: 'gl'; readonly tyc: string; readonly basis: 'other_star'; readonly onto: string | null });

export type CellDisposition = DiffersDisposition | DerivedOnlyDisposition | UnlinkedDisposition;

/** What names the cell a disposition settles; two rows may not share one. */
function keyOf(d: CellDisposition): string {
  switch (d.divergence) {
    case 'differs': return `${d.tyc} ${d.cell} from ${d.from}`;
    case 'derived_only': return `${d.tyc} ${d.cell} ${d.value} derived only`;
    case 'unlinked': return `${d.tyc ?? 'no TYC'} ${d.cell} ${d.ships} unlinked`;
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
  requireBlank(row, ['derived', 'leaves', 'authority', 'printed']);
  const cell = row.oneOf('cell', UNLINKED_DISPOSED_CELLS);
  if (cell !== 'gl' || row.text('tyc') !== null) requireBlank(row, ['from']);
  const ships = row.requiredText('ships');
  const at = { divergence: 'unlinked', ships, evidence: evidenceOf(row, 'evidence', ships) } as const;
  if (cell === 'gl') {
    const basis = row.oneOf('basis', UNLINKED_BASES_BY_CELL.gl);
    if (basis === 'other_star') return { ...at, cell, tyc: row.requiredText('tyc'), basis, onto: row.text('onto') };
    requireBlank(row, ['onto']);
    const tyc = row.text('tyc');
    return tyc !== null ? { ...at, cell, basis, tyc, hip: null }
      : { ...at, cell, basis, tyc, hip: row.int('from') ?? row.fail('a GJ row names its record by tyc, or by its HIP in from') };
  }
  requireBlank(row, ['onto']);
  return { ...at, cell, tyc: row.requiredText('tyc'), basis: row.oneOf('basis', UNLINKED_BASES_BY_CELL.hip) };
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
