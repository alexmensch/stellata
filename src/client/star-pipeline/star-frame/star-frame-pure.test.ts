import { describe, expect, it } from 'vitest';
import { mergeSortedByDistance } from './star-frame-pure';
import { sortedDistRange } from '../../camera/controls/star-geometry';

const all = () => true;

/** The three arrays as `StarFrame` allocates them, with `count` records of
 *  which the first `loaded` have distances. */
function index(dists: number[], count: number) {
  const dist = new Float32Array(count).fill(Infinity);
  for (let i = 0; i < dists.length; i++) dist[i] = dists[i];
  return {
    dist,
    idx: new Uint32Array(count),
    key: new Float32Array(count).fill(Infinity),
  };
}

describe('mergeSortedByDistance', () => {
  it('orders one whole-catalogue window', () => {
    const { dist, idx, key } = index([9, 1, 5], 3);
    mergeSortedByDistance(dist, idx, key, 0, 0, 3, all);
    expect(Array.from(idx)).toEqual([1, 2, 0]);
    expect(Array.from(key)).toEqual([1, 5, 9]);
  });

  it('merges a later window into an ordered prefix', () => {
    const { dist, idx, key } = index([9, 1, 5, 7, 0, 3], 6);
    mergeSortedByDistance(dist, idx, key, 0, 0, 3, all);
    mergeSortedByDistance(dist, idx, key, 3, 3, 6, all);
    expect(Array.from(idx)).toEqual([4, 1, 5, 2, 3, 0]);
    expect(Array.from(key)).toEqual([0, 1, 3, 5, 7, 9]);
  });

  it('matches a full re-sort across an arbitrary chunk ramp', () => {
    const n = 500;
    const dists = Array.from({ length: n }, (_, i) => ((i * 7919) % 1000) / 3);
    const { dist, idx, key } = index(dists, n);
    for (const [first, end] of [[0, 11], [11, 33], [33, 97], [97, 260], [260, n]]) {
      mergeSortedByDistance(dist, idx, key, first, first, end, all);
    }
    const expected = dists
      .map((d, i) => [d, i] as const)
      .sort((a, b) => a[0] - b[0]);
    expect(Array.from(key)).toEqual(expected.map(([d]) => Math.fround(d)));
    expect(Array.from(idx).map((i) => dist[i])).toEqual(expected.map(([d]) => Math.fround(d)));
  });

  it('leaves Infinity past the decoded prefix, so the window search stops there', () => {
    // ./README.md#absorbing-a-chunk the distSol/sortedDistFromSol pair.
    const count = 1000;
    const loaded = 40;
    const { dist, idx, key } = index(
      Array.from({ length: loaded }, (_, i) => i + 1), count,
    );
    mergeSortedByDistance(dist, idx, key, 0, 0, loaded, all);

    expect(key[loaded]).toBe(Infinity);
    expect(key[count - 1]).toBe(Infinity);
    // The Picker's own band, and a far-from-Sol core-mask bracket.
    expect(sortedDistRange(key, 0, 50_000)).toEqual({ start: 0, end: loaded });
    expect(sortedDistRange(key, 995, 1005)).toEqual({ start: loaded, end: loaded });
  });

  it('rewrites the key only from the lowest slot the merge moved', () => {
    const { dist, idx, key } = index([1, 2, 3, 9, 8], 5);
    mergeSortedByDistance(dist, idx, key, 0, 0, 3, all);
    key[0] = -1;
    mergeSortedByDistance(dist, idx, key, 3, 3, 5, all);
    expect(Array.from(key)).toEqual([-1, 2, 3, 8, 9]);
  });

  it('is a no-op on an empty window', () => {
    const { dist, idx, key } = index([2, 4], 2);
    mergeSortedByDistance(dist, idx, key, 0, 0, 2, all);
    const before = Array.from(idx);
    mergeSortedByDistance(dist, idx, key, 2, 2, 2, all);
    expect(Array.from(idx)).toEqual(before);
  });

  it('indexes only the records admit accepts, and returns how many', () => {
    const { dist, idx, key } = index([9, 1, 5, 7, 0, 3], 6);
    const lit = (r: number) => r !== 1 && r !== 4;
    const first = mergeSortedByDistance(dist, idx, key, 0, 0, 3, lit);
    expect(first).toBe(2);
    expect(mergeSortedByDistance(dist, idx, key, first, 3, 6, lit)).toBe(4);
    expect(Array.from(idx.subarray(0, 4))).toEqual([5, 2, 3, 0]);
    expect(Array.from(key)).toEqual([3, 5, 7, 9, Infinity, Infinity]);
    expect(sortedDistRange(key, 0, 50_000)).toEqual({ start: 0, end: 4 });
  });
});
