// The Sol-distance proximity index's in-place merge.
// See ./README.md#absorbing-a-chunk.

import { sortIndicesByKeyWords } from '../../util/radix-sort';

/** Returns the new indexed count. Contract: ./README.md#absorbing-a-chunk. */
export function mergeSortedByDistance(
  dist: Float32Array,
  idx: Uint32Array,
  key: Float32Array,
  indexed: number,
  first: number,
  end: number,
  admit: (record: number) => boolean,
): number {
  if (end <= first) return indexed;
  const incoming = sortIndicesByKeyWords(
    [new Uint32Array(dist.buffer, dist.byteOffset, dist.length)], first, end,
  ).filter(admit);
  const total = indexed + incoming.length;

  // Back to front, so neither run is overwritten before it is read.
  let a = indexed - 1;
  let b = incoming.length - 1;
  let w = total - 1;
  while (b >= 0) {
    if (a >= 0 && key[a] > dist[incoming[b]]) {
      idx[w] = idx[a];
      a--;
    } else {
      idx[w] = incoming[b];
      b--;
    }
    w--;
  }
  for (let i = w + 1; i < total; i++) key[i] = dist[idx[i]];
  return total;
}
