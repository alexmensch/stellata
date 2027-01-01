// Codec for data/membership/release-rekeys.tsv. See README.md#the-two-lists.

import { defineArtifact } from '../../../util/tsv/artifact-pure';
import type { Rekey } from './release-changes-pure';
import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';

export const RELEASE_REKEYS = defineArtifact({
  file: DATA_FILES.releaseRekeys,
  columns: ['was', 'now'] as const,
  hint: 'Re-run `pnpm run build:membership`.',
  order: 'by-line',
  decode: (row): Rekey => ({ was: row.requiredText('was'), now: row.requiredText('now') }),
  encode: (r) => ({ ...r }),
});
