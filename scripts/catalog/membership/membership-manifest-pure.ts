// decideMembership wires the membership phases in order — the seeds, their bindings, the spine side, folds, additions, the comparison with the spine, magnitude term — and membershipRecords writes up what they decided. Contract: /docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries.

import type { ClassicIdOverlay } from '../classic-ids/classic-id-overlay-pure';
import type { LabelMergeCounts, LabelOverrides } from '../classic-ids/label-merge/label-merge-pure';
import { prefixed } from '../../util/counts/tally-pure';
import type { IdentityRow } from '../lineage/identity/identity-pure';
import { identityRow } from '../lineage/identity/identity-pure';
import type { LineageRow } from '../lineage/lineage-row-pure';
import type { SpineRow } from '../spine/inherited-spine-pure';
import { indexPrimaries, type PrimaryTables } from '../spine/primaries-audit-pure';
import { admitAdditions } from './additions/admission-pure';
import { heldKeys } from './additions/addition-items-pure';
import type { BindingEvidence } from './binding/binding-gate-pure';
import { ownCandidates, queuedIdentities, rowDeriver } from './binding/binding-outcomes-pure';
import type { PositionEvidence } from './binding/binding-derivation-pure';
import { settleSpineBindings } from './binding/spine-settle-pure';
import type { BindingDispositionRow } from './binding/binding-review-dispositions-pure';
import { magnitudeTermRows } from './magnitude-term/magnitude-rows-pure';
import { labelLinksFrom } from './seeding/label-links-pure';
import { pairLinksFrom } from './merge-derivation/pair-rule/pair-rule-pure';
import { seedOutcomes, seedRows } from './seeding/seed-rows-pure';
import { seedOrigins } from './seeding/seed-origin-pure';
import { spineRoster } from './seeding/spine-roster-pure';
import { spineDiffs } from './spine-comparison/spine-comparison-pure';
import { foldOutcomes } from './spine-comparison/fold-check-pure';
import type { SimbadTycHdRow } from '../simbad/simbad-tyc-hd-parse';
import { refusalRows, type CatalogueKeys, type FlamsteedRefusalRow } from '../flamsteed/flamsteed-refusals-pure';
import type { CellDisposition } from './merge-derivation/cell-dispositions-pure';
import { requireWitnessedKeeps, type PairDisposition } from './pair-review-dispositions-pure';
import type { MagnitudeTermSelection } from './magnitude-term/magnitude-term-pure';
import {
  membershipLedgers,
  membershipLineageRow,
  type KeyedOutcome,
  type MembershipDerivedCounts,
  type MembershipLedgers,
  type OriginKeys,
} from './membership-lineage-pure';
import {
  MEMBERSHIP_MANIFEST,
  manifestDesignations,
  sortManifestRecords,
  type ManifestRecord,
} from './membership-manifest-tsv';
import { spineSide } from './spine-side-pure';

/** The snapshot's stages in pipeline order; each has a `-derived` slot beside it. */
export const MEMBERSHIP_COUNT_STAGES = ['magnitude-term', 'membership'] as const;

export interface MembershipInput {
  spine: readonly SpineRow[];
  tables: PrimaryTables;
  /** The committed post-gate overlay the spine side's label merge reads:
   *  `has(source)` is the HD-route gate's verdict (/docs/catalog-driver.md#4-how-hd-reaches-gaia). */
  overlay: ClassicIdOverlay;
  overrides: LabelOverrides;
  siblingRenderedSourceIds: ReadonlySet<string>;
  /** The binding gates' evidence — G per source, printed V per HIP, WDS
   *  component cross-IDs — for the derivation's candidates. */
  evidence: BindingEvidence;
  /** HIP2's positions and Gaia's, which the identity witness holds against each other. */
  positions: PositionEvidence;
  /** The committed dispositions of the binding review queue, by
   *  `bindingReviewKey`. */
  dispositions: ReadonlyMap<string, BindingDispositionRow>;
  /** SIMBAD's TYC→HD pull, one of the close-pair rule's witnesses. */
  simbadTycHd: ReadonlyMap<string, SimbadTycHdRow>;
  /** The committed dispositions of the pair-review queue, by HIP (merge-derivation/pair-rule/README.md#disposing-a-queued-pair). */
  pairDispositions: ReadonlyMap<number, PairDisposition>;
  /** The committed dispositions of the queued cells (merge-derivation/README.md#disposing-a-queued-cell). */
  cellDispositions: readonly CellDisposition[];
  /** `magnitude-term/README.md#the-union-dedupes-on-the-derived-binding`. */
  magnitudeTerm: MagnitudeTermSelection | null;
  /** Whether the pulled astrometry gives this source a parallax — what decides
   *  which of two groups contesting a designation ships (additions/README.md). */
  publishesGaiaParallax: (sourceId: string) => boolean;
  keys: OriginKeys;
}

/** What the phases decided, holding none of the tables they read: README.md#heap. */
export interface MembershipDecisions {
  rows: ManifestRecord[];
  outcomes: KeyedOutcome[];
  /** The records the phases ship no manifest row for: folds and component groups. */
  unshippedIdentity: IdentityRow[];
  flamsteedRefusals: FlamsteedRefusalRow[];
  labelMerge: LabelMergeCounts;
}

export interface MembershipResult extends MembershipLedgers {
  rows: ManifestRecord[];
  lineage: LineageRow[];
  identity: IdentityRow[];
  flamsteedRefusals: FlamsteedRefusalRow[];
  derived: MembershipDerivedCounts;
}

/** One primary row founds one line: two on it would file two records' lineage under one key. */
function lineKeys(keyed: readonly (readonly [number, string])[]): ReadonlyMap<number, string> {
  const lineOf = new Map<string, number>();
  for (const [line, key] of keyed) {
    const other = lineOf.get(key);
    if (other !== undefined) throw new Error(`seeding: ${key} founds two spine lines, ${other} and ${line}`);
    lineOf.set(key, line);
  }
  return new Map(keyed);
}

export function decideMembership(input: MembershipInput): MembershipDecisions {
  const { tables, evidence, keys } = input;
  const idx = indexPrimaries(tables);
  const pairLinks = pairLinksFrom(tables);
  const labelLinks = labelLinksFrom(tables, pairLinks.links);
  requireWitnessedKeeps(input.pairDispositions, {
    printedHipV: evidence.printedV.printed_hip,
    vtOf: (tyc) => tables.tycho2.get(tyc)?.vtMag ?? null,
    positionWitness: pairLinks.positionWitness,
  });
  const derive = rowDeriver(tables, idx, evidence, input.positions);
  const { rows: seeded, folds, hipsElsewhere } = seedRows({
    tables, idx, links: { ...pairLinks, ...labelLinks }, roster: spineRoster(input.spine),
    pairDispositions: input.pairDispositions, cellDispositions: input.cellDispositions, simbadTycHd: input.simbadTycHd,
    binds: (tyc, hip, sourceId) => derive({ tyc, hip: String(hip), gl: '' }).derived.sourceId === sourceId,
  });
  const kept = seeded.map(({ row }) => row);
  const originOf = seedOrigins(tables, idx, keys);
  const keyOfLine = lineKeys([
    ...seeded.map(({ line, row }) => [line, originOf(row)] as const),
    ...[...folds.keys()].map((line) => [line, originOf({ tyc: '', hip: '', gl: input.spine[line].gl, sun: false })] as const),
  ]);
  const keyOf = (i: number): string => keyOfLine.get(seeded[i].line)!;
  const settlement = settleSpineBindings({ kept, keyOf, derive, dispositions: input.dispositions, evidence, tables });
  const spine = spineSide({
    kept, keyOf, settled: settlement.rows, overlay: input.overlay, overrides: input.overrides,
    closePair: {
      witnesses: {
        iv25Hds: (tyc) => pairLinks.links.tycHd.get(tyc),
        simbadTycHd: input.simbadTycHd,
        simbadObjectOf: (sourceId) => tables.simbadBySourceId.get(sourceId)?.oid,
      },
      hdHr: labelLinks.hdHr,
    },
    siblingRenderedSourceIds: input.siblingRenderedSourceIds, tables, idx, hipsElsewhere,
  });
  const recordOfLine = new Map(seeded.map(({ line }, i) => [line, spine.rows[i]]));
  const folded = foldOutcomes(folds, input.spine, recordOfLine, (line) => keyOfLine.get(line)!);
  const additions = admitAdditions({
    tables, idx, spineKeys: heldKeys(kept, tables.gliese), spineRecords: spine.records, derive, keys,
    publishesGaiaParallax: input.publishesGaiaParallax,
  });
  const compared = [...recordOfLine].flatMap(([line, record]) => spineDiffs(input.spine[line], record)
    .map((diff): KeyedOutcome => ({ key: keyOfLine.get(line)!, outcome: { kind: 'spine-diff', diff } })));
  const primariesRows = [...spine.rows, ...additions.rows];
  const magnitude = magnitudeTermRows(
    input.magnitudeTerm, primariesRows,
    ownCandidates([...settlement.unshipped, ...additions.unshipped]), keys.gaia,
  );

  const identityQueue = queuedIdentities(
    [...settlement.identityQueue, ...additions.identityQueue],
    new Set(magnitude.rows.flatMap((r) => (r.gaiaSourceId === null ? [] : [r.gaiaSourceId]))),
  );
  const rows = [...primariesRows, ...magnitude.rows];
  return {
    rows,
    outcomes: [
      ...settlement.outcomes, ...spine.outcomes, ...seeded.flatMap((r, i) => seedOutcomes(r, keyOf(i))), ...compared, ...folded.outcomes, ...additions.outcomes, ...magnitude.outcomes, ...identityQueue,
    ],
    unshippedIdentity: [...folded.identity, ...additions.identity],
    flamsteedRefusals: refusalRows(tables.flamsteed, catalogueKeys(rows)),
    labelMerge: spine.mergeCounts,
  };
}

export function membershipRecords(decisions: MembershipDecisions): MembershipResult {
  const { rows, flamsteedRefusals } = decisions;
  const identity = [
    ...decisions.unshippedIdentity,
    ...rows.map((r) => identityRow(r.originKey, MEMBERSHIP_MANIFEST.encode(r), manifestDesignations(r))),
  ];
  const lineage = decisions.outcomes.map(membershipLineageRow);
  const ledgers = membershipLedgers(lineage, new Map(identity.map((r) => [r.key, r])));
  const sorted = sortManifestRecords(rows);
  return {
    rows: sorted, ...ledgers, lineage, identity, flamsteedRefusals,
    derived: derivedCounts(sorted, decisions.labelMerge, flamsteedRefusals),
  };
}

function catalogueKeys(rows: readonly ManifestRecord[]): CatalogueKeys {
  const hips = new Set<number>();
  const hds = new Set<number>();
  for (const row of rows) {
    if (row.hip !== null) hips.add(row.hip);
    for (const hd of row.hd === null ? row.hdAlt : [row.hd, ...row.hdAlt]) hds.add(hd);
  }
  return { hips, hds };
}

function derivedCounts(
  sorted: readonly ManifestRecord[], merge: LabelMergeCounts, flamsteedRefusals: readonly FlamsteedRefusalRow[],
): MembershipDerivedCounts {
  const owners = new Map<string, number>();
  for (const row of sorted) {
    for (const d of new Set(manifestDesignations(row))) owners.set(d, (owners.get(d) ?? 0) + 1);
  }
  return {
    labelNoOverlayEntry: merge.labelNoOverlayEntry,
    ...prefixed('labelAgree.', merge.labelAgree),
    ...prefixed('labelOverlaySilent.', merge.labelOverlaySilent),
    sharedDesignations: [...owners.values()].filter((n) => n > 1).length,
    rowsWithHdAlt: sorted.filter((r) => r.hdAlt.length > 0).length,
    rowsWithHrAlt: sorted.filter((r) => r.hrAlt.length > 0).length,
    flamsteedRefusals: flamsteedRefusals.length,
  };
}
