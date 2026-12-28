import { describe, expect, it } from 'vitest';

import { HeldRecords } from './held-records-pure';

describe('HeldRecords', () => {
  const held = new HeldRecords([{ gaiaSourceId: 'a', hip: 1 }, { gaiaSourceId: 'b', hip: null }, { gaiaSourceId: 'a', hip: 1 }]);

  it('names a row by its Gaia source before its HIP, the first record of either', () => {
    expect(held.named({ gaiaSourceId: 'b', hip: 1 })).toBe(1);
    expect(held.named({ gaiaSourceId: 'a', hip: null })).toBe(0);
  });

  it('falls back to the HIP of a row whose Gaia source no record holds, but not for a companion', () => {
    const row = { gaiaSourceId: 'unheld', hip: 1 };
    expect([held.named(row), held.namedAsCompanion(row)]).toEqual([0, null]);
    expect(held.namedAsCompanion({ gaiaSourceId: null, hip: 1 })).toBe(0);
  });

  it('names none for a row with no identifier held', () => {
    expect(held.named({ gaiaSourceId: null, hip: 9 })).toBeNull();
    expect(held.named({ gaiaSourceId: null, hip: null })).toBeNull();
  });
});
