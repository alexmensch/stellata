import { describe, expect, it } from 'vitest';

import { inheritedFrom } from '../../../binaries/multiples-record-pure';
import { multiplesRow } from '../multiples-fixture';
import { HeldRecords } from './held-records-pure';

describe('HeldRecords', () => {
  const held = new HeldRecords([{ gaiaSourceId: 'a', hip: 1 }, { gaiaSourceId: 'b', hip: null }, { gaiaSourceId: 'a', hip: 1 }]);

  it('names a row by its Gaia source before its HIP, the first record of either', () => {
    expect(held.named({ gaiaSourceId: 'b', hip: 1 })).toBe(1);
    expect(held.named({ gaiaSourceId: 'a', hip: null })).toBe(0);
  });

  it('falls back to the HIP of a row whose Gaia source no record holds', () => {
    expect(held.named({ gaiaSourceId: 'unheld', hip: 1 })).toBe(0);
  });

  it('names a row\'s own star through its own identifiers, never a copied one', () => {
    const copy = inheritedFrom('A', 'blend');
    expect(held.ownOf(multiplesRow({ gaiaSourceId: 'a' }))).toEqual({ idx: 0, on: 'gaia' });
    expect(held.ownOf(multiplesRow({ gaiaSourceId: 'unheld', hip: 1 }))).toEqual({ idx: 0, on: 'hip' });
    expect(held.ownOf(multiplesRow({ gaiaSourceId: 'a', gaiaOrigin: copy, hip: 1, hipOrigin: copy }))).toBeNull();
    expect(held.ownOf(multiplesRow({ gaiaSourceId: 'b', hip: 1, hipOrigin: copy }))).toEqual({ idx: 1, on: 'gaia' });
  });

  it('names none for a row with no identifier held', () => {
    expect(held.named({ gaiaSourceId: null, hip: 9 })).toBeNull();
    expect(held.named({ gaiaSourceId: null, hip: null })).toBeNull();
  });
});
