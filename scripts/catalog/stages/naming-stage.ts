// Walked to named: each record's designation constellation, the naming
// authority's tiers, and system distance coherence. See README.md#the-phases.

import { COHERENCE_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import type { FileHashes } from '../../util/build-stamp';
import type { MultiplesTsvRow } from '../companions/multiples-row';
import {
  COHERENCE_CODES, COHERENCE_LINEAGE_BUDGET, coherenceLineageLines, coherenceSummary,
} from '../multiplicity/coherence-lineage-pure';
import { avSolToStar, type DustGrid } from '../distance/dust/dust-deextinction-pure';
import type { CoherenceMoves } from '../distance/refinement/distance-regression-check';
import { applySystemCoherence, systemCoherenceVerdicts, type CoherenceVerdict } from '../multiplicity/system-coherence';
import { applyStarNames, loadStarNamingInputs, starNamingSummary } from '../naming/apply-star-names';
import { CONSTELLATIONS } from '../parse/constellations/constellations';
import { enterPhase, type Records } from '../record/record-phase';
import { catalogCountedStageLineage } from './catalog-stage-lineage';

export type NamingStage = ReturnType<typeof namingStage>;

export function namingStage(
  walked: Records<'walked'>,
  multiplesRows: readonly MultiplesTsvRow[],
  dustGrid: DustGrid,
  stepInputs: FileHashes,
) {
  console.log('Applying the IAU WGSN naming ladder over IV/27A\'s designation constellations...');
  const { named, counts: starNamingCounts } = applyStarNames(walked, loadStarNamingInputs(), CONSTELLATIONS);
  console.log(starNamingSummary(starNamingCounts));

  const coherenceVerdicts = systemCoherenceVerdicts(multiplesRows, named, ({ x, y, z }) => avSolToStar(dustGrid, x, y, z));
  const coherenceEmission = coherenceLineage(coherenceVerdicts, named, stepInputs);
  const coherenceMoves: CoherenceMoves = new Map(coherenceVerdicts.flatMap((v) => (
    v.kind === 'moved' ? [[named[v.idx].originKey, { fromPc: v.from.pc, row: v.row }] as const] : []
  )));
  applySystemCoherence(named, coherenceVerdicts);
  console.log(coherenceSummary(coherenceEmission.counts));
  return { named: enterPhase('named', named), starNamingCounts, coherenceVerdicts, coherenceMoves, coherenceEmission };
}

// A function of its own so its line per record is unreachable once it returns:
// held by the caller, the lines outlive promotion and raise the build's peak heap.
function coherenceLineage(verdicts: readonly CoherenceVerdict[], stars: Records<'walked'>, stepInputs: FileHashes) {
  return catalogCountedStageLineage({
    spec: COHERENCE_LINEAGE, codes: COHERENCE_CODES, lines: () => coherenceLineageLines(verdicts, stars),
    budget: COHERENCE_LINEAGE_BUDGET, invariants: [], inputs: stepInputs,
  });
}

