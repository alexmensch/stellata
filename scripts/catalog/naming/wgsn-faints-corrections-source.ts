// The curated cell corrections to the IAU WGSN's wgsnFaints.csv, declared.

import { defineSource } from '../../util/sources/source';
import { parseFaintsCorrections } from './wgsn-parse-pure';

export const WGSN_FAINTS_CORRECTIONS = defineSource({
  file: 'data/iau-wgsn/wgsn_faints_corrections.tsv',
  hint: 'It is hand-curated; see /data/iau-wgsn/README.md#upstream-quirks-the-pipeline-handles.',
  parse: (input) => parseFaintsCorrections(input.text(), input),
});
