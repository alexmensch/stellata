// The passes that address records by index, over the sorted records:
// figures, variability, multiplicity, pair resolution, overlaps and system
// membership. See README.md#the-phases.

import { MULTIPLICITY_LINEAGE, OVERLAP_LINEAGE, RUNTIME_PAIRS_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import { serializeSystemMembership } from '../../../src/catalog-format/system-membership/system-membership-format';
import { MSC_SYSTEMS } from '../../binaries/load/msc-systems-source';
import { pairsFromRows } from '../../binaries/pairs-pure';
import type { FileHashes } from '../../util/build-stamp';
import type { MultiplesTsvRow } from '../companions/multiples-row';
import { systemLookup, systemRows } from '../companions/identity/system-members-pure';
import { decideEclipsingPairs, drawnOrbits, eclipsingStars, listedPairs, periodDisagreements } from '../companions/eclipsing-pair/eclipsing-pairs';
import { resolvePairs } from '../companions/record-index/pair-resolution-pure';
import { decideRelations } from '../companions/relations/relations-pure';
import {
  RUNTIME_PAIRS_CODES, RUNTIME_PAIRS_INVARIANTS, RUNTIME_PAIRS_LINEAGE_BUDGET, runtimePairsLineageLines,
} from '../companions/relations/runtime-pairs-lineage-pure';
import {
  buildCatalogRowIndexMap, buildComponentDesignations, renderableCompanionClaims, renderableOrbitRelations,
  resolvedMemberIndices,
} from '../companions/record-index/record-index';
import {
  binaryPrimaries, buildHipToIndex, geometricClaims, inferBinaries, pairVariableClaims,
} from '../multiplicity/binary-flags-pure';
import { HIP_CCDM } from '../multiplicity/hip-ccdm-source';
import { MULTIPLICITY_CODES, MULTIPLICITY_LINEAGE_BUDGET, multiplicityLineageLines } from '../multiplicity/multiplicity-lineage-pure';
import {
  multiplicityStatuses, multiplicitySummary, type MultiplicityDerivedCounts,
} from '../multiplicity/multiplicity-stage-pure';
import {
  ccdmClaims, collectPhysicalPairKeys, doublesEvidence, parseHipCcdm,
} from '../multiplicity/visual-doubles';
import {
  orbitChainExemption, overlapLabel, physicalOverlaps, shippedPosition,
} from '../overlap/overlap-gate-pure';
import {
  OVERLAP_CODES, OVERLAP_INVARIANTS, OVERLAP_LINEAGE_BUDGET, overlapLineageLines,
} from '../overlap/overlap-lineage-pure';
import { buildFigureLines } from '../parse/constellations/constellations';
import { STELLARIUM } from '../parse/constellations/stellarium-source';
import { GAIA_HIP_XMATCH } from '../parse/gaia-hip-xmatch-source';
import { applyVariability, bridgeGcvsByGaia, gcvsSummary, type VariabilitySource } from '../parse/gcvs/gcvs-parse';
import { GCVS, GCVS_CROSSID } from '../parse/gcvs/gcvs-source';
import type { ReadStarsInputs } from '../parse/read-stars-inputs';
import type { MultiplicityFields, NamedStar } from '../parse/stars-parse';
import { attach, type Sorted } from '../record/record-phase';
import { SIMBAD_OTYPE_MULTIPLE } from '../spectral/spectral-resolve';
import { buildSystemMembership, lentDistanceRecords } from '../system-membership/system-membership-pure';
import { catalogCountedStageLineage } from './catalog-stage-lineage';
import { stopwatch } from '../../util/stopwatch';

export interface SortedPassInputs {
  readonly multiplesRows: readonly MultiplesTsvRow[];
  readonly synthGaiaBridges: ReadonlyMap<string, string>;
  readonly simbadSpectral: ReadStarsInputs['simbadSpectral'];
  /** Records coherence moved onto their system's distance or promotion re-curated onto their anchor's. */
  readonly movedRecords: ReadonlySet<NamedStar>;
  readonly stepInputs: FileHashes;
}

export type SortedPasses = Omit<ReturnType<typeof sortedPasses>, 'records'>;

export function sortedPasses(sorted: Sorted, inputs: SortedPassInputs) {
  const hipToIndex = buildHipToIndex(sorted);
  // Throws if a referenced HIP is missing from the catalog.
  const figureLines = buildFigureLines(STELLARIUM.read(), hipToIndex);

  console.log('Inferring binary/multiple systems...');
  const binariesTime = stopwatch();
  const binaries = inferBinaries(sorted);
  const linked = attach(sorted, (_, i): MultiplicityFields => ({ companionIdx: binaries.nearest[i] }));
  console.log(`  in ${binariesTime()}`);

  const { records, counts: gcvsCounts } = variability(linked);

  console.log('Parsing Hipparcos CCDM double-star cross-reference...');
  const ccdmTime = stopwatch();
  const doubles = doublesEvidence(
    parseHipCcdm(HIP_CCDM.read()), collectPhysicalPairKeys(inputs.multiplesRows), hipToIndex,
  );
  console.log(`  in ${ccdmTime()}`);

  const rowIndexMap = buildCatalogRowIndexMap(records, inputs.synthGaiaBridges);
  const resolvedPairs = resolvePairs(pairsFromRows(inputs.multiplesRows), rowIndexMap);
  const { relations, fates } = decideRelations(resolvedPairs);
  const runtimePairsEmission = catalogCountedStageLineage({
    spec: RUNTIME_PAIRS_LINEAGE, codes: RUNTIME_PAIRS_CODES, lines: () => runtimePairsLineageLines(resolvedPairs, fates),
    budget: RUNTIME_PAIRS_LINEAGE_BUDGET, invariants: RUNTIME_PAIRS_INVARIANTS, inputs: inputs.stepInputs,
  });
  const primaries = binaryPrimaries({
    geometric: (claimed) => geometricClaims(records, binaries.mutual, claimed),
    ccdm: (claimed) => ccdmClaims(records, doubles, claimed),
    'pair-variable': (claimed) => pairVariableClaims(records, claimed),
    'renderable-companion': (claimed) => renderableCompanionClaims(resolvedPairs, records, claimed),
  });

  const eclipsing = decideEclipsingPairs(
    eclipsingStars(records),
    drawnOrbits(resolvedPairs, inputs.multiplesRows),
    listedPairs(MSC_SYSTEMS.read()),
  );
  console.log(`  eclipsing companions: ${eclipsing.pairs.size} named for ${eclipsing.verdicts.length} eclipsing stars on a drawn orbit`);
  for (const v of periodDisagreements(eclipsing.verdicts)) {
    console.log(`    ${overlapLabel(records[v.record], v.record)}: ${v.settledBy} names ${v.orbit?.systemId ?? 'none'}, the period ${v.byPeriod?.systemId ?? 'none'}`);
  }

  const overlaps = physicalOverlaps(
    records, shippedPosition, orbitChainExemption(renderableOrbitRelations(resolvedPairs)),
  );
  console.log(`  physical overlaps outside an orbit chain: ${overlaps.length}`);
  for (const [a, b] of overlaps) {
    console.log(`    ${overlapLabel(records[a], a)} | ${overlapLabel(records[b], b)}`);
  }
  const overlapEmission = catalogCountedStageLineage({
    spec: OVERLAP_LINEAGE, codes: OVERLAP_CODES, lines: () => overlapLineageLines(overlaps, records),
    budget: OVERLAP_LINEAGE_BUDGET, invariants: OVERLAP_INVARIANTS, inputs: inputs.stepInputs,
  });

  const { designations: componentDesignations, ...componentCount } = buildComponentDesignations(resolvedPairs, systemLookup(systemRows(inputs.multiplesRows)));
  const statuses = multiplicityStatuses(
    records, resolvedMemberIndices(resolvedPairs),
    (sourceId) => inputs.simbadSpectral.bySourceId.get(sourceId)?.otype === SIMBAD_OTYPE_MULTIPLE,
  );
  const systems = buildSystemMembership({
    records, multiplicityStatus: statuses.status, wdsPairs: resolvedPairs, doubles,
    geometricPairs: binaries.mutual, lentDistance: lentDistanceRecords(records, inputs.movedRecords),
  });
  const multiplicityEmission = catalogCountedStageLineage({
    spec: MULTIPLICITY_LINEAGE, codes: MULTIPLICITY_CODES,
    lines: () => multiplicityLineageLines({ claims: primaries.verdicts, systems: systems.membership.systems, routes: systems.routes, refusals: systems.refusals }, records),
    budget: MULTIPLICITY_LINEAGE_BUDGET, invariants: [], inputs: inputs.stepInputs,
  });
  const multiplicityDerived: MultiplicityDerivedCounts = {
    ...binaries.counts, ccdmGroups: doubles.ccdmGroupCount, ccdmResolved: doubles.groups.length, ...eclipsing.counts,
    ...componentCount, ...statuses.counts, ...systems.counts,
  };
  console.log(`  ${multiplicitySummary(multiplicityEmission.counts, multiplicityDerived)}`);

  return {
    records, figureLines, gcvsCounts, componentDesignations, rowIndexMap, resolvedPairs, overlapEmission, multiplicityEmission, multiplicityDerived,
    relations, runtimePairsEmission,
    eclipsingPairs: eclipsing.pairs,
    binaryPrimaries: primaries.primaries,
    multiplicityStatus: statuses.status,
    systemMembership: serializeSystemMembership(systems.membership),
  };
}

/** GCVS onto the records: xref.byGaia is bridged from byHip through the Gaia
 *  DR3 ↔ HIP cross-walk, so a record with a gaia_source_id but no HIP still resolves. */
function variability<S extends VariabilitySource>(sorted: Sorted<S>) {
  console.log('Parsing GCVS variable-star catalogue...');
  const gcvsTime = stopwatch();
  const gcvs = GCVS.read();
  const xref = GCVS_CROSSID.read();
  const crosswalkTime = stopwatch();
  const hipToGaia = GAIA_HIP_XMATCH.read().sources;
  console.log(`  Gaia DR3 ↔ HIP cross-walk: ${hipToGaia.size} entries in ${crosswalkTime()}`);
  bridgeGcvsByGaia(xref, hipToGaia);
  const variable = applyVariability(sorted, gcvs, xref);
  console.log(`  ${gcvsSummary(variable.counts)} in ${gcvsTime()}`);
  return variable;
}
