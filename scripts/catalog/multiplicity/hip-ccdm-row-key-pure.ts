// hip_ccdm.tsv's row key, for the source and for readers that cite a row without opening the file. See README.md#files-in-this-area.

import type { RowKey } from '../../util/sources/row-ref-pure';

export const HIP_CCDM_ROW_KEY: RowKey<number> = { id: 'i239-ccdm', cardinality: 'one', text: String };
