import { expect, it } from 'vitest';
import { calibrateGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { gaiaRow } from './evidence-fixture';
import { compareGaiaRows } from './gaia-gates-pure';

it('rejects a beyond-limit disagreement (reachable only below the separation witness\'s poe floor)', () => {
  const calibrated = (id: string, parallaxMas: number) => calibrateGaiaRow(gaiaRow(id, { parallaxMas, parallaxErrorMas: 0.001 }));
  expect(compareGaiaRows(calibrated('1', 10.0), calibrated('2', 5.0), null, 6.0, 0))
    .toBe('optical');
});
