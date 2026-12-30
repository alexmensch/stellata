// The queued differs cells' dispositions: columns, reader, lookup. See README.md#disposing-a-queued-differs-cell.

import type { Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import { evidenceOf } from '../../../util/tsv/cell-corrections-pure';

export const DIFFERS_DISPOSITION_COLUMNS = ['tyc', 'cell', 'from', 'ships', 'derived', 'basis', 'evidence'] as const;
/** The cells a disposition can settle. */
export const DIFFERS_DISPOSED_CELLS = ['hd'] as const;
export type DiffersDisposedCell = (typeof DIFFERS_DISPOSED_CELLS)[number];
/** The record cells a primary's link to a disposed cell reads. */
export const DIFFERS_DISPOSED_FROM = ['tyc', 'hip'] as const;
/** Meanings: README.md#disposing-a-queued-differs-cell. */
export const DIFFERS_DISPOSITION_BASES = ['issuer_record', 'undecided'] as const;
export type DiffersDispositionBasis = (typeof DIFFERS_DISPOSITION_BASES)[number];

export interface DiffersDisposition {
  tyc: string;
  cell: DiffersDisposedCell;
  /** The record cell the differing link reads: two links can contradict one cell differently. */
  from: (typeof DIFFERS_DISPOSED_FROM)[number];
  /** The value the record ships and the ones the primary names, restated: a disposition taken over others is stale. */
  ships: string;
  derived: readonly string[];
  basis: DiffersDispositionBasis;
  evidence: string;
}

interface DisposedLink { readonly tyc: string; readonly cell: string; readonly from: string }

const keyOf = ({ tyc, cell, from }: DisposedLink): string => `${tyc} ${cell} from ${from}`;

export class DiffersDispositions {
  private readonly byLink = new Map<string, DiffersDisposition>();

  constructor(dispositions: Iterable<DiffersDisposition> = []) {
    for (const d of dispositions) this.byLink.set(keyOf(d), d);
  }

  /** The link's disposition, null where it has none; throws on one taken over other values. */
  of(link: DisposedLink, ships: string | null, derived: readonly string[]): DiffersDisposition | null {
    const d = this.byLink.get(keyOf(link));
    if (d === undefined) return null;
    if (d.ships !== ships || d.derived.join('|') !== derived.join('|')) {
      throw new Error(`differs disposition for TYC ${keyOf(link)} was taken over ${d.ships} against ${d.derived.join('|')}, but the record ships ${ships ?? 'none'} against ${derived.join('|')}: review it again`);
    }
    return d;
  }

  /** Throws where a disposition settled no queued cell. `used` holds the link of each that did. */
  requireAllUsed(used: Iterable<DisposedLink>): void {
    const keys = new Set([...used].map(keyOf));
    const unused = [...this.byLink.keys()].filter((k) => !keys.has(k));
    if (unused.length > 0) throw new Error(`differs dispositions settle no queued cell: ${unused.join(', ')}`);
  }
}

export function parseDiffersDispositionsTsv(text: string, from: Declared): DiffersDisposition[] {
  const out: DiffersDisposition[] = [];
  const seen = new Set<string>();
  for (const row of readTable({ ...from, columns: DIFFERS_DISPOSITION_COLUMNS, exact: true }, text)) {
    const tyc = row.requiredText('tyc');
    const cell = row.oneOf('cell', DIFFERS_DISPOSED_CELLS);
    const from = row.oneOf('from', DIFFERS_DISPOSED_FROM);
    const key = keyOf({ tyc, cell, from });
    if (seen.has(key)) row.fail(`duplicate ${key}`);
    seen.add(key);
    out.push({
      tyc, cell, from,
      ships: row.requiredText('ships'),
      derived: row.requiredText('derived').split('|'),
      basis: row.oneOf('basis', DIFFERS_DISPOSITION_BASES),
      evidence: evidenceOf(row, 'evidence', key),
    });
  }
  return out;
}
