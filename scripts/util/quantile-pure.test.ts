import { describe, expect, it } from 'vitest';

import { quantile } from './quantile-pure';

describe('quantile', () => {
  it('returns the indexed value at q=0 and q=1', () => {
    expect(quantile([3, 1, 2], 0)).toBe(1);
    expect(quantile([3, 1, 2], 1)).toBe(3);
  });

  it('linearly interpolates between samples', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBeCloseTo(2.5, 9);
  });

  it('returns NaN on empty input', () => {
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });
});
