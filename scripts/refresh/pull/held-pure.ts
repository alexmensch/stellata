// The rows and answered ids a pull's last run left on disk, read so that the next asks only for the rest. See README.md#asking-only-for-new-ids.

import { readTable, readTableLines, type TableSpec } from '../../util/tsv/table-pure';
import { tsvLine, tsvText } from '../../util/tsv/artifact-pure';
import { ascending } from '../../../src/astro-core/order-pure';
import { cellReader, type Column, type Row } from './columns-pure';

const ANSWERS = ['row', 'none'] as const;
/** What the archive answered for an asked id. */
type Answer = (typeof ANSWERS)[number];

const HINT = 'Re-pull the whole table with --force.';

/** Each id asked for by id, with the rows it answered: none for an id the archive does not hold. */
export type AnsweredIds = ReadonlyMap<string, readonly Row[]>;

export interface HeldRows {
  readonly answered: AnsweredIds;
  /** The rows no id asked for: a selection phase's, whole. */
  readonly selected: readonly Row[];
}

const askedSpec = (file: string, idColumn: string): TableSpec<string> => ({ file, columns: [idColumn, 'answer'], hint: HINT, exact: true });

/** The ids a table cannot account for itself: every id with no row and, where the table also holds rows no id asked for, the ids that have one. */
export function askedText(file: string, idColumn: string, answered: AnsweredIds, hasSelection: boolean): string {
  const { columns } = askedSpec(file, idColumn);
  const listed = [...answered].flatMap(([id, rows]): [string, Answer][] => (
    rows.length === 0 ? [[id, 'none']] : hasSelection ? [[id, 'row']] : []
  ));
  listed.sort(([a], [b]) => ascending(BigInt(a), BigInt(b)));
  return tsvText(columns, listed.map((cells) => tsvLine(file, columns, cells)));
}

export interface HeldFiles {
  readonly table: { readonly file: string; readonly columns: readonly Column[]; readonly text: string };
  readonly asked: { readonly file: string; readonly text: string };
  readonly idColumn: string;
  readonly hasSelection: boolean;
}

export function readHeld({ table, asked, idColumn, hasSelection }: HeldFiles): HeldRows {
  const listed = new Map<string, Answer>();
  for (const row of readTable(askedSpec(asked.file, idColumn), asked.text)) listed.set(row.requiredSourceId(idColumn), row.oneOf('answer', ANSWERS));

  const cellOf = cellReader(table.columns, table.file);
  const answered = new Map<string, Row[]>();
  const selected: Row[] = [];
  const spec = { file: table.file, columns: table.columns.map((c) => c.name), hint: HINT, exact: true };
  for (const line of readTableLines(spec, table.text)) {
    const row = line.split('\t').map((cell) => (cell === '' ? null : cell));
    const id = cellOf(row)(idColumn) ?? '';
    if (hasSelection && !listed.has(id)) {
      selected.push(row);
      continue;
    }
    const rows = answered.get(id);
    if (rows === undefined) answered.set(id, [row]);
    else rows.push(row);
  }
  for (const [id, answer] of listed) {
    if ((answer === 'row') !== answered.has(id)) throw new Error(`${asked.file}: ${id} is listed as "${answer}", which ${table.file} contradicts. ${HINT}`);
    if (answer === 'none') answered.set(id, []);
  }
  return { answered, selected };
}

/** `held` with every id that has no row left out, so that it is asked again. */
export const withoutEmpty = ({ answered, selected }: HeldRows): HeldRows => ({
  answered: new Map([...answered].filter(([, rows]) => rows.length > 0)), selected,
});
