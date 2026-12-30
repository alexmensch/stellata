// The queued cells' dispositions, differs and derived-only: columns, reader, lookup. See README.md#disposing-a-queued-cell.

import { PRINTED_FIT_AUTHORITIES, type PrintedFitAuthority } from '../../classic-ids/crossed-hd/printed-fit-pure';
import type { Declared } from '../../../util/sources/source';
import { readTable, type TableRow } from '../../../util/tsv/table-pure';
import { evidenceOf } from '../../../util/tsv/cell-corrections-pure';

export const CELL_DISPOSITION_COLUMNS = ['tyc', 'divergence', 'cell', 'from', 'ships', 'derived', 'basis', 'leaves', 'authority', 'printed', 'evidence'] as const;
const DISPOSED_DIVERGENCES = ['differs', 'derived_only'] as const;
/** The cells a disposition can settle. */
export const DISPOSED_CELLS = ['hd'] as const;
export type DisposedCell = (typeof DISPOSED_CELLS)[number];
/** The record cells a primary's link to a disposed cell reads. */
const DISPOSED_FROM = ['tyc', 'hip'] as const;
/** Meanings: README.md#disposing-a-queued-cell. */
const CELL_DISPOSITION_BASES = ['issuer_record', 'undecided'] as const;
export type CellDispositionBasis = (typeof CELL_DISPOSITION_BASES)[number];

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

export type CellDisposition = DiffersDisposition | DerivedOnlyDisposition;

/** What names the cell a disposition settles. */
export type DisposedRef =
  | { readonly divergence: 'differs'; readonly tyc: string; readonly cell: string; readonly from: string }
  | { readonly divergence: 'derived_only'; readonly tyc: string; readonly cell: string; readonly value: string };

const keyOf = (r: DisposedRef): string =>
  (r.divergence === 'differs' ? `${r.tyc} ${r.cell} from ${r.from}` : `${r.tyc} ${r.cell} ${r.value} derived only`);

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

function dispositionOf(row: DispositionRow): CellDisposition {
  const at = { tyc: row.requiredText('tyc'), cell: row.oneOf('cell', DISPOSED_CELLS), evidence: evidenceOf(row, 'evidence', row.requiredText('tyc')) };
  const derived = row.requiredText('derived').split('|');
  const basis = row.oneOf('basis', CELL_DISPOSITION_BASES);
  const divergence = row.oneOf('divergence', DISPOSED_DIVERGENCES);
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
