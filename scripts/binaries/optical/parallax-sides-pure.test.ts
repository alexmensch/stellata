import { describe, expect, it } from 'vitest';
import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { wdsPair } from '../../wds/wds-fixture';
import { measured } from '../astrometry/astrometry-fixture';
import { astrometryMap, decomposed, indices, sourced } from '../resolve/resolve-fixture';
import { evidence, gaiaRow, plx, type Case } from './evidence-fixture';
import { anchorParallax, distanceParallaxMas } from './parallax-sides-pure';

it('anchors on a distrusted fit\'s HIP2 row, else on nothing, and on a trusted fit as measured', () => {
  const ix = (ruwe: number, hip2: boolean) => indices({
    srcToAstrometry: astrometryMap([gaiaRow('1', { parallaxMas: 9.949, parallaxErrorMas: 0.215, ruwe })]),
    hip2: new Map(hip2 ? [[85112, hip2AstrometryRow({ plxMas: 8.29, plxErrorMas: 0.33 })]] : []),
  });
  const a = measured({ parallaxMas: 9.949, parallaxErrorMas: 0.215 });
  const c = decomposed(wdsPair({}), { primary: { ...sourced('1'), hip: 85112 } }).primary;
  expect(anchorParallax(a, c, ix(1.909, true))).toEqual(plx(8.29, 0.33));
  expect(anchorParallax(a, c, ix(1.909, false))).toBeNull();
  expect(anchorParallax(a, c, ix(1.0, true))).toEqual(plx(9.949, 0.215));
});

describe('distanceParallaxMas', () => {
  const at = (c: Case) => distanceParallaxMas(evidence({ primaryGaia: '1', secondaryGaia: '2', ...c }));
  const one = gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.05 });
  const two = gaiaRow('2', { parallaxMas: 11.0, parallaxErrorMas: 0.02 });
  const flagged = gaiaRow('2', { parallaxMas: 11.0, parallaxErrorMas: 0.02, ruwe: 3.0 });

  it('reads the better trusted side, then the system anchor, then any positive parallax a row prints', () => {
    expect(at({ rows: [one, two] })).toBeCloseTo(11.0, 1);
    expect(at({ rows: [one, flagged], systemParallax: plx(12.0, 0.1) })).toBeCloseTo(10.0, 1);
    expect(at({ rows: [flagged], systemParallax: plx(12.0, 0.1) })).toBe(12.0);
    expect(at({ rows: [flagged] })).toBeCloseTo(11.0, 1);
  });

  it('is null where no row prints a positive one', () => {
    expect(at({ rows: [gaiaRow('1', { parallaxMas: -0.2, parallaxErrorMas: 0.05 })] })).toBeNull();
  });
});
