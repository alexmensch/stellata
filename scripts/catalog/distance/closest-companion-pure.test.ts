import { describe, expect, it } from 'vitest';
import { closestCompanionBySource } from './closest-companion-pure';

describe('closestCompanionBySource', () => {
  it('keeps each source\'s smallest measured separation, a zero included, and nothing for an unmeasured one', () => {
    const row = (gaiaSourceId: string | null, sepArcsec: number | null) => ({ gaiaSourceId, sepArcsec });
    expect(closestCompanionBySource([row('1', 19.6), row('1', 0.4), row('2', 0), row('3', null), row(null, 1)]))
      .toEqual(new Map([['1', 0.4], ['2', 0]]));
  });
});
