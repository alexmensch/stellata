import { describe, expect, it } from 'vitest';

import { descendantsIn } from './descendants';

describe('descendantsIn', () => {
  it('finds every process below the root at any depth, parents first, and no other', () => {
    expect(descendantsIn('    1     0\n   10     1\n   11    10\n   12    10\n   13    11\n   20     1\n', 10)).toEqual([11, 12, 13]);
  });

  it('finds none under a process with no children', () => {
    expect(descendantsIn('1 0\n10 1\n', 10)).toEqual([]);
  });
});
