// Stage 7: the stages' decisions as build:binaries' one emission — multiples.tsv, the verdicts, every binaries lineage stage and the checks that gate them. See README.md#heap.

import type { CalibratedGaiaRow } from '../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { StageCodes } from '../catalog/lineage/reason-codes/reason-codes-pure';
import { identityText } from '../catalog/lineage/identity/identity-pure';
import { countedStageLineage, foldedStageLineage, mergedEmissions, namedStageRun, stageLineage, type NamedStage } from '../catalog/lineage/stage-lineage';
import type { FileHashes } from '../util/build-stamp';
import type { Check, Emission } from '../util/emit-artifacts';
import { countSnapshotCheck } from '../util/snapshot-check';
import { stepInputHashes } from '../util/step-input-hashes';
import {
  ASTROMETRY_CODES, ASTROMETRY_INVARIANTS, ASTROMETRY_LINEAGE_BUDGET, astrometryCounts, astrometryLineageLines, type RoutedPairs,
} from './astrometry/astrometry-lineage-pure';
import { BINARIES_OUTPUTS } from './binaries-outputs';
import { BUILD_BINARIES_COUNTS } from './build-binaries-expected-json';
import { binariesCounts, type StageTallies } from './counts/binaries-counts';
import { ANCHORS_CODES, ANCHORS_INVARIANTS, ANCHORS_LINEAGE_BUDGET, anchorsLineageLines } from './multiples/anchors-lineage-pure';
import type { Stage6Result } from './multiples/attach-multiples';
import { MASSES_CODES, MASSES_INVARIANTS, MASSES_LINEAGE_BUDGET, massesLineageLines } from './multiples/masses-lineage-pure';
import { MULTIPLES_TSV } from './multiples-tsv';
import type { Stage5Result } from './optical/attach-optical';
import type { Stage4Result } from './orbits/attach-orbits';
import {
  ORBITS_CODES, ORBITS_INVARIANTS, ORBITS_LINEAGE_BUDGET, orbitsCounts, orbitsLineageLines,
} from './orbits/orbits-lineage-pure';
import { PAIRS_CODES, PAIRS_LINEAGE_BUDGET, pairsIdentity, pairsLineageLines, type PairDecisions } from './pairs-lineage-pure';
import {
  placementLineageLines, SYSTEM_PLACEMENT_CODES, SYSTEM_PLACEMENT_INVARIANTS, SYSTEM_PLACEMENT_LINEAGE_BUDGET, type PlacementDecisions,
} from './placement/placement-lineage-pure';
import { BINDING_CODES, BINDING_LINEAGE_BUDGET, bindingLineageLines } from './resolve/binding-lineage-pure';
import { BINDING_VERDICTS_TSV, bindingVerdictRow } from './resolve/binding-audit/binding-verdicts-tsv';
import {
  RESOLVE_CODES, RESOLVE_INVARIANTS, RESOLVE_LINEAGE_BUDGET, resolveCounts, resolveLineageLines, type ResolveDecisions,
} from './resolve/resolve-lineage-pure';
import type { Stage2Result } from './resolve/resolve-pairs';
import {
  ANCHORS_LINEAGE, ASTROMETRY_LINEAGE, BINDING_LINEAGE, MASSES_LINEAGE, ORBITS_LINEAGE, PAIRS_LINEAGE, RESOLVE_LINEAGE, SYSTEM_PLACEMENT_LINEAGE,
} from '../../src/catalog-format/pipeline-outputs/lineage-files';

/** What Stages 1-6 decided, holding none of the tables they read: README.md#heap. */
export interface BinariesDecisions {
  readonly resolved: ResolveDecisions;
  readonly verdicts: Stage2Result['verdicts'];
  readonly astrometry: RoutedPairs;
  /** The Gaia row of each source a component binds, where the pull holds one. */
  readonly boundGaiaRows: ReadonlyMap<string, CalibratedGaiaRow>;
  readonly orbits: Stage4Result;
  readonly optical: Stage5Result;
  readonly placement: PlacementDecisions['placement'];
  readonly multiples: Pick<Stage6Result, 'rows' | 'placed' | 'droppedNoPosition' | 'massReads' | 'anchors'>;
  /** The WDS rows Stage 1 dropped, merged or left blank. */
  readonly wdsRowFates: PairDecisions['reference'];
  readonly tallies: StageTallies;
  /** Stage 1's row bands and the companions-at-one-place check. */
  readonly checks: readonly Check[];
}

/** One binaries lineage stage's run, its files named for it, over the step's input hashes. */
function binariesRun<F extends string, S extends F, C extends StageCodes<string, S>>(
  inputs: FileHashes, stage: Omit<NamedStage<F, S, C>, 'inputs'>,
) {
  return namedStageRun<F, S, C>({ ...stage, inputs } as NamedStage<F, S, C>);
}

export function binariesEmission(decisions: BinariesDecisions): Emission<keyof typeof BINARIES_OUTPUTS.files> {
  const { resolved, verdicts, astrometry: routed, boundGaiaRows, orbits: sourced, optical, multiples, wdsRowFates: reference, tallies, checks } = decisions;
  const inputs = stepInputHashes();
  const binding = countedStageLineage(binariesRun(inputs, {
    spec: BINDING_LINEAGE, codes: BINDING_CODES, lines: () => bindingLineageLines(multiples.rows), budget: BINDING_LINEAGE_BUDGET, invariants: [],
  }), BINDING_CODES);
  const resolve = foldedStageLineage(binariesRun(inputs, {
    spec: RESOLVE_LINEAGE, codes: RESOLVE_CODES, lines: () => resolveLineageLines(resolved), budget: RESOLVE_LINEAGE_BUDGET, invariants: RESOLVE_INVARIANTS,
  }), resolveCounts);
  const astrometry = foldedStageLineage(binariesRun(inputs, {
    spec: ASTROMETRY_LINEAGE, codes: ASTROMETRY_CODES, lines: () => astrometryLineageLines(routed, boundGaiaRows), budget: ASTROMETRY_LINEAGE_BUDGET,
    invariants: ASTROMETRY_INVARIANTS,
  }), astrometryCounts);
  const orbits = foldedStageLineage(binariesRun(inputs, {
    spec: ORBITS_LINEAGE, codes: ORBITS_CODES, lines: () => orbitsLineageLines(sourced), budget: ORBITS_LINEAGE_BUDGET, invariants: ORBITS_INVARIANTS,
  }), orbitsCounts);
  const placement = countedStageLineage(binariesRun(inputs, {
    spec: SYSTEM_PLACEMENT_LINEAGE, codes: SYSTEM_PLACEMENT_CODES, lines: () => placementLineageLines(decisions), budget: SYSTEM_PLACEMENT_LINEAGE_BUDGET,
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
  return {
    outputs: BINARIES_OUTPUTS,
    files: {
      multiples: MULTIPLES_TSV.serialize(multiples.rows),
      bindingVerdicts: BINDING_VERDICTS_TSV.serialize(verdicts.map(bindingVerdictRow)),
      ...lineage.files,
    },
    members: lineage.members,
    checks: [
      ...checks,
      ...lineage.checks,
      countSnapshotCheck(BUILD_BINARIES_COUNTS, {
        actual: binariesCounts(tallies, { binding: binding.counts, resolve: resolve.counts, astrometry: astrometry.counts, orbits: orbits.counts, placement: placement.counts, pairs: pairs.counts }),
        failureLabel: 'build-binaries count',
      }),
    ],
  };
}
