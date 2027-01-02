// The order catalog.bin records ship in. See ../../../src/catalog-format/record/README.md#record-order.

import { apparentMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import { FLAG_IS_SOL, SOL_RECORD_INDEX, recordHasLight } from '../../../src/catalog-format/record/catalog-pure';
import { enterPhase, type Records, type Sorted } from './record-phase';

export interface ApparentOrderStar {
  x: number;
  y: number;
  z: number;
  absmag: number;
}

/** Observed apparent V from Sol. `absmag` on a built record is intrinsic —
 *  the build already subtracted the Sol→star A_V — so the extinction is
 *  added back here: a reddened star that looks faint must sort as faint.
 *  Sol's own zero distance floors inside `apparentMagnitude` and lands it
 *  first with no special case. */
export function apparentVFromSol(star: ApparentOrderStar, avSolToStar: number): number {
  return apparentMagnitude(star.absmag, Math.hypot(star.x, star.y, star.z)) + avSolToStar;
}

/** A NaN key scrambles the whole sort, so each key is checked finite before
 *  it. A no-light record has no key and follows every lit one, in input
 *  order; `sortedKey` covers the lit prefix alone. */
export function sortByApparentV<S extends ApparentOrderStar & { readonly flags: number }>(
  records: Records<'promoted', S>,
  avSolToStar: (record: S) => number,
  inFigure: (record: S) => boolean,
): { sorted: Sorted<S>; sortedKey: number[] } {
  const key = new Float64Array(records.length);
  const lit: number[] = [];
  const dark: number[] = [];
  records.forEach((record, i) => {
    if (!recordHasLight(record.flags)) {
      dark.push(i);
      return;
    }
    const v = apparentVFromSol(record, avSolToStar(record));
    if (!Number.isFinite(v)) throw new Error(`Record ${i} has a non-finite apparent V sort key: ${v}`);
    key[i] = v;
    lit.push(i);
  });
  const group = Uint8Array.from(records, (r) => ((r.flags & FLAG_IS_SOL) !== 0 ? 0 : inFigure(r) ? 1 : 2));
  lit.sort((a, b) => group[a] - group[b] || key[a] - key[b]);
  const sorted = [...lit, ...dark].map((i) => records[i]);
  assertSolFirst(sorted);
  return { sorted: enterPhase('sorted', sorted), sortedKey: lit.map((i) => key[i]) };
}

/** Throws unless exactly one record is flagged Sol and it sorted to SOL_RECORD_INDEX. */
export function assertSolFirst(records: readonly { readonly flags: number }[]): void {
  const found = records.flatMap((r, i) => ((r.flags & FLAG_IS_SOL) !== 0 ? [i] : []));
  if (found.length !== 1) {
    throw new Error(`Expected exactly one record flagged Sol; found ${found.length} (${found.slice(0, 10).join(', ')})`);
  }
  if (found[0] !== SOL_RECORD_INDEX) {
    throw new Error(`Sol must be record ${SOL_RECORD_INDEX}, the first the record order ships; it sorted to record ${found[0]}`);
  }
}
