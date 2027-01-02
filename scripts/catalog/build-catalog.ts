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
import { figureHips } from './parse/constellations/constellations';
import { STELLARIUM } from './parse/constellations/stellarium-source';
import { sortIntoRecordOrder } from './record/record-order-pure';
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
  const {
    walked, manifestFounded, stats, placementRemovals, parkedLedger, simbadSourcedDistances, placementEmission, brightnessEmission, sizeEmission,
  } = walkStage(inputs, inputHashes);
  const multiplesRows = readMultiplesTsv();
  const synthGaiaBridges = syntheticGaiaBridges(loadStoredEdges());
  const { named, coherenceVerdicts, starNamingCounts, coherenceMoves, coherenceEmission } = namingStage(
    walked, multiplesRows, inputs.dustGrid, inputHashes,
  );
  const { promoted, movedRecords, lines, identity, mintSynth, stats: promotionStats, counts } = promotionStage(named, multiplesRows, {
    conAssignment: inputs.conAssignment,
    dustGrid: inputs.dustGrid,
    refusals: refusalIndex(stats.refused),
    gaiaAstrometry: inputs.directions.gaiaAstrometry,
    ownMotion: ownMotionFrom(inputs),
    synthGaiaBridges,
    deferred: stats.deferred,
  }, manifestFounded, coherenceVerdicts);
  const figures = figureHips(STELLARIUM.read());
  const { sorted, sortedKey } = sortIntoRecordOrder(
    promoted, (s) => avSolToStar(inputs.dustGrid, s.x, s.y, s.z), (s) => s.hip !== null && figures.has(s.hip),
  );
  const {
    records, figureLines, gcvsCounts, pulsationAnchorCounts, componentDesignations, rowIndexMap, resolvedPairs, relations, eclipsingPairs,
    binaryPrimaries, multiplicityStatus, systemMembership, multiplicityDerived, runtimePairsEmission, overlapEmission, multiplicityEmission,
  } = sortedPasses(sorted, {
    multiplesRows, synthGaiaBridges, simbadSpectral: inputs.simbadSpectral, gcvs: inputs.gcvs, movedRecords,
    stepInputs: inputHashes,
  });
  const ownErrors = ownDistanceErrors(records, { ...inputs.directions, gliese: inputs.gliese });
  return {
    results: {
      inputHashes, sortedKey,
      walk: { parkedLedger, simbadSourcedDistances, placementEmission, brightnessEmission, sizeEmission },
      placementDerived: stats.placementDerived,
      naming: { starNamingCounts, coherenceMoves, coherenceEmission },
      promotion: { stats: promotionStats, counts },
      ownDistanceErrors: ownErrors,
      passes: {
        figureLines, gcvsCounts, pulsationAnchorCounts, componentDesignations, rowIndexMap, resolvedPairs, relations, eclipsingPairs,
        binaryPrimaries, multiplicityStatus, systemMembership, multiplicityDerived, runtimePairsEmission, overlapEmission, multiplicityEmission,
      },
      apsisMap: inputs.apsisMap,
      gspcMap: inputs.gspcMap,
      conLookup: inputs.conAssignment.lookup,
      inputsCounts: inputs.counts,
    },
    sorted: records,
    forAllocation: { placementRemovals, lines, identity, mintSynth, multiplesRows },
  };
}

function allocatedBuild({ results, sorted, forAllocation }: PreAllocation): AllocatedBuild {
  const allocated = allocationStage(sorted, forAllocation.mintSynth, {
    placementRemovals: forAllocation.placementRemovals,
    promotion: forAllocation.lines,
    promotionIdentity: forAllocation.identity,
  }, forAllocation.multiplesRows, results.inputHashes);
  const lineage = promotionEmission(forAllocation, results.inputHashes);
  return { results, sorted, allocated, promotionEmission: lineage };
}

function finalisedBuild({
  results, sorted, allocated: { recordSids, registryTexts, sidSuccessors, emission }, promotionEmission: lineage,
}: AllocatedBuild): FinalisedBuild {
  const final = finaliseStage(sorted, recordSids, results.passes.componentDesignations, results.inputHashes);
  return { results, final, allocated: { registryTexts, sidSuccessors, emission }, promotionEmission: lineage };
}
