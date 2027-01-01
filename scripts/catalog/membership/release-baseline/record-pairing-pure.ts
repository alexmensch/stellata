// Which record of the manifest each baseline record is, by the classes SID allocation resolves a record through. See README.md#pairing.

import { compareDesignations, sameAsClasses, type SameasEdge } from '../../../sid/sid-pure';
import { ascending } from '../../../../src/astro-core/order-pure';
import { pushTo } from '../../../util/map-buckets-pure';

export interface RecordPairing {
  /** Each baseline record's index to the one manifest record it is. */
  readonly pairs: ReadonlyMap<number, number>;
  /** Baseline records the manifest no longer holds as records of their own. */
  readonly dropped: readonly number[];
  /** Manifest records no baseline record is. */
  readonly added: readonly number[];
}

/** see README.md#pairing */
export function pairRecords(
  before: readonly (readonly string[])[], after: readonly (readonly string[])[], storedEdges: readonly SameasEdge[],
): RecordPairing {
  const { classes, objectsByClass } = sameAsClasses(after, storedEdges);
  const claims = new Map<number, { readonly index: number; readonly key: string }[]>();
  const dropped: number[] = [];
  before.forEach((designations, index) => {
    const key = [...designations].sort(compareDesignations).find((d) => classes.has(d));
    const hits = key === undefined ? [] : objectsByClass.get(classes.find(key)) ?? [];
    if (hits.length > 1) throw new Error(`a stored same-as edge joins ${hits.length} manifest records under ${key}`);
    if (key === undefined || hits.length === 0) dropped.push(index);
    else pushTo(claims, hits[0], { index, key });
  });
  const pairs = new Map<number, number>();
  for (const [target, rows] of claims) {
    const [kept, ...merged] = rows.sort((a, b) => compareDesignations(a.key, b.key));
    pairs.set(kept.index, target);
    dropped.push(...merged.map((r) => r.index));
  }
  return {
    pairs,
    dropped: dropped.sort(ascending),
    added: after.flatMap((_, i) => (claims.has(i) ? [] : [i])),
  };
}
