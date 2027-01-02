// Every file build:membership writes, as its emitArtifacts declaration. See README.md#files-in-this-area.

import { declareOutputs } from '../../util/emit-artifacts';
import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import {
  LINEAGE_REPO_LAYOUT, stageFamilies, stageOutputFiles, MEMBERSHIP_LINEAGE,
} from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const MEMBERSHIP_OUTPUTS = declareOutputs({
  labelFlips: DATA_FILES.labelFlips,
  manifest: DATA_FILES.membershipManifest,
  components: DATA_FILES.componentLedger,
  bindingReview: DATA_FILES.bindingReview,
  flamsteedRefusals: DATA_FILES.flamsteedRefusals,
  releaseChanges: DATA_FILES.releaseChanges,
  releaseRekeys: DATA_FILES.releaseRekeys,
  pairReview: DATA_FILES.pairReview,
  v70aListed: DATA_FILES.v70aListed,
  ...stageOutputFiles(LINEAGE_REPO_LAYOUT, MEMBERSHIP_LINEAGE),
}, stageFamilies(LINEAGE_REPO_LAYOUT, MEMBERSHIP_LINEAGE));
