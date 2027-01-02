// The two files advance:release-baseline writes, as its emitArtifacts declaration. See README.md#the-baseline.

import { declareOutputs } from '../../../util/emit-artifacts';
import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';

export const RELEASE_MANIFEST_OUTPUTS = declareOutputs({
  manifest: DATA_FILES.releaseManifest,
  head: DATA_FILES.releaseManifestHead,
});
