// build:binaries: Stages 1-6 in order, cut to what they decided, then emitted. See README.md#pipeline-at-a-glance.

import { emitArtifacts } from '../util/emit-artifacts';
import { stageChain } from '../util/heap-budget/stage-chain';
import { binariesEmission, type BinariesDecisions } from './binaries-emission';
import { BINARIES_OUTPUTS } from './binaries-outputs';
import { BAILER_JONES } from '../catalog/distance/refinement/bailer-jones-source';
import { dustDimmedSources } from '../catalog/parse/gcvs/gcvs-light-pure';
import { attachStage3, stage3Counts, type Stage3Result } from './astrometry/attach-astrometry';
import { stage3Report } from './astrometry/stage3-report-pure';
import { lightKeys, loadComponentLight, type LitIndices } from './components/component-light';
import { loadReferenceCatalogs, stage1Counts, type ReferenceCatalogs } from './load/reference-catalogs';
import { coincidenceCheck, coincidences, type Coincidences } from './load/coincident/coincident-companions-pure';
import { COINCIDENT_COMPANIONS } from './load/coincident/coincident-companions-source';
import { stage1Report } from './load/stage1-report-pure';
import { pairMasses } from './masses/pair-masses';
import { attachStage6, stage6Counts, type Stage6Result } from './multiples/attach-multiples';
import { stage6Report } from './multiples/stage6-report-pure';
import type { Stage5Reads, Stage5Result } from './optical/attach-optical';
import { WIDE_BINARIES } from './optical/wide-binaries-source';
import { stage5Report } from './optical/stage5-report-pure';
import { resolveDecisions } from './resolve/resolve-lineage-pure';
import { resolveStage2, type Stage2Result } from './resolve/resolve-pairs';
import { componentsOf } from './resolve/components-pure';
import { stage2Report } from './resolve/stage2-report-pure';
import type { Stage4Result } from './orbits/attach-orbits';
import type { SystemPlacement, SystemReads } from './placement/placement-pure';
import { settleSystems } from './placement/settle-systems';
import { stage4Report } from './orbits/stage4-report-pure';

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
  const bailerJones = BAILER_JONES.read(dustDimmedSources(reference.indices.gcvsLights));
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
export function shippedCoincidences({ reference, multiples }: Pick<StageResults, 'reference' | 'multiples'>): Coincidences {
  return coincidences(multiples.placed.map((p) => p.pair), reference.pairs, reference.coincidentCompanions, reference.indices.msc);
}

/** The stages' results less the reference tables: README.md#heap. */
export function binariesDecisions(results: StageResults): BinariesDecisions {
  const { reference, resolved, astrometry, orbits, optical, placement, multiples } = results;
  const { srcToAstrometry } = reference.indices;
  return {
    resolved: resolveDecisions(resolved), verdicts: resolved.verdicts,
    astrometry: { pairs: astrometry.pairs, astrometry: astrometry.astrometry },
    orbits, optical,
    placement: { groups: placement.groups },
    multiples: {
      rows: multiples.rows, placed: multiples.placed, droppedNoPosition: multiples.droppedNoPosition, massReads: multiples.massReads, anchors: multiples.anchors,
    },
    boundGaiaRows: new Map(componentsOf(astrometry.pairs).flatMap(({ gaia }) => {
      const row = gaia === null ? undefined : srcToAstrometry.get(gaia.value);
      return row === undefined ? [] : [[gaia!.value, row] as const];
    })),
    wdsRowFates: { wdsDedup: reference.wdsDedup, mergedEntries: reference.mergedEntries, blankRescue: reference.blankRescue },
    tallies: { stage1: stage1Counts(reference), stage3: stage3Counts(reference, astrometry), stage6: stage6Counts(multiples) },
    checks: [...reference.checks, coincidenceCheck(shippedCoincidences(results), COINCIDENT_COMPANIONS)],
  };
}

const log = (line: string): void => console.log(`[build-binaries] ${line}`);

async function decideBinaries(): Promise<BinariesDecisions> {
  return binariesDecisions(await runStages(log));
}

export async function main(): Promise<void> {
  emitArtifacts(await stageChain(decideBinaries, binariesEmission));
  for (const f of Object.values(BINARIES_OUTPUTS.files)) log(`wrote ${f}`);
}
