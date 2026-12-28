// The file refresh:wide-binaries writes, as its emitArtifacts declaration. See README.md.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { declareOutputs } from '../../util/emit-artifacts';

export const WIDE_BINARIES_OUTPUTS = declareOutputs({ pairs: DATA_FILES.wideBinaries });
