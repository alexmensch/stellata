// REASON_CODES, the committed reason-code list's codec. See README.md.

import { byText, defineArtifact } from '../../../util/tsv/artifact-pure';
import { readTable, type TableRow } from '../../../util/tsv/table-pure';
import { LINEAGE_ROLES } from '../lineage-row-pure';
import { CODE_STATUSES, type ListedCode, type ReasonCodeEntry } from './reason-code-list-pure';
import { CODE_EFFECTS } from './reason-codes-pure';
import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { fileAtMergeBase } from '../../../util/git-provenance';
import { isIsoDate, type IsoDate } from '../../../util/iso-date-pure';

const HINT = 'Re-run `pnpm run lineage:codes`.';

const COLUMNS = ['code', 'stage', 'effect', 'role', 'status', 'added', 'retired', 'description'] as const;
type Column = (typeof COLUMNS)[number];
const DATE_COLUMNS = ['added', 'retired'] as const satisfies readonly Column[];
type DateColumn = (typeof DATE_COLUMNS)[number];

function undatedCode(row: TableRow<Column>): Omit<ReasonCodeEntry, DateColumn> {
  return {
    code: row.raw('code'),
    stage: row.raw('stage'),
    effect: row.oneOf('effect', CODE_EFFECTS),
    role: row.oneOf('role', LINEAGE_ROLES),
    status: row.oneOf('status', CODE_STATUSES),
    description: row.raw('description'),
  };
}

function dateCell(row: TableRow<Column>, column: DateColumn): IsoDate {
  const text = row.raw(column);
  if (!isIsoDate(text)) throw new Error(`${row.raw('code')}: ${column} "${text}" is not a date. ${HINT}`);
  return text;
}

const datesOf = (row: TableRow<Column>): Pick<ReasonCodeEntry, DateColumn> => ({
  added: dateCell(row, 'added'),
  retired: row.raw('retired') === '' ? null : dateCell(row, 'retired'),
});

export const REASON_CODES = defineArtifact({
  file: DATA_FILES.reasonCodes,
  columns: COLUMNS,
  hint: HINT,
  order: byText((e: ReasonCodeEntry) => e.code),
  decode: (row): ReasonCodeEntry => ({ ...undatedCode(row), ...datesOf(row) }),
  encode: (e) => ({
    code: e.code,
    stage: e.stage,
    effect: e.effect,
    role: e.role,
    status: e.status,
    added: e.added,
    retired: e.retired ?? '',
    description: e.description,
  }),
});

/** An older copy of the list, read by its own header: one that predates the date columns holds no dates. */
export function parseListedCodes(text: string): ListedCode[] {
  const columns = COLUMNS.filter((c) => !(DATE_COLUMNS as readonly Column[]).includes(c));
  const rows = readTable<Column>({ file: REASON_CODES.file, columns, optional: DATE_COLUMNS, hint: HINT }, text);
  return [...rows].map((row) => ({ ...undatedCode(row), ...(row.has('added') ? datesOf(row) : {}) }));
}

/** The list as main last shipped it: empty where main has none yet, null where no merge-base can be read. */
export function listedCodesAtMergeBase(): ListedCode[] | null {
  const base = fileAtMergeBase(REASON_CODES.file);
  if (base.kind === 'no-merge-base') return null;
  return base.kind === 'absent' ? [] : parseListedCodes(base.text);
}
