// The largest consistent set of one group's measurements, and their inverse-variance mean. See README.md#one-distance.

import { ascending } from '../../../src/astro-core/order-pure';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';

export interface Reading<T> {
  readonly value: T;
  /** Null where the source states none: such a reading can start a set, and never joins one. */
  readonly errorMas: number | null;
  /** Off a Gaia fit the catalogue's distrust gate flags. */
  readonly disturbed: boolean;
  readonly ref: AnySourceRowRef;
}

/** Undisturbed first, then the smallest error. */
export function compareReadings(a: Reading<unknown>, b: Reading<unknown>): number {
  return ascending(Number(a.disturbed), Number(b.disturbed)) || ascending(a.errorMas ?? Infinity, b.errorMas ?? Infinity);
}

/** `taken`, and each other reading, best first, that agrees with every one taken before it. */
export function agreeingSet<R extends Reading<unknown>>(taken: readonly [R, ...R[]], others: readonly R[], agree: (a: R, b: R) => boolean): readonly [R, ...R[]] {
  const out: [R, ...R[]] = [...taken];
  if (out[0].errorMas === null) return out;
  for (const r of [...others].sort(compareReadings)) {
    if (r.errorMas !== null && !out.includes(r) && out.every((t) => agree(t, r))) out.push(r);
  }
  return out;
}

/** Null error for a lone reading that states none. */
export function weightedMean(readings: readonly { readonly value: number; readonly errorMas: number | null }[]): { readonly value: number; readonly errorMas: number | null } {
  if (readings.length === 1) return readings[0];
  let weight = 0;
  let sum = 0;
  for (const { value, errorMas } of readings) {
    if (errorMas === null || errorMas <= 0) throw new Error('weightedMean: a reading with no error among several');
    const w = 1 / errorMas ** 2;
    weight += w;
    sum += w * value;
  }
  return { value: sum / weight, errorMas: Math.sqrt(1 / weight) };
}
