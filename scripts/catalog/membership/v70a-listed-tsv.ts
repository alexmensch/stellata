// Codec for data/membership/v70a-listed.tsv. See seeding/README.md#the-rows-it-lists.

import { defineArtifact } from '../../util/tsv/artifact-pure';
import { V70A_LISTED_COLUMNS, V70A_LISTED_REASONS, type V70aListedRow } from './ledger-rows-pure';
import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';

export const V70A_LISTED = defineArtifact({
  file: DATA_FILES.v70aListed,
  columns: V70A_LISTED_COLUMNS,
  hint: 'Re-run `pnpm run build:membership`.',
  order: 'by-line',
  decode: (row): V70aListedRow => ({
    name: row.requiredText('name'),
    comp: row.raw('comp'),
    reason: row.oneOf('reason', V70A_LISTED_REASONS),
    evidence: row.raw('evidence'),
  }),
  encode: (r) => ({ ...r }),
});
