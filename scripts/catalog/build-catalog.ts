// build:catalog's wiring: each stage in phase order, chained into the one
// emission of CATALOG_OUTPUTS. See README.md and stages/README.md.

import { emitArtifacts } from '../util/emit-artifacts';
import { stageChain } from '../util/heap-budget/stage-chain';
import { syntheticGaiaBridges } from '../sid/sid-pure';
import { loadStoredEdges } from '../sid/stored-edges';
import { refusalIndex } from './companions/identity/refusal-index';
import { readMultiplesTsv } from './companions/multiples-row';
import { avSolToStar } from './distance/dust/dust-deextinction-pure';
import { ownMotionFrom } from './distance/space-motion';
import { ownDistanceErrors } from './distance/parallax/own-parallax-pure';
import { loadReadStarsInputs } from './parse/read-stars-inputs';
import { sortByApparentV } from './record/record-order-pure';
import { allocationStage } from './stages/allocation-stage';
import { catalogEmission, startCatalogBuild } from './stages/catalog-emission';
import { finaliseStage } from './stages/finalise-stage';
import type { AllocatedBuild, FinalisedBuild, PreAllocation } from './stages/hand-offs';
import { namingStage } from './stages/naming-stage';
import { promotionEmission, promotionStage } from './stages/promotion-stage';
import { sortedPasses } from './stages/sorted-stage';
import { walkStage } from './stages/walk-stage';

export async function main() {
  emitArtifacts(await stageChain(preAllocationStages, allocatedBuild, finalisedBuild, catalogEmission));
}

async function preAllocationStages(): Promise<PreAllocation> {
  const inputHashes = startCatalogBuild();
  const inputs = await loadReadStarsInputs();
  const { walked, manifestFounded, stats, placementRemovals, ...walk } = walkStage(inputs, inputHashes);
  const multiplesRows = readMultiplesTsv();
  const synthGaiaBridges = syntheticGaiaBridges(loadStoredEdges());
  const { named, coherenceVerdicts, ...naming } = namingStage(walked, multiplesRows, inputs.dustGrid, inputHashes);
  const { promoted, movedRecords, lines, identity, mintSynth, ...promotion } = promotionStage(named, multiplesRows, {
    conAssignment: inputs.conAssignment,
    dustGrid: inputs.dustGrid,
    refusals: refusalIndex(stats.refused),
    gaiaAstrometry: inputs.directions.gaiaAstrometry,
    ownMotion: ownMotionFrom(inputs),
    synthGaiaBridges,
    deferred: stats.deferred,
  }, manifestFounded, coherenceVerdicts);
  const { sorted, sortedKey } = sortByApparentV(promoted, (s) => avSolToStar(inputs.dustGrid, s.x, s.y, s.z));
  const { records, ...passes } = sortedPasses(sorted, {
    multiplesRows, synthGaiaBridges, simbadSpectral: inputs.simbadSpectral, gcvs: inputs.gcvs, movedRecords,
    stepInputs: inputHashes,
  });
  const ownErrors = ownDistanceErrors(records, { ...inputs.directions, gliese: inputs.gliese });
  return {
    inputHashes, walk, naming, promotion, sorted: records, sortedKey, passes, ownDistanceErrors: ownErrors,
    placementDerived: stats.placementDerived,
    forAllocation: { placementRemovals, lines, identity, mintSynth, multiplesRows },
    apsisMap: inputs.apsisMap,
    gspcMap: inputs.gspcMap,
    conLookup: inputs.conAssignment.lookup,
    inputsCounts: inputs.counts,
  };
}

function allocatedBuild({ forAllocation, ...built }: PreAllocation): AllocatedBuild {
  const allocated = allocationStage(built.sorted, forAllocation.mintSynth, {
    placementRemovals: forAllocation.placementRemovals,
    promotion: forAllocation.lines,
    promotionIdentity: forAllocation.identity,
  }, forAllocation.multiplesRows, built.inputHashes);
  const lineage = promotionEmission(forAllocation, built.inputHashes);
  return { ...built, allocated, promotionEmission: lineage };
}

function finalisedBuild({ sorted, allocated: { recordSids, ...allocated }, ...built }: AllocatedBuild): FinalisedBuild {
  const final = finaliseStage(sorted, recordSids, built.passes.componentDesignations, built.inputHashes);
  return { ...built, allocated, final };
}
