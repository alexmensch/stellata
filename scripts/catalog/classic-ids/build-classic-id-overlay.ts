// Emit data/classic-ids/classic_id_overlay.tsv — the source_id-keyed classic
// designation overlay — with its lineage and the two gate queues it views. See README.md.

import { loadClassicIdCrossWalks } from './binding-candidates';
import { loadBindingEvidence, loadHipVMag, measuredPositions } from '../membership/binding/binding-evidence';
import { printedVLookups } from '../photometry/v-magnitude-pure';
import { GLIESE } from '../gliese-source';
import { TYCHO2 } from '../tycho2-source';
import { hipReadings } from '../membership/positional-witness/positional-witness-pure';
import { HIP2 } from '../sources/hip2-source';
import {
  buildClassicIdOverlay,
  type ClassicIdOverlay,
  type OverlayJoinCounts,
} from './classic-id-overlay-pure';
import {
  CLASSIC_ID_CODES, CLASSIC_ID_COUNT_STAGES, CLASSIC_ID_INVARIANTS, CLASSIC_ID_LINEAGE_BUDGET, classicIdLineage,
  rejectedBindingsView, routeDisagreementsView,
} from './classic-id-lineage-pure';
import { CLASSIC_ID_KEYS } from './classic-id-keys';
import { REJECTED_BINDINGS } from './rejected-bindings-tsv';
import { ROUTE_DISAGREEMENTS } from './route-disagreements-tsv';
import { CLASSIC_ID_OVERLAY, overlayRows } from './classic-id-overlay-tsv';
import { emitArtifacts } from '../../util/emit-artifacts';
import { stepInputHashes } from '../../util/step-input-hashes';
import { CLASSIC_ID_OUTPUTS } from './classic-id-overlay-outputs';
import { countSnapshotCheck } from '../../util/snapshot-check';
import { derivedStage, nestByStage, type CountValue } from '../../util/counts/count-stages-pure';
import { CLASSIC_ID_OVERLAY_COUNTS } from './classic-id-overlay-expected-json';
import { codeCount, type StageCounts } from '../lineage/reason-codes/reason-codes-pure';
import { LINEAGE_LAYOUT } from '../lineage/storage/lineage-layout-pure';
import { stageLines, stageLineageText } from '../lineage/lineage-row-pure';
import { countedStageLineage } from '../lineage/stage-lineage';
import { CLASSIC_IDS_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

const {
  overlay: OUT_OVERLAY, disagreements: OUT_DISAGREEMENTS, rejected: OUT_REJECTED,
} = CLASSIC_ID_OUTPUTS.files;

function logOverlay(
  overlay: ClassicIdOverlay, counts: OverlayJoinCounts, codes: StageCounts<typeof CLASSIC_ID_CODES>,
): void {
  const n = codeCount(CLASSIC_ID_CODES, codes);
  console.log(
    `overlay: ${overlay.size} source_ids — hd ${counts.overlayHd}, ` +
      `hip ${counts.overlayHip}, hr ${counts.overlayHr}, gj ${counts.overlayGj}, ` +
      `bayer ${counts.overlayBayer}, flamsteed ${counts.overlayFlamsteed}`,
  );
  console.log(
    `HD→TYC route: ${counts.tycResolvedToSource} / ${counts.tyc2HdDistinctTyc} ` +
      `IV/25 Tycho ids resolve (${counts.tycUnresolved} absent from the ` +
      `best-neighbour walk); HIP-route cross-check ${n('route.agree')} agree, ` +
      `${n('route.disagree')} disagree, ${n('route.hip-only')} HIP-only`,
  );
  console.log(
    `binding gate: dropped ${counts.gateRejectedMag} rows on G−V, ` +
      `${counts.gateRejectedSibling} on sibling-letter attribution; ` +
      `${counts.gateSkippedNoPrintedV} rows carry no printed V under any tier ` +
      `and bind on the sibling arm alone (gateable via printed_hip ${counts.gateableVia.printed_hip}, ` +
      `tycho2 ${counts.gateableVia.tycho2}, gliese ${counts.gateableVia.gliese}); ` +
      `${counts.gateSkippedNullGMag} have a row but no published G`,
  );
}

export async function main(): Promise<void> {
  const tycho2 = TYCHO2.read();
  const { evidence, gaiaAstrometry } = loadBindingEvidence(
    printedVLookups(loadHipVMag(), tycho2, GLIESE.read()),
  );
  const walks = await loadClassicIdCrossWalks();
  const hip2 = HIP2.read().astrometry;
  const positions = measuredPositions(gaiaAstrometry, hip2, hipReadings(hip2, tycho2), walks.hipToSource);
  const join = buildClassicIdOverlay({ ...walks, evidence, positions });
  const rows = classicIdLineage(join, CLASSIC_ID_KEYS);
  const disagreements = routeDisagreementsView(rows);
  const rejected = rejectedBindingsView(rows);

  const lineage = countedStageLineage({
    layout: LINEAGE_LAYOUT,
    spec: CLASSIC_IDS_LINEAGE,
    inputs: stepInputHashes(),
    diffed: 'classic-ids',
    lines: () => stageLines(CLASSIC_ID_CODES, rows),
    render: (sorted) => ({ 'classic-ids': stageLineageText(CLASSIC_ID_CODES, sorted) }),
    joins: () => [],
    budget: CLASSIC_ID_LINEAGE_BUDGET,
    invariants: CLASSIC_ID_INVARIANTS,
    argv: process.argv.slice(2),
  }, CLASSIC_ID_CODES);
  logOverlay(join.overlay, join.counts, lineage.counts);
  emitArtifacts({
    outputs: CLASSIC_ID_OUTPUTS,
    files: {
      overlay: CLASSIC_ID_OVERLAY.serialize(overlayRows(join.overlay)),
      disagreements: ROUTE_DISAGREEMENTS.serialize(disagreements),
      rejected: REJECTED_BINDINGS.serialize(rejected),
      ...lineage.files,
    },
    members: lineage.members,
    checks: [...lineage.checks, countSnapshotCheck(CLASSIC_ID_OVERLAY_COUNTS, {
      actual: nestByStage<(typeof CLASSIC_ID_COUNT_STAGES)[number], CountValue>(CLASSIC_ID_COUNT_STAGES, [
        { stage: CLASSIC_IDS_LINEAGE.stage, block: { kind: 'counted', counts: lineage.counts } },
        { stage: derivedStage(CLASSIC_IDS_LINEAGE.stage), block: { kind: 'counted', counts: { ...join.counts } } },
      ]),
      failureLabel: 'classic-id-overlay count',
    })],
  });
  console.log(`wrote ${OUT_OVERLAY}`);
  console.log(`wrote ${OUT_DISAGREEMENTS} (${disagreements.length} rows)`);
  console.log(`wrote ${OUT_REJECTED} (${rejected.length} rows)`);
}
