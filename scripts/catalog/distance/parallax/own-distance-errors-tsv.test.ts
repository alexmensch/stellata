import { describe, expect, it } from 'vitest';
import { OWN_DISTANCE_ERRORS, ownDistanceErrorRows } from './own-distance-errors-tsv';

describe('OWN_DISTANCE_ERRORS', () => {
  it('writes no parallax as an explicit value and reads both kinds back', () => {
    const rows = [{ sid: 7, sigmaPc: 0.25 }, { sid: 12, sigmaPc: null }];
    const text = OWN_DISTANCE_ERRORS.serialize(rows);
    expect(text).toBe('sid\tsigma_pc\n12\tnone\n7\t0.25\n');
    expect(OWN_DISTANCE_ERRORS.parse(text)).toEqual([rows[1], rows[0]]);
  });
});

describe('ownDistanceErrorRows', () => {
  it('pairs each record\'s error with its SID', () => {
    expect(ownDistanceErrorRows([5, 6], [1, null])).toEqual([{ sid: 5, sigmaPc: 1 }, { sid: 6, sigmaPc: null }]);
  });

  it('refuses a length mismatch', () => {
    expect(() => ownDistanceErrorRows([5], [1, 2])).toThrow(/2 for 1 records/);
  });
});
