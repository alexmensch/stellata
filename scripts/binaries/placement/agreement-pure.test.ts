import { describe, expect, it } from 'vitest';

import { GAIA_ASTROMETRY } from '../../catalog/sources/gaia-astrometry-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { agreeingSet, compareReadings, weightedMean, type Reading, type Standing } from './agreement-pure';

const reading = (value: number, errorMas: number | null, standing: Standing = 'sound'): Reading<number> => ({ value, errorMas, standing, ref: sourceRowRef(GAIA_ASTROMETRY, '1') });
const within = (gap: number) => (a: Reading<number>, b: Reading<number>) => Math.abs(a.value - b.value) < gap;

describe('compareReadings', () => {
  it('ranks standing first whatever the error, then the smaller error, an unstated one last', () => {
    const [clean, coarse, unstated] = [reading(1, 0.1), reading(2, 5), reading(4, null)];
    const [disturbed, borrowed] = [reading(3, 0.01, 'disturbed'), reading(5, 0.001, 'borrowed')];
    expect([borrowed, unstated, disturbed, coarse, clean].sort(compareReadings)).toEqual([clean, coarse, unstated, disturbed, borrowed]);
  });
});

describe('agreeingSet', () => {
  it('takes a reading only where it agrees with every one taken, not with the first alone', () => {
    const [start, near, far] = [reading(10, 0.1), reading(12, 0.2), reading(8, 0.3)];
    expect(agreeingSet([start], [far, near], within(3)).map((r) => r.value)).toEqual([10, 12]);
  });

  it('never takes a reading with no error, and lets one that starts alone stand alone', () => {
    expect(agreeingSet([reading(10, 0.1)], [reading(10, null)], within(3))).toHaveLength(1);
    expect(agreeingSet([reading(10, null)], [reading(10, 0.1)], within(3))).toHaveLength(1);
  });
});

describe('weightedMean', () => {
  it('weighs each reading by its inverse variance', () => {
    const mean = weightedMean([{ value: 10, errorMas: 1 }, { value: 13, errorMas: 2 }]);
    expect(mean.value).toBeCloseTo(10.6, 12);
    expect(mean.errorMas).toBeCloseTo(Math.sqrt(0.8), 12);
  });

  it('returns a lone reading as it stands, and refuses an unstated error among several', () => {
    expect(weightedMean([{ value: 10, errorMas: null }])).toEqual({ value: 10, errorMas: null });
    expect(() => weightedMean([{ value: 10, errorMas: null }, { value: 11, errorMas: 1 }])).toThrow(/no error/);
  });
});
