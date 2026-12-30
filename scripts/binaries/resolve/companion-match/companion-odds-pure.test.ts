import { describe, expect, it } from 'vitest';

import { CHANCE_MAX, MISS_SCATTER, companionOdds, decisiveCandidate, magnitudeDensity, missDensity, type CandidateEvidence } from './companion-odds-pure';

const SCATTER = MISS_SCATTER.primary_star;
const near = (over: Partial<CandidateEvidence> = {}): CandidateEvidence => ({
  rhoArcsec: 60, miss: { alongArcsec: 0.1, acrossArcsec: 0.3 }, from: 'primary_star', cataloguedShare: 0.8, starDensity: 4e-6, brightness: null, ...over,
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

describe('companionOdds', () => {
  it('falls with the crowding and with a fainter companion\'s smaller share in the catalogue', () => {
    expect(companionOdds(near({ starDensity: 4e-5 }))).toBeCloseTo(companionOdds(near()) / 10, 6);
    expect(companionOdds(near({ cataloguedShare: 0.08 }))).toBeCloseTo(companionOdds(near()) / 10, 6);
  });

  it('weighs a brightness that agrees up, and one magnitudes off down', () => {
    const of = (difference: number) => companionOdds(near({ brightness: { difference, catalogueShare: 0.3 } }));
    expect(of(-0.17)).toBeGreaterThan(companionOdds(near()));
    expect(of(4)).toBeLessThan(companionOdds(near()));
  });
});

describe('decisiveCandidate', () => {
  it('takes a star chance is under the limit as likely as, and none at it', () => {
    expect(decisiveCandidate([1.01 / CHANCE_MAX], 'single')).toBe(0);
    expect(decisiveCandidate([1 / CHANCE_MAX], 'single')).toBeNull();
    expect(decisiveCandidate([], 'single')).toBeNull();
  });

  it('decides between two stars that both fit only where one far outweighs the other', () => {
    expect(decisiveCandidate([6500, 1300], 'single')).toBeNull();
    expect(decisiveCandidate([3, 6500], 'single')).toBe(1);
  });

  it('takes a compound\'s likeliest star beside another that fits: BC is both', () => {
    expect(decisiveCandidate([7800, 410], 'compound')).toBe(0);
  });
});
