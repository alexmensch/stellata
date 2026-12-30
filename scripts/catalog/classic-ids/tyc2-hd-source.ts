// IV/25, the Tycho-2 → HD cross-identification, with its curated corrections applied, declared. See crossed-hd/README.md#crossed-hd-numbers.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { parseTyc2HdTsv } from './classic-ids-parse';
import { applyTyc2HdCorrections, parseTyc2HdCorrectionsTsv } from './crossed-hd/crossed-hd-pure';
import { TYC2_HD_CORRECTIONS } from './crossed-hd/tyc2-hd-corrections-source';

export const TYC2_HD = defineSource({
  file: DATA_FILES.tyc2Hd,
  hint: 'Refresh the CDS inputs with `pnpm run refresh:classic-ids`.',
  members: [TYC2_HD_CORRECTIONS],
  rowKey: { id: 'iv25', cardinality: 'one', text: (tyc: string) => tyc },
  parse: (input) => {
    const [corrections] = input.members;
    return applyTyc2HdCorrections(
      parseTyc2HdTsv(input.text(), input),
      parseTyc2HdCorrectionsTsv(corrections.text(), corrections),
      corrections,
    );
  },
});
