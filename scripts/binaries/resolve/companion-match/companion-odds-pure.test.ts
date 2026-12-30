import { describe, expect, it } from 'vitest';

import { MISS_SCATTER, cataloguedShare, likeliestCandidate, likelihoodRatio, magnitudeDensity, missDensity, type CandidateEvidence } from './companion-odds-pure';

const SCATTER = MISS_SCATTER.primary_star;
const near = (over: Partial<CandidateEvidence> = {}): CandidateEvidence => ({
  rhoArcsec: 60, miss: { alongArcsec: 0.1, acrossArcsec: 0.3 }, from: 'primary_star', starDensity: 4e-6, brightness: null, ...over,
});

describe('missDensity', () => {
  it('is a density over the sky: it integrates to one', () => {
    const step = 0.05;
    let total = 0;
    for (let along = -40; along <= 40; along += step) for (let across = -40; across <= 40; across += step) {
      total += missDensity(60, { alongArcsec: along, acrossArcsec: across }, SCATTER) * step * step;
    }
    expect(total).toBeCloseTo(1, 1);
  });

  it('forgives a wide pair\'s whole-degree angle across the separation, and not along it', () => {
    const wide = (miss: Parameters<typeof missDensity>[1]) => missDensity(968, miss, SCATTER);
    expect(wide({ alongArcsec: 0, acrossArcsec: 4 })).toBeGreaterThan(20 * wide({ alongArcsec: 4, acrossArcsec: 0 }));
    expect(missDensity(5, { alongArcsec: 0, acrossArcsec: 4 }, SCATTER)).toBeLessThan(wide({ alongArcsec: 0, acrossArcsec: 4 }));
  });
});

describe('magnitudeDensity', () => {
  it('peaks at its centre and falls either side alike', () => {
    const fit = { centre: -0.17, width: 0.3 };
    expect(magnitudeDensity(-0.17, fit)).toBeGreaterThan(magnitudeDensity(0.33, fit));
    expect(magnitudeDensity(0.33, fit)).toBeCloseTo(magnitudeDensity(-0.67, fit), 12);
  });
});

describe('likelihoodRatio', () => {
  it('falls with the crowding', () => {
    expect(likelihoodRatio(near({ starDensity: 4e-5 }))).toBeCloseTo(likelihoodRatio(near()) / 10, 6);
  });

  it('weighs a brightness that agrees up, and one magnitudes off down', () => {
    const of = (difference: number) => likelihoodRatio(near({ brightness: { difference, catalogueShare: 0.3 } }));
    expect(of(-0.17)).toBeGreaterThan(likelihoodRatio(near()));
    expect(of(4)).toBeLessThan(likelihoodRatio(near()));
  });
});

describe('cataloguedShare', () => {
  it('finds the share of companions with a star that fits, from the evidence alone', () => {
    const ratios = [...Array.from({ length: 30 }, () => [1e6]), ...Array.from({ length: 70 }, () => [1e-6])];
    expect(cataloguedShare(ratios)).toBeCloseTo(31 / 102, 6);
  });

  it('counts a companion with nothing around it as one the catalogue lacks', () => {
    expect(cataloguedShare([[], [], []])).toBeCloseTo(1 / 5, 6);
  });
});

describe('likeliestCandidate', () => {
  const chance = (ratios: number[], share: number, of: 'single' | 'compound' = 'single') => likeliestCandidate(ratios, share, of)!.chance;

  it('weighs everything else that could stand there against the likeliest star', () => {
    expect(likeliestCandidate([3, 8000], 0.5, 'single')).toEqual({ index: 1, chance: (1 + 1.5) / 4000 });
    expect(likeliestCandidate([], 0.5, 'single')).toBeNull();
  });

  it('is likelier chance where the catalogue seldom holds such a companion', () => {
    expect(chance([1000], 0.001)).toBeCloseTo(1, 12);
    expect(chance([1000], 0.9)).toBeLessThan(0.002);
  });

  it('counts a second star that fits as a rival, but not for a compound: BC is both', () => {
    expect(chance([6500, 1300], 0.9)).toBeGreaterThan(0.1);
    expect(chance([6500, 1300], 0.9, 'compound')).toBeLessThan(0.001);
  });
});
