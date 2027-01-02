// Codec for data/membership/release-changes.tsv. See README.md#the-two-lists.

import { defineArtifact } from '../../../util/tsv/artifact-pure';
import { RECORD_KEY_COLUMNS } from '../../lineage/identity/identity-pure';
import { RELEASE_CHANGES, type ReleaseChange } from './release-changes-pure';
import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';

export const RELEASE_CHANGE_LIST = defineArtifact({
  file: DATA_FILES.releaseChanges,
  columns: ['change', 'origin_key', ...RECORD_KEY_COLUMNS, 'cell', 'was', 'now'] as const,
  hint: 'Re-run `pnpm run build:membership`.',
  order: 'by-line',
  decode: (row): ReleaseChange => ({ ...row.cells(), change: row.oneOf('change', RELEASE_CHANGES) }),
  encode: (r) => ({ ...r }),
});
