// The last release's manifest, declared: the baseline. See README.md#the-baseline.

import { defineSource } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import type { ManifestTable } from './release-changes-pure';
import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';

export const RELEASE_MANIFEST = defineSource({
  file: DATA_FILES.releaseManifest,
  hint: 'Re-run `pnpm run advance:release-baseline`.',
  parse: (input): ManifestTable => {
    const text = input.text();
    const columns = text.slice(0, text.indexOf('\n')).split('\t');
    return {
      columns,
      rows: { *[Symbol.iterator]() { for (const row of readTable({ file: input.file, hint: input.hint, columns, exact: true }, text)) yield row.cells(); } },
    };
  },
});
