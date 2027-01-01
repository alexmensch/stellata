// The IAU WGSN names table (NEC.csv) with its curated cell corrections applied, declared.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { WGSN_NEC_CORRECTIONS } from './wgsn-nec-corrections-source';
import { parseNecCsv } from './wgsn-parse-pure';

export const WGSN_NEC = defineSource({
  file: DATA_FILES.wgsnNec,
  hint: 'Re-run `pnpm run refresh:iau-wgsn`.',
  members: [WGSN_NEC_CORRECTIONS],
  parse: (input) => parseNecCsv(input.text(), input, { sets: WGSN_NEC_CORRECTIONS.read(), file: WGSN_NEC_CORRECTIONS.file }),
});
