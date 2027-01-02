// What build:errata writes, as its emitArtifacts declaration.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { declareOutputs } from '../../util/emit-artifacts';

export const ERRATA_OUTPUTS = declareOutputs({ errata: DATA_FILES.errata });
