// build:catalog's wiring: each stage in phase order, then the one emission
// of CATALOG_OUTPUTS. See README.md and stages/README.md.

import type { FileHashes } from '../util/build-stamp';
import { emitArtifacts } from '../util/emit-artifacts';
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
import { catalogEmission, startCatalogBuild, type PreAllocation } from './stages/catalog-emission';
import { finaliseStage } from './stages/finalise-stage';
import { namingStage } from './stages/naming-stage';
import { promotionStage } from './stages/promotion-stage';
import { sortedPasses } from './stages/sorted-stage';
import { walkStage } from './stages/walk-stage';

export async function main() {
  const inputHashes = startCatalogBuild();
  const built = await preAllocationStages(inputHashes);
  const allocated = allocationStage(built.sorted, built.promotion.mintSynth, {
    placementRemovals: built.walk.placementRemovals,
    promotion: built.promotion.lines,
    promotionIdentity: built.promotion.identity,
  }, built.multiplesRows, inputHashes);
  const final = finaliseStage(built.sorted, allocated, built.passes.componentDesignations, inputHashes);
  emitArtifacts(catalogEmission(built, allocated, final, inputHashes));
}

// A function of its own so the reference tables are unreachable once it returns:
// held through SID allocation, encoding and emission, the build runs out of heap.
async function preAllocationStages(inputHashes: FileHashes): Promise<PreAllocation> {
  const inputs = await loadReadStarsInputs();
  const { walked, ...walk } = walkStage(inputs, inputHashes);
  const multiplesRows = readMultiplesTsv();
  const synthGaiaBridges = syntheticGaiaBridges(loadStoredEdges());
  const { named, ...naming } = namingStage(walked, multiplesRows, inputs.dustGrid, inputHashes);
  const { promoted, ...promotion } = promotionStage(named, multiplesRows, {
    conAssignment: inputs.conAssignment,
    dustGrid: inputs.dustGrid,
    refusals: refusalIndex(walk.stats.refused),
    gaiaAstrometry: inputs.directions.gaiaAstrometry,
    ownMotion: ownMotionFrom(inputs),
    synthGaiaBridges,
    deferred: walk.stats.deferred,
  }, walk.manifestFounded, naming.coherenceVerdicts);
  const figures = figureHips(STELLARIUM.read());
  const { sorted, sortedKey } = sortIntoRecordOrder(
    promoted, (s) => avSolToStar(inputs.dustGrid, s.x, s.y, s.z), (s) => s.hip !== null && figures.has(s.hip),
  );
  const { records, ...passes } = sortedPasses(sorted, {
    multiplesRows, synthGaiaBridges, simbadSpectral: inputs.simbadSpectral, gcvs: inputs.gcvs, movedRecords: promotion.movedRecords,
    stepInputs: inputHashes,
  });
  const ownErrors = ownDistanceErrors(records, { ...inputs.directions, gliese: inputs.gliese });
  return {
    walk, naming, promotion, sorted: records, sortedKey, passes, multiplesRows, ownDistanceErrors: ownErrors,
    apsisMap: inputs.apsisMap,
    gspcMap: inputs.gspcMap,
    conLookup: inputs.conAssignment.lookup,
    inputsCounts: inputs.counts,
  };
}
