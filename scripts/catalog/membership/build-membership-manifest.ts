// `pnpm run build:membership` — emit data/membership/: the membership manifest,
// the component ledger and the binding review queue, plus the label
// merge's review queue. See README.md.

import { emitArtifacts, type Check, type Emission } from '../../util/emit-artifacts';
import { stageChain } from '../../util/heap-budget/stage-chain';
import { stepInputHashes } from '../../util/step-input-hashes';
import { artifactRows } from '../../util/sources/source';
import { MEMBERSHIP_OUTPUTS } from './membership-manifest-outputs';
import { identityText } from '../lineage/identity/identity-pure';
import { KEY_CHANGE_KINDS } from '../lineage/lineage-diff-pure';
import { readIdentity, streamLineageRows } from '../lineage/lineage-io';
import type { LineageRow } from '../lineage/lineage-row-pure';
import { existsSync } from 'node:fs';
import { LINEAGE_LAYOUT } from '../lineage/storage/lineage-layout-pure';
import { stageLines, stageLineageText } from '../lineage/lineage-row-pure';
import { countedStageLineage } from '../lineage/stage-lineage';
import { derivedStage, nestByStage } from '../../util/counts/count-stages-pure';
import { MEMBERSHIP_COUNTS } from './membership-manifest-expected-json';
import {
  MEMBERSHIP_CODES, MEMBERSHIP_INVARIANTS, MEMBERSHIP_LINEAGE_BUDGET, identityLookup, membershipSummary,
  componentsOfBindingLineage, multiplesComponentJoin,
} from './membership-lineage-pure';
import { countSnapshotCheck } from '../../util/snapshot-check';
import { loadBindingEvidence, loadHipVMag, measuredPositions } from './binding/binding-evidence';
import { HIP2 } from '../sources/hip2-source';
import { printedVLookups } from '../photometry/v-magnitude-pure';
import { gaiaHas5pSolution } from '../distance/gaia-distrust';
import { tycho2Cover } from '../tycho2-cover-pure';
import { CLASSIC_ID_OVERLAY, overlayMap } from '../classic-ids/classic-id-overlay-tsv';
import { CLASSIC_ID_OVERRIDES } from '../classic-ids/label-merge/classic-id-overrides-source';
import {
  LABEL_FLIPS,
} from '../classic-ids/label-merge/label-flips-tsv';
import { readFloorSelection } from './magnitude-term/magnitude-selection';
import { hipReadings } from './positional-witness/positional-witness-pure';
import { magnitudeTermBlock, magnitudeTermSummary } from './magnitude-term/magnitude-term-pure';
import { ORIGIN_KEYS } from './origin-keys';
import { loadPrimaryTables } from '../primaries/primaries-tables';
import {
  MEMBERSHIP_COUNT_STAGES,
  decideMembership,
  membershipRecords,
  type MembershipDecisions,
  type MembershipResult,
} from './membership-manifest-pure';
import { COMPONENT_LEDGER } from './component-ledger-tsv';
import { BINDING_REVIEW } from './binding-review-tsv';
import { FLAMSTEED_REFUSAL_LEDGER } from '../flamsteed/flamsteed-refusals-tsv';
import { releaseDiff, releaseDiffCounts } from './release-baseline/release-changes-pure';
import { RELEASE_CHANGE_LIST } from './release-baseline/release-changes-tsv';
import { RELEASE_REKEYS } from './release-baseline/release-rekeys-tsv';
import { RELEASE_MANIFEST } from './release-baseline/release-manifest-source';
import { SAMEAS_OVERRIDES } from '../../sid/sameas-source';
import { PAIR_REVIEW } from './pair-review-tsv';
import { V70A_LISTED } from './v70a-listed-tsv';
import { MEMBERSHIP_MANIFEST } from './membership-manifest-tsv';
import { BINDING_REVIEW_DISPOSITIONS } from './binding/binding-review-dispositions-source';
import { SIMBAD_TYC_HD } from '../simbad/simbad-tyc-hd-source';
import { CELL_DISPOSITIONS } from './merge-derivation/cell-dispositions-source';
import { PAIR_REVIEW_DISPOSITIONS } from './pair-review-dispositions-source';
import { stageFile, BINDING_LINEAGE, MEMBERSHIP_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import { sourcesWithSiblingComponent } from './binding/binding-gate-pure';
import { SIBLING_RENDERED, SIBLING_UNRENDERED, siblingRenderedSourceIds } from './sibling-rendered-source';

/** The baseline's own binaries stage, never multiples.tsv: a step read would close build:binaries → build:membership. */
function baselineBindingRows(baselineDir: string): Iterable<LineageRow> {
  const file = stageFile(baselineDir, BINDING_LINEAGE.stage);
  return existsSync(file) ? streamLineageRows(file) : [];
}

interface TableVerdicts {
  readonly tycho2Check: Check;
  readonly magnitudeBlock: ReturnType<typeof magnitudeTermBlock>;
}

interface DecidedMembership extends TableVerdicts {
  readonly decisions: MembershipDecisions;
}

interface RecordedMembership extends TableVerdicts {
  readonly result: MembershipResult;
}

async function loadAndDecide(): Promise<DecidedMembership> {
  const tables = await loadPrimaryTables();
  const { evidence, gaiaAstrometry, wdsXids } = loadBindingEvidence(
    printedVLookups(loadHipVMag(), tables.tycho2, tables.gliese),
  );
  const hip2 = HIP2.read().astrometry;
  const readings = hipReadings(hip2, tables.tycho2);
  const magnitudeTerm = await readFloorSelection(readings);
  const decisions = decideMembership({
    tables,
    overlay: overlayMap(artifactRows(CLASSIC_ID_OVERLAY)),
    overrides: CLASSIC_ID_OVERRIDES.read(),
    siblingRenderedSourceIds: siblingRenderedSourceIds(
      sourcesWithSiblingComponent(wdsXids), SIBLING_RENDERED.read(), SIBLING_UNRENDERED.read(),
    ),
    evidence,
    positions: {
      ...measuredPositions(gaiaAstrometry, hip2, readings, tables.hipToSource), keptNearHip: magnitudeTerm?.keptNearHip ?? new Map(),
    },
    dispositions: BINDING_REVIEW_DISPOSITIONS.read(),
    simbadTycHd: SIMBAD_TYC_HD.read(),
    pairDispositions: PAIR_REVIEW_DISPOSITIONS.read(),
    cellDispositions: CELL_DISPOSITIONS.read(),
    magnitudeTerm,
    publishesGaiaParallax: (sourceId) => {
      const row = gaiaAstrometry.get(sourceId);
      return row !== undefined && gaiaHas5pSolution(row);
    },
    keys: ORIGIN_KEYS,
  });
  const shippedTycs = new Set(decisions.rows.flatMap(({ tyc }) => tyc ?? []));
  return { decisions, tycho2Check: tycho2Cover(shippedTycs, tables.tycho2), magnitudeBlock: magnitudeTermBlock(magnitudeTerm) };
}

function recordMembership({ decisions, tycho2Check, magnitudeBlock }: DecidedMembership): RecordedMembership {
  console.log(magnitudeTermSummary(magnitudeBlock));
  return { result: membershipRecords(decisions), tycho2Check, magnitudeBlock };
}

function membershipEmission(
  { result, tycho2Check, magnitudeBlock }: RecordedMembership,
): Emission<keyof typeof MEMBERSHIP_OUTPUTS.files> {
  const lineage = countedStageLineage({
    layout: LINEAGE_LAYOUT,
    spec: MEMBERSHIP_LINEAGE,
    inputs: stepInputHashes(),
    diffed: 'membership',
    lines: () => stageLines(MEMBERSHIP_CODES, result.lineage),
    render: (sorted) => ({
      membership: stageLineageText(MEMBERSHIP_CODES, sorted),
      identity: identityText(result.identity),
    }),
    joins: (baselineDir) => [multiplesComponentJoin(
      identityLookup(result.identity, () => readIdentity(stageFile(baselineDir, MEMBERSHIP_LINEAGE.identity!))),
      componentsOfBindingLineage(baselineBindingRows(baselineDir)),
    )],
    budget: MEMBERSHIP_LINEAGE_BUDGET,
    invariants: MEMBERSHIP_INVARIANTS,
    argv: process.argv.slice(2),
  }, MEMBERSHIP_CODES);
  console.log(membershipSummary(lineage.counts, result.derived));
  const sinceRelease = releaseDiff(RELEASE_MANIFEST.read(), result.rows, SAMEAS_OVERRIDES.read());
  console.log(`since the last release's manifest: ${sinceRelease.changes.length} changes, ${sinceRelease.rekeys.length} re-keyed`);
  if (lineage.changes !== null) {
    const tally = lineage.changes;
    console.log(`lineage diff: ${KEY_CHANGE_KINDS.map((k) => `${tally[k]} ${k}`).join(', ')} keys`);
  }

  return {
    outputs: MEMBERSHIP_OUTPUTS,
    files: {
      labelFlips: LABEL_FLIPS.serialize(result.flips),
      manifest: MEMBERSHIP_MANIFEST.serialize(result.rows),
      components: COMPONENT_LEDGER.serialize(result.components),
      bindingReview: BINDING_REVIEW.serialize(result.bindingReview),
      flamsteedRefusals: FLAMSTEED_REFUSAL_LEDGER.serialize(result.flamsteedRefusals),
      releaseChanges: RELEASE_CHANGE_LIST.serialize(sinceRelease.changes),
      releaseRekeys: RELEASE_REKEYS.serialize(sinceRelease.rekeys),
      pairReview: PAIR_REVIEW.serialize(result.pairReview),
      v70aListed: V70A_LISTED.serialize(result.v70aListed),
      ...lineage.files,
    },
    members: lineage.members,
    checks: [...lineage.checks, tycho2Check, countSnapshotCheck(MEMBERSHIP_COUNTS, {
      actual: nestByStage(MEMBERSHIP_COUNT_STAGES, [
        { stage: 'magnitude-term', block: magnitudeBlock },
        { stage: 'membership', block: { kind: 'counted', counts: lineage.counts } },
        { stage: derivedStage('membership'), block: { kind: 'counted', counts: { ...result.derived, ...releaseDiffCounts(sinceRelease) } } },
      ]),
      failureLabel: 'membership-manifest count',
    })],
  };
}

export async function main(): Promise<void> {
  emitArtifacts(await stageChain(loadAndDecide, recordMembership, membershipEmission));
  for (const f of Object.values(MEMBERSHIP_OUTPUTS.files)) console.log(`wrote ${f}`);
}

