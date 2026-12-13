// A catalogue rule's violations file: its rows, its one text form, and the diff a rule's test fails on. See README.md#how-a-rule-is-counted.

import { compareCodeUnits } from '../../../../src/astro-core/order-pure';
import { readTable } from '../../../util/tsv/table-pure';
import { tsvLine, tsvText } from '../../../util/tsv/artifact-pure';

/** One violating record or pair. `key`, `subject` and `reason` identify it:
 *  `subject` names the stated fact it was measured against, where one record
 *  or pair answers to several, and is empty where a rule has one. `values`
 *  are the measurements that make it a violation, in the rule's column order. */
export interface Violation {
  readonly key: string;
  readonly subject: string;
  readonly reason: string;
  readonly values: readonly string[];
}

export interface ViolationsTable {
  /** The rule's measured-value columns, after `key`, `subject` and `reason`. */
  readonly columns: readonly string[];
  readonly rows: readonly Violation[];
}

export interface ViolationsDiff {
  readonly added: readonly Violation[];
  readonly vanished: readonly Violation[];
}

const LEAD = ['key', 'subject', 'reason'] as const;

export function pairKey(sidA: number, sidB: number): string {
  return [String(sidA), String(sidB)].sort(compareCodeUnits).join(',');
}

const identity = (v: Violation): string => `${v.key}\t${v.subject}\t${v.reason}`;

/** A row as a test failure names it: its identity and its values. */
export function violationText(v: Violation): string {
  return [v.key, v.subject, v.reason, ...v.values].join(' ');
}

function sorted(rows: readonly Violation[]): Violation[] {
  return [...rows].sort((a, b) => compareCodeUnits(identity(a), identity(b)));
}

/** Throws on two rows with one identity: the diff could not tell them apart. */
export function formatViolations(file: string, table: ViolationsTable): string {
  const columns = [...LEAD, ...table.columns];
  const rows = sorted(table.rows);
  for (let i = 1; i < rows.length; i++) {
    if (identity(rows[i]) === identity(rows[i - 1])) {
      throw new Error(`${file}: two rows ${JSON.stringify(identity(rows[i]))}`);
    }
  }
  return tsvText(columns, rows.map((v) => {
    if (v.values.length !== table.columns.length) {
      throw new Error(`${file}: row ${identity(v)} has ${v.values.length} values for ${table.columns.length} columns`);
    }
    return tsvLine(file, columns, [v.key, v.subject, v.reason, ...v.values]);
  }));
}

export function parseViolations(file: string, columns: readonly string[], text: string): ViolationsTable {
  const all = [...LEAD, ...columns];
  const rows = [...readTable({ file, columns: all, hint: 'Rewrite it with UPDATE_SNAPSHOTS=1.', exact: true }, text)]
    .map((row) => ({
      key: row.raw('key'), subject: row.raw('subject'), reason: row.raw('reason'), values: columns.map((c) => row.raw(c)),
    }));
  return { columns, rows };
}

/** Rows are matched on their identity; a moved measurement is neither added nor vanished. */
export function diffViolations(computed: readonly Violation[], committed: readonly Violation[]): ViolationsDiff {
  const have = new Set(committed.map(identity));
  const now = new Set(computed.map(identity));
  return {
    added: sorted(computed.filter((v) => !have.has(identity(v)))),
    vanished: sorted(committed.filter((v) => !now.has(identity(v)))),
  };
}
