// The IAU WGSN faint-star names (wgsnFaints.csv) with their curated cell corrections applied, declared.
// See README.md#files-in-this-area.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { WGSN_FAINTS_CORRECTIONS } from './wgsn-faints-corrections-source';
import { parseWgsnFaintsCsv } from './wgsn-parse-pure';

export const WGSN_FAINTS = defineSource({
  file: DATA_FILES.wgsnFaints,
  hint: 'Re-run `pnpm run refresh:iau-wgsn`.',
  members: [WGSN_FAINTS_CORRECTIONS],
  parse: (input) => parseWgsnFaintsCsv(input.text(), input, { sets: WGSN_FAINTS_CORRECTIONS.read(), file: WGSN_FAINTS_CORRECTIONS.file }),
});
