// Every stage that writes lineage, in pipeline order, with its codes and its files: what the code list is generated from and trace reads, in that order. See reason-codes/README.md.

import { ASTROMETRY_CODES } from '../../binaries/astrometry/astrometry-lineage-pure';
import { ANCHORS_CODES } from '../../binaries/multiples/anchors-lineage-pure';
import { MASSES_CODES } from '../../binaries/multiples/masses-lineage-pure';
import { ORBITS_CODES } from '../../binaries/orbits/orbits-lineage-pure';
import { PAIRS_CODES } from '../../binaries/pairs-lineage-pure';
import { SYSTEM_PLACEMENT_CODES } from '../../binaries/placement/placement-lineage-pure';
import { BINDING_CODES } from '../../binaries/resolve/binding-lineage-pure';
import { RESOLVE_CODES } from '../../binaries/resolve/resolve-lineage-pure';
import { ALLOCATION_CODES } from '../../sid/allocation-lineage-pure';
import { SIBLING_ARTIFACTS } from '../../sid/sibling-artifacts-pure';
import { CLASSIC_ID_CODES } from '../classic-ids/classic-id-lineage-pure';
import { PROMOTION_CODES } from '../companions/promotion-lineage/promotion-lineage-pure';
import { RUNTIME_PAIRS_CODES } from '../companions/relations/runtime-pairs-lineage-pure';
import { PLACEMENT_CODES } from '../distance/placement-lineage-pure';
import { MEMBERSHIP_CODES } from '../membership/membership-lineage-pure';
import { COHERENCE_CODES } from '../multiplicity/coherence-lineage-pure';
import { MULTIPLICITY_CODES } from '../multiplicity/multiplicity-lineage-pure';
import { NAMING_CODES } from '../naming/naming-lineage-pure';
import { OVERLAP_CODES } from '../overlap/overlap-lineage-pure';
import { BRIGHTNESS_COLOUR_CODES } from '../photometry/brightness-colour-lineage-pure';
import { SIZE_CODES } from '../spectral/size-lineage-pure';
import type { StageCodes } from './reason-codes/reason-codes-pure';
import {
  ALLOCATION_LINEAGE, ANCHORS_LINEAGE, ASTROMETRY_LINEAGE, BINDING_LINEAGE, BRIGHTNESS_COLOUR_LINEAGE, CLASSIC_IDS_LINEAGE, COHERENCE_LINEAGE, OVERLAP_LINEAGE, PROMOTION_LINEAGE, PLACEMENT_LINEAGE, MEMBERSHIP_LINEAGE,
  MASSES_LINEAGE, MULTIPLICITY_LINEAGE, NAMING_LINEAGE, ORBITS_LINEAGE, PAIRS_LINEAGE, RESOLVE_LINEAGE, RUNTIME_PAIRS_LINEAGE, SIZE_LINEAGE, SYSTEM_PLACEMENT_LINEAGE,
  type StageLineageSpec,
} from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export interface LineageStage {
  readonly codes: StageCodes<string>;
  readonly spec: StageLineageSpec<string>;
}

export const LINEAGE_STAGES: readonly LineageStage[] = [
  { codes: BINDING_CODES, spec: BINDING_LINEAGE },
  { codes: RESOLVE_CODES, spec: RESOLVE_LINEAGE },
  { codes: ASTROMETRY_CODES, spec: ASTROMETRY_LINEAGE },
  { codes: ORBITS_CODES, spec: ORBITS_LINEAGE },
  { codes: SYSTEM_PLACEMENT_CODES, spec: SYSTEM_PLACEMENT_LINEAGE },
  { codes: PAIRS_CODES, spec: PAIRS_LINEAGE },
  { codes: ANCHORS_CODES, spec: ANCHORS_LINEAGE },
  { codes: MASSES_CODES, spec: MASSES_LINEAGE },
  { codes: CLASSIC_ID_CODES, spec: CLASSIC_IDS_LINEAGE },
  { codes: MEMBERSHIP_CODES, spec: MEMBERSHIP_LINEAGE },
  { codes: PLACEMENT_CODES, spec: PLACEMENT_LINEAGE },
  { codes: BRIGHTNESS_COLOUR_CODES, spec: BRIGHTNESS_COLOUR_LINEAGE },
  { codes: SIZE_CODES, spec: SIZE_LINEAGE },
  { codes: COHERENCE_CODES, spec: COHERENCE_LINEAGE },
  { codes: PROMOTION_CODES, spec: PROMOTION_LINEAGE },
  { codes: RUNTIME_PAIRS_CODES, spec: RUNTIME_PAIRS_LINEAGE },
  { codes: OVERLAP_CODES, spec: OVERLAP_LINEAGE },
  { codes: MULTIPLICITY_CODES, spec: MULTIPLICITY_LINEAGE },
  { codes: ALLOCATION_CODES, spec: ALLOCATION_LINEAGE },
  { codes: NAMING_CODES, spec: NAMING_LINEAGE },
  ...Object.values(SIBLING_ARTIFACTS).map(({ codes, lineage }) => ({ codes, spec: lineage })),
];
