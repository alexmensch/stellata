// How build:catalog's stages write their lineage: each from its NamedStage, counted where it has a count block. See README.md.

import type { StageCodes } from '../lineage/reason-codes/reason-codes-pure';
import { countedStageLineage, namedStageRun, stageLineage, type NamedStage } from '../lineage/stage-lineage';

export function catalogStageLineage<F extends string, S extends F, C extends StageCodes<string, S>>(
  stage: NamedStage<F, S, C>,
) {
  return stageLineage(namedStageRun(stage));
}

export function catalogCountedStageLineage<F extends string, S extends F, B extends string, L extends B>(
  stage: NamedStage<F, S, StageCodes<B, S, L>>,
) {
  return countedStageLineage(namedStageRun(stage), stage.codes);
}
