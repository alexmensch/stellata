// Which classical labels a manifest row keeps, and the routes column naming the primary that attests each. See README.md#the-unattested-labels-leave-the-row.

import {
  IDENTIFIER_CELLS,
  attestHd,
  attestIdentifiers,
  type PrimaryIndex,
  type IdentifierCell,
  type PrimaryTables,
  type RowAttestation,
} from '../../spine/primaries-audit-pure';
import { aliasValues, withAliasValues } from '../../classic-ids/label-merge/label-merge-pure';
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

/** `simbad-silent`: every condition holds but SIMBAD's identifier pull has no object for the other HIP. README.md#the-unattested-labels-leave-the-row */
type OtherHipVerdict = 'drop' | 'simbad-silent' | 'keep';

function hdOfAnotherHip(
  hd: number, hip: number | null, tables: PrimaryTables, idx: PrimaryIndex,
  shippedHdsByHip: ReadonlyMap<number, ReadonlySet<number>>,
): OtherHipVerdict {
  if (hip === null || tables.i239HipHd.has(hip)) return 'keep';
  const holders = [...idx.i239HipsByHd.get(hd) ?? []]
    .filter((other) => other !== hip && shippedHdsByHip.get(other)?.has(hd) === true);
  if (holders.some((other) => tables.simbadHdsByHip.get(other)?.has(hd) === true)) return 'drop';
  return holders.some((other) => !tables.simbadHdsByHip.has(other)) ? 'simbad-silent' : 'keep';
}

/** The spine-label cells a row keeps once those no primary attests leave it —
 *  the Flamsteed number, and the HD number with its aliases — each drop a
 *  label-parity ledger row (/docs/catalog-driver.md#62-label-parity). The HD
 *  drop runs first because IV/27A can publish a Flamsteed number against an
 *  HD no HD primary attests. `shippedHdsByHip`: the HDs each spine record ships after the label merge, by its HIP. */
export function attestedLabels(
  row: ManifestRecord, tables: PrimaryTables, idx: PrimaryIndex, shippedHdsByHip: ReadonlyMap<number, ReadonlySet<number>>,
): AttestedRow & { drops: LabelDrop[]; simbadSilentHds: string[] } {
  const drops: LabelDrop[] = [];
  const simbadSilentHds: string[] = [];
  const attestedHds = aliasValues(row, 'hd').filter((hd) => {
    if (attestHd(hd, idx, tables) === null) {
      drops.push({ cell: 'hd', value: String(hd), reason: 'hd_unattested' });
      return false;
    }
    const otherHip = hdOfAnotherHip(hd, row.hip, tables, idx, shippedHdsByHip);
    if (otherHip === 'simbad-silent') simbadSilentHds.push(String(hd));
    if (otherHip !== 'drop') return true;
    drops.push({ cell: 'hd', value: String(hd), reason: 'hd_other_hip' });
    return false;
  });
  const hdKept = attestRow(withAliasValues(row, 'hd', attestedHds), tables, idx);
  if (row.flam === null || hdKept.attestation.attestation.flam !== null) return { ...hdKept, drops, simbadSilentHds };
  drops.push({ cell: 'flam', value: String(row.flam), reason: 'flamsteed_unattested' });
  return { ...attestRow({ ...hdKept.row, flam: null }, tables, idx), drops, simbadSilentHds };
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
      throw new Error(`manifest row ${key} ships an unattested ${cell} cell (${cells[cell]}); attestedLabels drops it on spine rows and additions take it from the primaries`);
    }
    return { key, outcome: { kind: 'unattested', cell, value: cells[cell] } };
  });
  return { row: routed, outcomes };
}
