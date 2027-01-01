import { expect, it } from 'vitest';

import { RETRY_SPREAD, spreadWait } from './retry-pure';

it('spreadWait lengthens a wait by up to a fifth, and never shortens it', () => {
  expect(RETRY_SPREAD).toBe(0.2);
  expect([0, 0.5, 1].map((random) => spreadWait(120_000, random))).toEqual([120_000, 132_000, 144_000]);
});
