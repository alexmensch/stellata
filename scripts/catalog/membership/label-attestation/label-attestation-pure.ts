// Which classical labels a manifest row keeps, and the routes column naming the primary that attests each. See README.md#the-unattested-labels-leave-the-row.

import {
  IDENTIFIER_CELLS,
  attestIdentifiers,
  type PrimaryIndex,
  type IdentifierCell,
  type PrimaryTables,
  type RowAttestation,
} from '../../spine/primaries-audit-pure';
import type { LabelDropCell, LabelDropReason } from '../ledger-rows-pure';
import type { KeyedOutcome } from '../membership-lineage-pure';
import { MEMBERSHIP_MANIFEST, joinManifestValues, type ManifestRecord } from '../membership-manifest-tsv';

export interface LabelDrop {
  cell: LabelDropCell;
  value: string;
  reason: LabelDropReason;
}

/** A row and the attestation taken of that row. */
export interface AttestedRow {
  row: ManifestRecord;
  attestation: RowAttestation<IdentifierCell>;
}

export function attestRow(row: ManifestRecord, tables: PrimaryTables, idx: PrimaryIndex): AttestedRow {
  return { row, attestation: attestIdentifiers(row, tables, idx) };
}

/** The row less a Flamsteed number no primary attests, its drop a label-parity ledger row (/docs/catalog-driver.md#62-label-parity). */
export function attestedLabels(row: ManifestRecord, tables: PrimaryTables, idx: PrimaryIndex): AttestedRow & { drops: LabelDrop[] } {
  const attested = attestRow(row, tables, idx);
  if (row.flam === null || attested.attestation.attestation.flam !== null) return { ...attested, drops: [] };
  return {
    ...attestRow({ ...row, flam: null }, tables, idx),
    drops: [{ cell: 'flam', value: String(row.flam), reason: 'flamsteed_unattested' }],
  };
}

/** The row with its routes column, and an `unattested` outcome per cell no
 *  primary attests. Throws on an unattested `hd` or `flam` cell: run
 *  `attestedLabels` first. */
export function routedRow({ row, attestation: a }: AttestedRow): { row: ManifestRecord; outcomes: KeyedOutcome[] } {
  const routes: string[] = [];
  for (const cell of IDENTIFIER_CELLS) {
    const by = a.attestation[cell];
    if (by !== null) routes.push(`${cell}:${by}`);
  }
  if (a.attestation.tyc !== null) routes.push('tyc:tycho2');
  const routed = { ...row, routes: joinManifestValues(routes) };
  if (a.unattested.length === 0) return { row: routed, outcomes: [] };
  const cells = MEMBERSHIP_MANIFEST.encode(routed);
  const key = routed.originKey;
  const outcomes = a.unattested.map((cell): KeyedOutcome => {
    if (cell === 'hd' || cell === 'flam') {
      throw new Error(`manifest row ${key} ships an unattested ${cell} cell (${cells[cell]}); attestedLabels drops a Flamsteed number, and every HD comes off a primary`);
    }
    return { key, outcome: { kind: 'unattested', cell, value: cells[cell] } };
  });
  return { row: routed, outcomes };
}
