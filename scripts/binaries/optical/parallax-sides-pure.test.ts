import { expect, it } from 'vitest';
import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { wdsPair } from '../../wds/wds-fixture';
import { measured } from '../astrometry/astrometry-fixture';
import { astrometryMap, decomposed, indices, sourced } from '../resolve/resolve-fixture';
import { gaiaRow, plx } from './evidence-fixture';
import { anchorParallax } from './parallax-sides-pure';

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
