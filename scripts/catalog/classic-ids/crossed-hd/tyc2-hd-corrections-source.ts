// The curated Tycho-2 HD corrections, declared. See README.md#crossed-hd-numbers.

import { defineSource } from '../../../util/sources/source';
import { parseTyc2HdCorrectionsTsv } from './crossed-hd-pure';

export const TYC2_HD_CORRECTIONS = defineSource({
  file: 'data/classic-ids/tyc2_hd_corrections.tsv',
  hint: 'Restore it from the repo — it is hand-curated, not generated.',
  rowKey: { id: 'tyc2-hd-corrections', cardinality: 'one', text: (tyc: string) => tyc },
  parse: (input) => parseTyc2HdCorrectionsTsv(input.text(), input),
});
