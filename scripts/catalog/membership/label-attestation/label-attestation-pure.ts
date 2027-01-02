// A manifest row's Flamsteed number, and the routes column naming the primary that attests each classical label. See README.md.

import type { Tyc2HdRow } from '../../classic-ids/classic-ids-parse';
import { lookupGliese, type GlieseIndex } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import { bareGjKey, type PrimaryIndex, type PrimaryTables } from '../../primaries/primaries-index-pure';
import type { KeyedOutcome } from '../membership-lineage-pure';
import { MEMBERSHIP_MANIFEST, joinManifestValues, type ManifestRecord } from '../membership-manifest-tsv';

/** Which frozen primary publishes each classical designation the row carries; null on a carried cell is one none does. */
export interface Attestation {
  hd: Tyc2HdRow['statedBy'] | 'v50' | 'i239' | null;
  hr: 'v50' | null;
  hip: 'i239' | null;
  gl: 'cns5' | 'v70a' | null;
  tyc: 'tycho2' | null;
}

const IDENTIFIER_CELLS = ['hd', 'hr', 'hip', 'gl'] as const;
export type IdentifierCell = (typeof IDENTIFIER_CELLS)[number];

/** A row's identifiers typed — a membership manifest record satisfies it. */
export interface Identifiers {
  tyc: string | null;
  hip: number | null;
  hd: number | null;
  hr: number | null;
  gl: string | null;
}

function attestHd(hd: number, idx: PrimaryIndex, tables: PrimaryTables): Attestation['hd'] {
  if (idx.hdToTycs.has(hd)) return idx.correctedHds.get(hd) ?? 'iv25';
  if (idx.v50Hd.has(hd)) return 'v50';
  return tables.hdI239.has(hd) ? 'i239' : null;
}

function attestGl(gl: string, idx: PrimaryIndex, gliese: GlieseIndex): Attestation['gl'] {
  const key = normaliseGjKey(gl);
  if (key === null) return null;
  if (idx.cns5Keys.has(key) || idx.cns5Keys.has(bareGjKey(key))) return 'cns5';
  return lookupGliese(gliese, gl) !== null ? 'v70a' : null;
}

export function attestIdentifiers(
  ids: Identifiers, tables: PrimaryTables, idx: PrimaryIndex,
): { attestation: Attestation; unattested: IdentifierCell[] } {
  const { hd, hr, hip, gl, tyc } = ids;
  const attestation: Attestation = {
    hd: hd === null ? null : attestHd(hd, idx, tables),
    hr: hr === null ? null : idx.hrSet.has(hr) ? 'v50' : null,
    hip: hip === null ? null : tables.hipI239.has(hip) ? 'i239' : null,
    gl: gl === null ? null : attestGl(gl, idx, tables.gliese),
    tyc: tyc !== null && tables.tycho2.has(tyc) ? 'tycho2' : null,
  };
  return { attestation, unattested: IDENTIFIER_CELLS.filter((c) => ids[c] !== null && attestation[c] === null) };
}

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
