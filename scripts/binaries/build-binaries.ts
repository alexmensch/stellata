// build:binaries: Stages 1-6 in order, then Stage 7's count snapshot check gates multiples.tsv, the verdicts and every binaries lineage stage. See README.md#pipeline-at-a-glance.

import { emitArtifacts } from '../util/emit-artifacts';
import { countSnapshotCheck } from '../util/snapshot-check';
import { BUILD_BINARIES_COUNTS } from './build-binaries-expected-json';
import { stepInputHashes } from '../util/step-input-hashes';
import type { FileHashes } from '../util/build-stamp';
import type { StageCodes } from '../catalog/lineage/reason-codes/reason-codes-pure';
import { countedStageLineage, foldedStageLineage, mergedEmissions, namedStageRun, stageLineage, type NamedStage } from '../catalog/lineage/stage-lineage';
import { BINARIES_OUTPUTS } from './binaries-outputs';
import { PAIRS_CODES, PAIRS_LINEAGE_BUDGET, pairsIdentity, pairsLineageLines } from './pairs-lineage-pure';
import { BAILER_JONES } from '../catalog/distance/refinement/bailer-jones-source';
import { identityText } from '../catalog/lineage/identity/identity-pure';
import { binariesCounts } from './counts/binaries-counts';
import { MULTIPLES_TSV } from './multiples-tsv';
import { BINDING_VERDICTS_TSV, bindingVerdictRow } from './resolve/binding-audit/binding-verdicts-tsv';
import { attachStage3, type Stage3Result } from './astrometry/attach-astrometry';
import {
  ASTROMETRY_CODES, ASTROMETRY_INVARIANTS, ASTROMETRY_LINEAGE_BUDGET, astrometryCounts, astrometryLineageLines,
} from './astrometry/astrometry-lineage-pure';
import { stage3Report } from './astrometry/stage3-report-pure';
import { lightKeys, loadComponentLight, type LitIndices } from './components/component-light';
import { loadReferenceCatalogs, type ReferenceCatalogs } from './load/reference-catalogs';
import { coincidenceCheck, coincidences, type Coincidences } from './load/coincident/coincident-companions-pure';
import { COINCIDENT_COMPANIONS } from './load/coincident/coincident-companions-source';
import { stage1Report } from './load/stage1-report-pure';
import { pairMasses } from './masses/pair-masses';
import { ANCHORS_CODES, ANCHORS_INVARIANTS, ANCHORS_LINEAGE_BUDGET, anchorsLineageLines } from './multiples/anchors-lineage-pure';
import { attachStage6, type Stage6Result } from './multiples/attach-multiples';
import { MASSES_CODES, MASSES_INVARIANTS, MASSES_LINEAGE_BUDGET, massesLineageLines } from './multiples/masses-lineage-pure';
import { stage6Report } from './multiples/stage6-report-pure';
import type { Stage5Reads, Stage5Result } from './optical/attach-optical';
import { keeps } from './optical/witnesses-pure';
import { WIDE_BINARIES } from './optical/wide-binaries-source';
import { stage5Report } from './optical/stage5-report-pure';
import { resolveStage2, type Stage2Result } from './resolve/resolve-pairs';
import { componentsOf } from './resolve/components-pure';
import { BINDING_CODES, BINDING_LINEAGE_BUDGET, bindingLineageLines } from './resolve/binding-lineage-pure';
import {
  RESOLVE_CODES, RESOLVE_INVARIANTS, RESOLVE_LINEAGE_BUDGET, resolveCounts, resolveLineageLines,
} from './resolve/resolve-lineage-pure';
import { stage2Report } from './resolve/stage2-report-pure';
import type { Stage4Result } from './orbits/attach-orbits';
import type { SystemPlacement, SystemReads } from './placement/placement-pure';
import {
  placementLineageLines, SYSTEM_PLACEMENT_CODES, SYSTEM_PLACEMENT_INVARIANTS, SYSTEM_PLACEMENT_LINEAGE_BUDGET,
} from './placement/placement-lineage-pure';
import { settleSystems } from './placement/settle-systems';
import {
  ORBITS_CODES, ORBITS_INVARIANTS, ORBITS_LINEAGE_BUDGET, orbitsCounts, orbitsLineageLines,
} from './orbits/orbits-lineage-pure';
import { stage4Report } from './orbits/stage4-report-pure';
import {
  ANCHORS_LINEAGE, ASTROMETRY_LINEAGE, BINDING_LINEAGE, MASSES_LINEAGE, ORBITS_LINEAGE, PAIRS_LINEAGE, RESOLVE_LINEAGE, SYSTEM_PLACEMENT_LINEAGE,
} from '../../src/catalog-format/pipeline-outputs/lineage-files';

export interface StageResults {
  readonly reference: ReferenceCatalogs;
  readonly resolved: Stage2Result;
  readonly astrometry: Stage3Result;
  readonly orbits: Stage4Result;
  readonly optical: Stage5Result;
  readonly placement: SystemPlacement;
  /** What Stage 5 judged each pair at. */
  readonly systemReads: SystemReads;
  readonly opticalReads: Stage5Reads;
  readonly multiples: Stage6Result;
}

export async function runStages(log: (line: string) => void): Promise<StageResults> {
  const loaded = await loadReferenceCatalogs('read');
  for (const line of stage1Report(loaded)) log(line);
  const resolved = resolveStage2(loaded);
  const reference: ReferenceCatalogs = Object.freeze({
    ...loaded, simbadWdsXids: resolved.simbad.xids,
    indices: Object.freeze({ ...loaded.indices, simbadWdsSpectra: resolved.simbad.spectra }),
  });
  for (const line of stage2Report(resolved)) log(line);
  const astrometry = attachStage3(resolved, reference);
  for (const line of stage3Report(reference, astrometry)) log(line);
  const light = loadComponentLight(lightKeys(astrometry.pairs, reference.simbadWdsXids.values(), reference.indices), reference.indices.values, reference.typedWdsSources);
  const indices: LitIndices = { ...reference.indices, light };
  const masses = pairMasses(astrometry.pairs, indices);
  const bailerJones = BAILER_JONES.read();
  const boundSources = new Set(componentsOf(astrometry.pairs).flatMap(({ gaia }) => (gaia === null ? [] : [gaia.value])));
  const opticalReads: Stage5Reads = {
    indices: reference.indices, masses, rejections: reference.opticalPairRejections, wideBinaries: WIDE_BINARIES.read(boundSources),
  };
  const { placement, closerSides, readingsOf, orbits, optical, rounds } = settleSystems(astrometry, reference, opticalReads, bailerJones);
  log(`system placement: settled in ${rounds} rounds`);
  for (const line of stage4Report(orbits)) log(line);
  for (const line of stage5Report(optical)) log(line);
  const multiples = attachStage6(astrometry, orbits, optical, placement, { indices, simbadWdsXids: reference.simbadWdsXids, bailerJones });
  for (const line of stage6Report(multiples)) log(line);
  return { reference, resolved, astrometry, orbits, optical, placement, systemReads: { closerSides, readingsOf }, opticalReads, multiples };
}

/** load/coincident/README.md#the-check */
export function shippedCoincidences({ reference, optical, multiples }: Pick<StageResults, 'reference' | 'optical' | 'multiples'>): Coincidences {
  const unplaced = new Set(multiples.droppedNoPosition);
  const shipped = [...optical.optical].flatMap(([p, judgement]) => (keeps(judgement) && !unplaced.has(p) ? [p.pair] : []));
  return coincidences(shipped, reference.pairs, reference.coincidentCompanions, reference.indices.msc);
}

const log = (line: string): void => console.log(`[build-binaries] ${line}`);

/** One binaries lineage stage's run, its files named for it, over the step's input hashes. */
function binariesRun<F extends string, S extends F, C extends StageCodes<string, S>>(
  inputs: FileHashes, stage: Omit<NamedStage<F, S, C>, 'inputs'>,
) {
  return namedStageRun<F, S, C>({ ...stage, inputs } as NamedStage<F, S, C>);
}

export async function main(): Promise<void> {
  const results = await runStages(log);
  const { reference, resolved, astrometry: routed, orbits: sourced, optical, multiples } = results;
  const inputs = stepInputHashes();
  const binding = countedStageLineage(binariesRun(inputs, {
    spec: BINDING_LINEAGE, codes: BINDING_CODES, lines: () => bindingLineageLines(multiples.rows), budget: BINDING_LINEAGE_BUDGET, invariants: [],
  }), BINDING_CODES);
  const resolve = foldedStageLineage(binariesRun(inputs, {
    spec: RESOLVE_LINEAGE, codes: RESOLVE_CODES, lines: () => resolveLineageLines(resolved), budget: RESOLVE_LINEAGE_BUDGET, invariants: RESOLVE_INVARIANTS,
  }), resolveCounts);
  const astrometry = foldedStageLineage(binariesRun(inputs, {
    spec: ASTROMETRY_LINEAGE, codes: ASTROMETRY_CODES, lines: () => astrometryLineageLines(routed, reference.indices.srcToAstrometry), budget: ASTROMETRY_LINEAGE_BUDGET,
    invariants: ASTROMETRY_INVARIANTS,
  }), astrometryCounts);
  const orbits = foldedStageLineage(binariesRun(inputs, {
    spec: ORBITS_LINEAGE, codes: ORBITS_CODES, lines: () => orbitsLineageLines(sourced), budget: ORBITS_LINEAGE_BUDGET, invariants: ORBITS_INVARIANTS,
  }), orbitsCounts);
  const placement = countedStageLineage(binariesRun(inputs, {
    spec: SYSTEM_PLACEMENT_LINEAGE, codes: SYSTEM_PLACEMENT_CODES, lines: () => placementLineageLines(results), budget: SYSTEM_PLACEMENT_LINEAGE_BUDGET,
    invariants: SYSTEM_PLACEMENT_INVARIANTS,
  }), SYSTEM_PLACEMENT_CODES);
  const pairs = countedStageLineage(binariesRun(inputs, {
    spec: PAIRS_LINEAGE, codes: PAIRS_CODES, lines: () => pairsLineageLines({ reference, optical, multiples }), budget: PAIRS_LINEAGE_BUDGET,
    invariants: [], siblings: () => ({ 'pairs.identity': identityText(pairsIdentity({ reference, optical, multiples })) }),
  }), PAIRS_CODES);
  const anchors = stageLineage(binariesRun(inputs, {
    spec: ANCHORS_LINEAGE, codes: ANCHORS_CODES, lines: () => anchorsLineageLines(multiples.anchors), budget: ANCHORS_LINEAGE_BUDGET,
    invariants: ANCHORS_INVARIANTS,
  }));
  const masses = stageLineage(binariesRun(inputs, {
    spec: MASSES_LINEAGE, codes: MASSES_CODES, lines: () => massesLineageLines(multiples.massReads), budget: MASSES_LINEAGE_BUDGET,
    invariants: MASSES_INVARIANTS,
  }));
  const lineage = mergedEmissions([binding, resolve, astrometry, orbits, placement, pairs, anchors, masses]);
  emitArtifacts({
    outputs: BINARIES_OUTPUTS,
    files: {
      multiples: MULTIPLES_TSV.serialize(multiples.rows),
      bindingVerdicts: BINDING_VERDICTS_TSV.serialize(resolved.verdicts.map(bindingVerdictRow)),
      ...lineage.files,
    },
    members: lineage.members,
    checks: [
      ...reference.checks,
      ...lineage.checks,
      coincidenceCheck(shippedCoincidences(results), COINCIDENT_COMPANIONS),
      countSnapshotCheck(BUILD_BINARIES_COUNTS, {
        actual: binariesCounts(results, { binding: binding.counts, resolve: resolve.counts, astrometry: astrometry.counts, orbits: orbits.counts, placement: placement.counts, pairs: pairs.counts }),
        failureLabel: 'build-binaries count',
      }),
    ],
  });
  for (const f of Object.values(BINARIES_OUTPUTS.files)) log(`wrote ${f}`);
}
