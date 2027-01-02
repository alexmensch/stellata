// ERRATA_REGISTER, the codec of data/errata/errata.tsv. See README.md.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { byText, defineArtifact, nullableCell } from '../../util/tsv/artifact-pure';
import { parseErratumId, parseReading, readingText, type Reading } from './erratum-pure';
import type { RegisterRow } from './register-pure';
import { STATUSES } from './verdicts-pure';

const readingCell = (reading: Reading | null): string => (reading === null ? '' : readingText(reading));
const readingOf = (cell: string): Reading | null => (cell === '' ? null : parseReading(cell));

export const ERRATA_REGISTER = defineArtifact({
  file: DATA_FILES.errata,
  columns: ['id', 'error', 'printed', 'corrected', 'status', 'verified_against', 'stated_in', 'evidence'],
  hint: 'Re-run `pnpm run build:errata`.',
  order: byText((r: RegisterRow) => r.id),
  decode: (row): RegisterRow => ({
    ...parseErratumId(row.raw('id')),
    id: row.raw('id'),
    error: row.raw('error'),
    printed: readingOf(row.raw('printed')),
    corrected: readingOf(row.raw('corrected')),
    status: row.oneOf('status', STATUSES),
    verifiedAgainst: row.text('verified_against'),
    statedIn: row.raw('stated_in'),
    evidence: row.raw('evidence'),
  }),
  encode: (r) => ({
    id: r.id, error: r.error, printed: readingCell(r.printed), corrected: readingCell(r.corrected), status: r.status,
    verified_against: nullableCell(r.verifiedAgainst), stated_in: r.statedIn, evidence: r.evidence,
  }),
});
