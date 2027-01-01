// Codec for data/membership/merge-divergence.tsv. See spine-comparison/README.md.

import { defineArtifact } from '../../util/tsv/artifact-pure';
import { recordKeyCells, rowRecordIdentifiers } from '../lineage/identity/identity-pure';
import {
  MERGE_DIVERGENCE_COLUMNS, SPINE_DIFF_CELLS, SPINE_DIFF_CHANGES, type MergeDivergenceRow,
} from './ledger-rows-pure';
import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';

export const MERGE_DIVERGENCE = defineArtifact({
  file: DATA_FILES.mergeDivergence,
  columns: MERGE_DIVERGENCE_COLUMNS,
  hint: 'Re-run `pnpm run build:membership`.',
  order: 'by-line',
  decode: (row): MergeDivergenceRow => ({
    ...rowRecordIdentifiers(row),
    cell: row.oneOf('cell', SPINE_DIFF_CELLS),
    change: row.oneOf('change', SPINE_DIFF_CHANGES),
    spine: row.raw('spine'),
    ships: row.raw('ships'),
  }),
  encode: (r) => ({ ...recordKeyCells(r), cell: r.cell, change: r.change, spine: r.spine, ships: r.ships }),
});
