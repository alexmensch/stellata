// The spine side: each kept spine row's labels merged on its settled binding, its unattested labels dropped, one manifest row each. See README.md#the-spine-side.

import { SOL_APPARENT_V_MAGNITUDE } from '../../../src/catalog-format/record/catalog-pure';
import {
  BRIGHT_TIER_MAG_CEILING,
  type ClassicIdOverlay,
} from '../classic-ids/classic-id-overlay-pure';
import {
  mergeClassicIdLabels,
  spineLabelMergeRecord,
  type LabelMergeCounts,
  type LabelMergeRecord,
  type LabelOverrides,
} from '../classic-ids/label-merge/label-merge-pure';
import type { SpineRow } from '../spine/inherited-spine-pure';
import { textCell } from '../../util/tsv/table-pure';
import { addKeyed, type PrimaryIndex, type PrimaryTables } from '../spine/primaries-audit-pure';
import type { SpineSettlement } from './binding/spine-settle-pure';
import { attestedLabels, routedRow } from './label-attestation/label-attestation-pure';
import type { KeyedOutcome } from './membership-lineage-pure';
import { primariesManifestRecord, type ManifestRecord } from './membership-manifest-tsv';

export type LabelEdit = Pick<LabelMergeRecord, 'hip' | 'hd' | 'hr' | 'gl'> & {
  readonly hdAlt: readonly number[];
  readonly hrAlt: readonly number[];
};

export interface SpineSide {
  /** Per kept spine row, in order. */
  rows: ManifestRecord[];
  /** The label merge's records with the derived-only edits, before the unattested labels leave. */
  records: LabelMergeRecord[];
  mergeCounts: LabelMergeCounts;
  outcomes: KeyedOutcome[];
}

export function spineSide(input: {
  kept: readonly SpineRow[];
  keyOf: (keptRow: number) => string;
  settled: SpineSettlement['rows'];
  overlay: ClassicIdOverlay;
  overrides: LabelOverrides;
  siblingRenderedSourceIds: ReadonlySet<string>;
  tables: PrimaryTables;
  idx: PrimaryIndex;
  /** The identifier cells a derived-only verdict sets, by origin key, over the merge's
   *  (merge-derivation/README.md#settling-a-derived-only-cell). */
  labelEdits: ReadonlyMap<string, LabelEdit>;
}): SpineSide {
  const { kept, keyOf, settled, overlay, tables, idx } = input;
  // The merge keys on the DERIVED binding, so the labels a record takes are the
  // ones the overlay hangs on the source it is actually bound to.
  const spineSides = kept.map((row, i) => spineLabelMergeRecord(row, settled[i].ships.value));
  const merged = spineSides.map((s) => s.record);
  const merge = mergeClassicIdLabels({
    records: merged,
    labels: spineSides.map((s) => s.label),
    overlay,
    overrides: input.overrides,
    siblingRenderedSourceIds: input.siblingRenderedSourceIds,
  });
  const records = merged.map((r, i) => {
    const e = input.labelEdits.get(keyOf(i));
    return e === undefined ? r : { ...r, hip: e.hip, hd: e.hd, hdAlt: [...e.hdAlt], hr: e.hr, hrAlt: [...e.hrAlt], gl: e.gl };
  });
  const outcomes: KeyedOutcome[] = [];
  const shippedHdsByHip = new Map<number, Set<number>>();
  for (const r of records) {
    if (r.hip === null) continue;
    for (const hd of r.hd === null ? r.hdAlt : [r.hd, ...r.hdAlt]) addKeyed(shippedHdsByHip, r.hip, hd);
  }
  const rows = records.map((record, i) => {
    const key = keyOf(i);
    if (record.gaiaSourceId === null) outcomes.push({ key, outcome: { kind: 'ships-none' } });
    const b = settled[i].binding;
    const mag = b.outcome === 'sol' ? SOL_APPARENT_V_MAGNITUDE : b.gate.printedV?.vMag ?? null;
    if (mag !== null && mag <= BRIGHT_TIER_MAG_CEILING) {
      const overlayEntry = record.gaiaSourceId !== null && overlay.has(record.gaiaSourceId);
      outcomes.push({ key, outcome: { kind: 'bright', overlayEntry } });
    }
    const printed = { tyc: textCell(kept[i].tyc), proper: textCell(kept[i].proper) };
    const merged = primariesManifestRecord(printed, record, settled[i].ships.binding, key);
    const labels = attestedLabels(merged, tables, idx, shippedHdsByHip);
    for (const d of labels.drops) outcomes.push({ key, outcome: { kind: 'label-drop', ...d } });
    for (const value of labels.simbadSilentHds) outcomes.push({ key, outcome: { kind: 'hd-other-hip-simbad-silent', value } });
    const attested = routedRow(labels);
    outcomes.push(...attested.outcomes);
    return attested.row;
  });
  const keyBySource = new Map<string, string>();
  records.forEach((r, i) => {
    if (r.gaiaSourceId !== null) keyBySource.set(r.gaiaSourceId, keyOf(i));
  });
  for (const { sourceId, ...flip } of merge.flips) {
    const key = keyBySource.get(sourceId);
    if (key === undefined) throw new Error(`label merge flipped ${flip.field} on ${sourceId}, which no spine record binds`);
    outcomes.push({ key, outcome: { kind: 'label-flip', flip } });
  }
  return { rows, records, mergeCounts: merge.counts, outcomes };
}
