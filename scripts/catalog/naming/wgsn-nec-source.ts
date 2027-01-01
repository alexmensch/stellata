// The IAU WGSN names table (NEC.csv) with its curated cell corrections applied, declared.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource, type Declared } from '../../util/sources/source';
import { parseNecCorrections, parseNecCsv } from './wgsn-parse-pure';

const CORRECTIONS: Declared = {
  file: 'data/iau-wgsn/wgsn_nec_corrections.tsv',
  hint: 'It is hand-curated; see /data/iau-wgsn/README.md#upstream-quirks-the-pipeline-handles.',
};

export const WGSN_NEC = defineSource({
  file: DATA_FILES.wgsnNec,
  hint: 'Re-run `pnpm run refresh:iau-wgsn`.',
  members: [CORRECTIONS],
  parse: (input) => {
    const [corrections] = input.members;
    return parseNecCsv(input.text(), input, { sets: parseNecCorrections(corrections.text(), corrections), file: corrections.file });
  },
});
