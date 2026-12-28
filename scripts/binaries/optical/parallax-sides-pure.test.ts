import { describe, expect, it } from 'vitest';
import { evidence, gaiaRow, plx, type Case } from './evidence-fixture';
import { distanceParallaxMas } from './parallax-sides-pure';

describe('distanceParallaxMas', () => {
  const at = (c: Case) => distanceParallaxMas(evidence({ primaryGaia: '1', secondaryGaia: '2', ...c }));
  const one = gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.05 });
  const two = gaiaRow('2', { parallaxMas: 11.0, parallaxErrorMas: 0.02 });
  const flagged = gaiaRow('2', { parallaxMas: 11.0, parallaxErrorMas: 0.02, ruwe: 3.0 });

  it('reads the better trusted side, then the pair\'s placement, then a distrusted fit', () => {
    expect(at({ rows: [one, two] })).toBeCloseTo(11.0, 1);
    expect(at({ rows: [one, flagged], systemParallax: plx(12.0, 0.1) })).toBeCloseTo(10.0, 1);
    expect(at({ rows: [flagged], systemParallax: plx(12.0, 0.1) })).toBe(12.0);
    expect(at({ rows: [flagged] })).toBeCloseTo(11.0, 1);
  });

  it('is null where nothing measures a positive one', () => {
    expect(at({ rows: [gaiaRow('1', { parallaxMas: -0.2, parallaxErrorMas: 0.05 })] })).toBeNull();
  });
});
