// A manifest row's Flamsteed number, and the routes column naming the primary that attests each classical label. See README.md.

import {
  IDENTIFIER_CELLS,
  attestIdentifiers,
  type PrimaryIndex,
  type PrimaryTables,
} from '../../spine/primaries-audit-pure';
import type { KeyedOutcome } from '../membership-lineage-pure';
import { MEMBERSHIP_MANIFEST, joinManifestValues, type ManifestRecord } from '../membership-manifest-tsv';

export function labelledRow(merged: ManifestRecord, tables: PrimaryTables, idx: PrimaryIndex): { row: ManifestRecord; outcomes: KeyedOutcome[] } {
  const sourced = tables.flamsteed.of({ hds: merged.hd === null ? [] : [merged.hd, ...merged.hdAlt], hip: merged.hip });
  const row: ManifestRecord = { ...merged, flam: sourced?.flamsteed ?? null };
  const key = row.originKey;
  const outcomes: KeyedOutcome[] = sourced === null ? [] : [{ key, outcome: { kind: 'flamsteed', ...sourced } }];
  const { attestation, unattested } = attestIdentifiers(row, tables, idx);
  const routes: string[] = [];
  for (const cell of IDENTIFIER_CELLS) {
    const by = attestation[cell];
    if (by !== null) routes.push(`${cell}:${by}`);
  }
  if (sourced !== null) routes.push(`flam:${sourced.by}`);
  if (attestation.tyc !== null) routes.push('tyc:tycho2');
  const routed = { ...row, routes: joinManifestValues(routes) };
  const cells = MEMBERSHIP_MANIFEST.encode(routed);
  for (const cell of unattested) {
    if (cell === 'hd') throw new Error(`manifest row ${key} ships an unattested hd cell (${cells.hd}), which only a primary supplies`);
    outcomes.push({ key, outcome: { kind: 'unattested', cell, value: cells[cell] } });
  }
  return { row: routed, outcomes };
}
