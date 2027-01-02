// The curated cell corrections to the IAU WGSN's NEC.csv, declared.

import { defineSource } from '../../util/sources/source';
import { parseNecCorrections } from './wgsn-parse-pure';

export const WGSN_NEC_CORRECTIONS = defineSource({
  file: 'data/iau-wgsn/wgsn_nec_corrections.tsv',
  hint: 'It is hand-curated; see /data/iau-wgsn/README.md#upstream-quirks-the-pipeline-handles.',
  parse: (input) => parseNecCorrections(input.text(), input),
});
