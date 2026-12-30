// The queued cells' dispositions, differs and derived-only: columns, reader, lookup. See README.md#disposing-a-queued-cell.

import type { Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import { evidenceOf } from '../../../util/tsv/cell-corrections-pure';

export const CELL_DISPOSITION_COLUMNS = ['tyc', 'divergence', 'cell', 'from', 'ships', 'derived', 'basis', 'evidence'] as const;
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
  readonly basis: CellDispositionBasis;
  readonly evidence: string;
}

export interface DiffersDisposition extends Disposed {
  readonly divergence: 'differs';
  /** The record cell the differing link reads: two links can contradict one cell differently. */
  readonly from: (typeof DISPOSED_FROM)[number];
  /** The value the record ships and the ones the primary names, restated: a disposition taken over others is stale. */
  readonly ships: string;
  readonly derived: readonly string[];
}

export interface DerivedOnlyDisposition extends Disposed {
  readonly divergence: 'derived_only';
  readonly value: string;
}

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

  /** The cell's basis, null where it has no disposition. */
  basisOf(ref: DisposedRef): CellDispositionBasis | null {
    return this.byKey.get(keyOf(ref))?.basis ?? null;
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

export function parseCellDispositionsTsv(text: string, from: Declared): CellDisposition[] {
  const out: CellDisposition[] = [];
  const seen = new Set<string>();
  for (const row of readTable({ ...from, columns: CELL_DISPOSITION_COLUMNS, exact: true }, text)) {
    const derived = row.requiredText('derived').split('|');
    const cell = { tyc: row.requiredText('tyc'), cell: row.oneOf('cell', DISPOSED_CELLS) };
    let named: Pick<DiffersDisposition, 'divergence' | 'from' | 'ships' | 'derived'> | Pick<DerivedOnlyDisposition, 'divergence' | 'value'>;
    if (row.oneOf('divergence', DISPOSED_DIVERGENCES) === 'differs') {
      named = { divergence: 'differs', from: row.oneOf('from', DISPOSED_FROM), ships: row.requiredText('ships'), derived };
    } else {
      if (row.text('from') !== null || row.text('ships') !== null || derived.length !== 1) row.fail('a derived_only cell ships nothing: leave from and ships empty and name one value');
      named = { divergence: 'derived_only', value: derived[0] };
    }
    const key = keyOf({ ...cell, ...named });
    if (seen.has(key)) row.fail(`duplicate ${key}`);
    seen.add(key);
    out.push({ ...cell, ...named, basis: row.oneOf('basis', CELL_DISPOSITION_BASES), evidence: evidenceOf(row, 'evidence', key) });
  }
  return out;
}
