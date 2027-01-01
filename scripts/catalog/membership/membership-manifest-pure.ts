// decideMembership wires the membership phases in order — the seeds, their bindings, their rows, the magnitude term — and membershipRecords writes up what they decided. Contract: /docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries.

import type { ClassicIdOverlay } from '../classic-ids/classic-id-overlay-pure';
import type { LabelMergeCounts, LabelOverrides } from '../classic-ids/label-merge/label-merge-pure';
import { glDesignation } from '../../sid/sid-pure';
import { prefixed } from '../../util/counts/tally-pure';
import type { IdentityRow } from '../lineage/identity/identity-pure';
import { identityRow } from '../lineage/identity/identity-pure';
import type { LineageRow } from '../lineage/lineage-row-pure';
import { indexPrimaries, type PrimaryTables } from '../spine/primaries-audit-pure';
import type { BindingEvidence } from './binding/binding-gate-pure';
import { heldMoreThanOnce, ownCandidates, queuedIdentities, rowDeriver } from './binding/binding-outcomes-pure';
import type { PositionEvidence } from './binding/binding-derivation-pure';
import { settleBindings } from './binding/settle-pure';
import type { BindingDispositionRow } from './binding/binding-review-dispositions-pure';
import { magnitudeTermRows } from './magnitude-term/magnitude-rows-pure';
import { labelLinksFrom } from './seeding/label-links-pure';
import { pairLinksFrom } from './merge-derivation/pair-rule/pair-rule-pure';
import { componentRows } from './seeding/component-rows-pure';
import { seedOutcomes, seedRows } from './seeding/seed-rows-pure';
import { seedOrigins } from './seeding/seed-origin-pure';
import { coveredRows, listedRows } from './seeding/v70a-listing-pure';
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
import { primariesRows } from './primaries-rows-pure';

/** The snapshot's stages in pipeline order; each has a `-derived` slot beside it. */
export const MEMBERSHIP_COUNT_STAGES = ['magnitude-term', 'membership'] as const;

export interface MembershipInput {
  tables: PrimaryTables;
  /** The committed post-gate overlay the label merge reads:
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
   *  which of two entries contesting an HD ships (seeding/README.md#an-entry-that-is-a-component). */
  publishesGaiaParallax: (sourceId: string) => boolean;
  keys: OriginKeys;
}

/** What the phases decided, holding none of the tables they read: README.md#heap. */
export interface MembershipDecisions {
  rows: ManifestRecord[];
  outcomes: KeyedOutcome[];
  /** The primaries' rows that found no record: those the V/70A cohort lists, and the components. */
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

/** One primary row founds one record: two on it would file two records' lineage under one key. */
function requireDistinct(keys: readonly string[]): readonly string[] {
  const twice = heldMoreThanOnce(keys);
  if (twice.size > 0) throw new Error(`seeding: one primary row founds two records: ${[...twice].join(', ')}`);
  return keys;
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
  const { rows: seeded, cohort, components } = seedRows({
    tables, idx, links: { ...pairLinks, ...labelLinks }, pairDispositions: input.pairDispositions,
    cellDispositions: input.cellDispositions, simbadTycHd: input.simbadTycHd, derive, dispositions: input.dispositions,
    publishesGaiaParallax: input.publishesGaiaParallax,
  });
  const seeds = seeded.map(({ row }) => row);
  const originKeys = requireDistinct(seeds.map(seedOrigins(tables, idx, keys)));
  const keyOf = (i: number): string => originKeys[i];
  const settlement = settleBindings({ records: seeds, keyOf, derive, dispositions: input.dispositions, evidence, tables });
  const primaries = primariesRows({
    seeds, keyOf, settled: settlement.rows, overlay: input.overlay, overrides: input.overrides,
    closePair: {
      witnesses: {
        iv25Hds: (tyc) => pairLinks.links.tycHd.get(tyc),
        simbadTycHd: input.simbadTycHd,
        simbadObjectOf: (sourceId) => tables.simbadBySourceId.get(sourceId)?.oid,
      },
      hdHr: labelLinks.hdHr,
    },
    siblingRenderedSourceIds: input.siblingRenderedSourceIds, tables, idx,
  });
  const shippedGl = new Map(seeds.flatMap(({ gl }, i) => {
    const shipped = primaries.rows[i].gl;
    return gl === '' || shipped === null ? [] : [[glDesignation(gl), glDesignation(shipped)] as const];
  }));
  const onRecord = componentRows(components, derive, keys, shippedGl);
  const magnitude = magnitudeTermRows(
    input.magnitudeTerm, primaries.rows, ownCandidates([...settlement.unshipped, ...onRecord.unshipped]), keys.gaia,
  );

  const identityQueue = queuedIdentities(
    settlement.identityQueue,
    new Set(magnitude.rows.flatMap((r) => (r.gaiaSourceId === null ? [] : [r.gaiaSourceId]))),
  );
  const rows = [...primaries.rows, ...magnitude.rows];
  const listed = listedRows(cohort.listed, primaries.rows, tables.gliese, keys);
  const covered = coveredRows(cohort.covered, keys);
  return {
    rows,
    outcomes: [
      ...settlement.outcomes, ...primaries.outcomes, ...seeded.flatMap((r, i) => seedOutcomes(r, keyOf(i))), ...listed.outcomes, ...covered.outcomes, ...onRecord.outcomes, ...magnitude.outcomes, ...identityQueue,
    ],
    unshippedIdentity: [...listed.identity, ...covered.identity, ...onRecord.identity],
    flamsteedRefusals: refusalRows(tables.flamsteed, catalogueKeys(rows)),
    labelMerge: primaries.mergeCounts,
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
