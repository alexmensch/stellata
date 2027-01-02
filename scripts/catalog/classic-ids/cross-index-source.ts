// IV/27A with its curated corrections applied, declared. See README.md#one-designation-two-hd-numbers.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { applyCrossIndexCorrections, parseCrossIndexTsv } from './classic-ids-parse';
import { CROSS_INDEX_CORRECTIONS } from './cross-index-corrections-source';

export const CROSS_INDEX = defineSource({
  file: DATA_FILES.crossIndex,
  hint: 'Refresh the CDS inputs with `pnpm run refresh:classic-ids`.',
  members: [CROSS_INDEX_CORRECTIONS],
  rowKey: { id: 'iv27a', cardinality: 'one', text: (hd: number) => String(hd) },
  parse: (input) => applyCrossIndexCorrections(
    parseCrossIndexTsv(input.text(), input),
    CROSS_INDEX_CORRECTIONS.read(),
    CROSS_INDEX_CORRECTIONS,
  ),
});
