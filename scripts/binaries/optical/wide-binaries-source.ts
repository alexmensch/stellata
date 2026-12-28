// El-Badry 2021's wide-binary candidates (refresh:wide-binaries' table), declared.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { parseWideBinaries } from './wide-binary-pure';

export const WIDE_BINARIES = defineSource({
  file: DATA_FILES.wideBinaries,
  hint: 'Re-run `pnpm run refresh:wide-binaries`.',
  parse: (input) => parseWideBinaries(input.text(), input),
});
