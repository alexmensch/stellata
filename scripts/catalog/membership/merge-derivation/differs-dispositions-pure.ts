// The queued differs cells' dispositions: columns, reader, lookup. See README.md#disposing-a-queued-differs-cell.

import type { Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import { evidenceOf } from '../../../util/tsv/cell-corrections-pure';

export const DIFFERS_DISPOSITION_COLUMNS = ['tyc', 'cell', 'ships', 'derived', 'basis', 'evidence'] as const;
/** The cells a disposition can settle. */
export const DIFFERS_DISPOSED_CELLS = ['hd'] as const;
export type DiffersDisposedCell = (typeof DIFFERS_DISPOSED_CELLS)[number];
/** Meanings: README.md#disposing-a-queued-differs-cell. */
export const DIFFERS_DISPOSITION_BASES = ['issuer_record', 'undecided'] as const;
export type DiffersDispositionBasis = (typeof DIFFERS_DISPOSITION_BASES)[number];

export interface DiffersDisposition {
  tyc: string;
  cell: DiffersDisposedCell;
  /** The value the record ships and the ones the primary names, restated: a disposition taken over others is stale. */
  ships: string;
  derived: readonly string[];
  basis: DiffersDispositionBasis;
  evidence: string;
}

const keyOf = (tyc: string, cell: string): string => `${tyc} ${cell}`;

export class DiffersDispositions {
  private readonly byCell = new Map<string, DiffersDisposition>();

  constructor(dispositions: Iterable<DiffersDisposition> = []) {
    for (const d of dispositions) this.byCell.set(keyOf(d.tyc, d.cell), d);
  }

  /** The cell's disposition, null where it has none; throws on one taken over other values. */
  of(tyc: string, cell: string, ships: string | null, derived: readonly string[]): DiffersDisposition | null {
    const d = this.byCell.get(keyOf(tyc, cell));
    if (d === undefined) return null;
    if (d.ships !== ships || d.derived.join('|') !== derived.join('|')) {
      throw new Error(`differs disposition for TYC ${tyc} ${cell} was taken over ${d.ships} against ${d.derived.join('|')}, but the record ships ${ships ?? 'none'} against ${derived.join('|')}: review it again`);
    }
    return d;
  }

  /** Throws where a disposition settled no queued cell. `used` holds the TYC and cell of each that did. */
  requireAllUsed(used: Iterable<{ tyc: string; cell: string }>): void {
    const keys = new Set([...used].map((u) => keyOf(u.tyc, u.cell)));
    const unused = [...this.byCell.keys()].filter((k) => !keys.has(k));
    if (unused.length > 0) throw new Error(`differs dispositions settle no queued cell: ${unused.join(', ')}`);
  }
}

export function parseDiffersDispositionsTsv(text: string, from: Declared): DiffersDisposition[] {
  const out: DiffersDisposition[] = [];
  const seen = new Set<string>();
  for (const row of readTable({ ...from, columns: DIFFERS_DISPOSITION_COLUMNS, exact: true }, text)) {
    const tyc = row.requiredText('tyc');
    const cell = row.oneOf('cell', DIFFERS_DISPOSED_CELLS);
    const key = keyOf(tyc, cell);
    if (seen.has(key)) row.fail(`duplicate ${key}`);
    seen.add(key);
    out.push({
      tyc, cell,
      ships: row.requiredText('ships'),
      derived: row.requiredText('derived').split('|'),
      basis: row.oneOf('basis', DIFFERS_DISPOSITION_BASES),
      evidence: evidenceOf(row, 'evidence', key),
    });
  }
  return out;
}
