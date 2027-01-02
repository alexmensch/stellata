// The primaries' manifest rows: each record's labels merged on its settled binding and its Flamsteed number taken. See README.md#the-primaries-rows.

import { SOL_APPARENT_V_MAGNITUDE } from '../../../src/catalog-format/record/catalog-pure';
import {
  BRIGHT_TIER_MAG_CEILING,
  type ClassicIdOverlay,
} from '../classic-ids/classic-id-overlay-pure';
import {
  mergeClassicIdLabels,
  seedLabelMergeRecord,
  type ClosePairRule,
  type LabelMergeCounts,
  type LabelOverrides,
} from '../classic-ids/label-merge/label-merge-pure';
import type { SeedRow } from './seeding/seed-rows-pure';
import type { PrimaryIndex, PrimaryTables } from '../primaries/primaries-index-pure';
import type { Settlement } from './binding/settle-pure';
import { labelledRow } from './label-attestation/label-attestation-pure';
import type { KeyedOutcome } from './membership-lineage-pure';
import { labelledManifestRecord, manifestDesignations, type ManifestRecord } from './membership-manifest-tsv';

export interface PrimariesRows {
  /** Per record, in order. */
  rows: ManifestRecord[];
  mergeCounts: LabelMergeCounts;
  outcomes: KeyedOutcome[];
}

export function primariesRows(input: {
  seeds: readonly SeedRow[];
  keyOf: (record: number) => string;
  settled: Settlement['rows'];
  overlay: ClassicIdOverlay;
  overrides: LabelOverrides;
  closePair: ClosePairRule;
  siblingRenderedSourceIds: ReadonlySet<string>;
  tables: PrimaryTables;
  idx: PrimaryIndex;
}): PrimariesRows {
  const { seeds, keyOf, settled, overlay, tables, idx } = input;
  // The merge keys on the DERIVED binding, so the labels a record takes are the
  // ones the overlay hangs on the source it is actually bound to.
  const unmerged = seeds.map((row, i) => seedLabelMergeRecord(row, settled[i].ships.value));
  const records = unmerged.map((s) => s.record);
  const merge = mergeClassicIdLabels({
    records,
    labels: unmerged.map((s) => s.label),
    overlay,
    overrides: input.overrides,
    closePair: input.closePair,
    siblingRenderedSourceIds: input.siblingRenderedSourceIds,
  });
  const outcomes: KeyedOutcome[] = [];
  const rows = records.map((record, i) => {
    const key = keyOf(i);
    if (record.gaiaSourceId === null) outcomes.push({ key, outcome: { kind: 'ships-none' } });
    const b = settled[i].binding;
    const mag = b.outcome === 'sol' ? SOL_APPARENT_V_MAGNITUDE : b.gate.printedV?.vMag ?? null;
    if (mag !== null && mag <= BRIGHT_TIER_MAG_CEILING) {
      const overlayEntry = record.gaiaSourceId !== null && overlay.has(record.gaiaSourceId);
      outcomes.push({ key, outcome: { kind: 'bright', overlayEntry } });
    }
    const merged = labelledManifestRecord(b.outcome === 'sol' ? 'sol' : 'primaries', record, settled[i].ships.binding, key);
    const attested = labelledRow(merged, tables, idx);
    outcomes.push(...attested.outcomes);
    if (b.outcome !== 'sol' && manifestDesignations(attested.row).every((d) => d.startsWith('gaia_dr3:'))) {
      throw new Error(`${key} carries no classical designation, and a primaries record ships at least one`);
    }
    return attested.row;
  });
  const keyBySource = new Map<string, string>();
  records.forEach((r, i) => {
    if (r.gaiaSourceId !== null) keyBySource.set(r.gaiaSourceId, keyOf(i));
  });
  for (const { sourceId, ...flip } of merge.flips) {
    const key = keyBySource.get(sourceId);
    if (key === undefined) throw new Error(`label merge flipped ${flip.field} on ${sourceId}, which no record binds`);
    outcomes.push({ key, outcome: { kind: 'label-flip', flip } });
  }
  return { rows, mergeCounts: merge.counts, outcomes };
}
