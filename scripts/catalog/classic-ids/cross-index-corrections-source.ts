// IV/27A's curated corrections, declared. See README.md#one-designation-two-hd-numbers.

import { defineSource } from '../../util/sources/source';
import { parseCrossIndexCorrectionsTsv } from './classic-ids-parse';

export const CROSS_INDEX_CORRECTIONS = defineSource({
  file: 'data/classic-ids/cross_index_corrections.tsv',
  hint: 'Restore it from the repo — it is hand-curated, not generated.',
  parse: (input) => parseCrossIndexCorrectionsTsv(input.text(), input),
});
