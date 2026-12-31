// A verdict's changes to the label cells, applied as per-cell edits: fills, moves, renumberings and departures. See README.md#settling-a-derived-only-cell.

import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import type { SpineRow } from '../../spine/inherited-spine-pure';
import { aliasValues, confirmsLabel, withAliasValues } from '../../classic-ids/label-merge/label-merge-pure';
import type { DerivedOnlyCell, HolderCells, MergeDivergence, ShippedCells, UnlinkedLeaves } from './merge-derivation-pure';

/** One change to one cell of a record. see README.md#settling-a-derived-only-cell */
export interface LabelEdit {
  readonly cell: DerivedOnlyCell;
  readonly change: 'add' | 'remove';
  readonly value: string;
}

type LabelCells = Pick<ShippedCells, 'hip' | 'hd' | 'hdAlt' | 'hr' | 'hrAlt' | 'gl'>;

/** Every value the record answers to in each label cell: display and aliases. */
export function answersTo(shipped: LabelCells): Record<DerivedOnlyCell, readonly string[]> {
  return {
    hip: shipped.hip === null ? [] : [String(shipped.hip)],
    hd: aliasValues(shipped, 'hd').map(String),
    hr: aliasValues(shipped, 'hr').map(String),
    gl: shipped.gl === null ? [] : [shipped.gl],
  };
}

/** The record as it would ship carrying `value` in `cell`. */
export function carrying<R extends LabelCells>(record: R, cell: DerivedOnlyCell, value: string): R {
  return cell === 'gl' ? { ...record, gl: value } : { ...record, [cell]: Number(value) };
}

export const landingEntry = (v: UnlinkedLeaves): string | null => (v.leaves === 'disposed' ? v.onto : null);

function departureOf(d: MergeDivergence): { readonly cell: 'gl'; readonly ships: string; readonly onto: string | null } | null {
  return d.kind === 'unlinked' && d.cell === 'gl' && 'leaves' in d.verdict
    ? { cell: d.cell, ships: d.verdict.ships, onto: landingEntry(d.verdict) } : null;
}

/** see README.md#settling-a-derived-only-cell */
export function derivedLabelEdits(
  verdicts: readonly { readonly key: string; readonly divergence: MergeDivergence }[],
  records: readonly HolderCells[],
): Map<string, LabelEdit[]> {
  const shipped = new Map<string, LabelCells>(records.map((r) => [r.originKey, r]));
  const edits = new Map<string, LabelEdit[]>();
  const edit = (key: string, e: LabelEdit): void => {
    const record = shipped.get(key);
    if (record === undefined) throw new Error(`label edit: no spine record ${key} to edit`);
    shipped.set(key, applyLabelEdits(record, [e], key));
    edits.set(key, [...(edits.get(key) ?? []), e]);
  };
  const landedOn = new Map<string, string>();
  const land = (cell: DerivedOnlyCell, value: string, key: string): void => {
    const landing = `${cell}:${cell === 'gl' ? normaliseGjKey(value) ?? value : value}`;
    const other = landedOn.get(landing);
    if (other !== undefined && other !== key) throw new Error(`label edit: ${cell} ${value} lands on both ${other} and ${key}`);
    landedOn.set(landing, key);
  };
  const leaving = verdicts.flatMap(({ key, divergence }) => {
    const departure = departureOf(divergence);
    return departure === null ? [] : [{ key, ...departure }];
  });
  // Every departure before any landing: two records can exchange their numbers.
  for (const { key, cell, ships } of leaving) edit(key, { cell, change: 'remove', value: ships });
  for (const { key: from, cell, ships, onto } of leaving) {
    if (onto === null) continue;
    const landing = records.filter((r) => r.tyc === onto);
    if (landing.length !== 1) throw new Error(`label edit: ${cell} ${ships} moves onto TYC ${onto}, which ${landing.length} spine records sit on`);
    if (landing[0].originKey === from) throw new Error(`label edit: ${cell} ${ships} moves onto TYC ${onto}, the record it leaves`);
    land(cell, ships, landing[0].originKey);
    edit(landing[0].originKey, { cell, change: 'add', value: ships });
  }
  for (const { key, divergence: d } of verdicts) {
    const moves = d.kind === 'derived-only' && 'from' in d.verdict ? d.verdict.from : null;
    if (d.kind !== 'renumbered' && (d.kind !== 'derived-only' || (moves === null && !('fills' in d.verdict)))) continue;
    const { cell, value } = d;
    land(cell, value, key);
    if (d.kind === 'renumbered') edit(key, { cell, change: 'remove', value: d.ships });
    edit(key, { cell, change: 'add', value });
    if (moves !== null) edit(moves, { cell, change: 'remove', value });
  }
  return edits;
}

/** The record with each edit applied in order; throws on an add into a filled cell or a remove of a value it lacks. */
export function applyLabelEdits<R extends LabelCells>(record: R, edits: readonly LabelEdit[], key: string): R {
  return edits.reduce((r, { cell, change, value }) => {
    if (change === 'remove') return without(r, cell, value);
    if (answersTo(r)[cell].length > 0) throw new Error(`label edit: ${key} takes ${cell} ${value} into a cell it already fills`);
    return carrying(r, cell, value);
  }, record);
}

/** The record with `value` gone from the cell, its first surviving alias promoted into the display cell. */
function without<R extends LabelCells>(record: R, cell: DerivedOnlyCell, value: string): R {
  const kept = answersTo(record)[cell].filter((v) => !confirmsLabel(cell, value, v));
  if (kept.length === answersTo(record)[cell].length) throw new Error(`label edit: moving ${cell} ${value} off a record that does not ship it`);
  if (cell === 'gl' || cell === 'hip') return { ...record, [cell]: null };
  return withAliasValues(record, cell, kept.map(Number));
}

/** The spine rows without the GJs that left their record for a star no spine record is, which the additions may then admit. */
export function withoutDepartedGjs(rows: readonly SpineRow[], divergences: readonly (readonly MergeDivergence[])[]): SpineRow[] {
  return rows.map((row, i) => (
    divergences[i].some((d) => departureOf(d)?.onto === null) ? { ...row, gl: '' } : row));
}
