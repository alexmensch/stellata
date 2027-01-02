// The Multiple Star Catalogue's pair table, declared. Apart from msc-source.ts because build:catalog reads it too. See README.md.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { parseMscSystems } from './msc-pure';

export const MSC_HINT = 'Re-run `pnpm run refresh:msc`.';

export const MSC_SYSTEMS = defineSource({
  file: DATA_FILES.mscSystems,
  hint: MSC_HINT,
  parse: (input) => parseMscSystems(input.text(), input),
});
