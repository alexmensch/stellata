import { describe, expect, it } from 'vitest';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { inheritedFrom } from '../multiples-record-pure';
import { evidence, gaiaRow, type Case } from './evidence-fixture';
import { radialVelocityTestimony, RV_COMPANION_ALLOWANCE_KM_S, RV_DIFFERENCE_SIGMA } from './radial-velocity-pure';

const row = (id: string, radialVelocityKmS: number | null, over: Partial<GaiaAstrometryRow> = {}) =>
  gaiaRow(id, { parallaxMas: 10.0, parallaxErrorMas: 0.05, radialVelocityKmS, radialVelocityErrorKmS: 0.3, ...over });
const ask = (p: GaiaAstrometryRow, s: GaiaAstrometryRow, over: Case = {}) => radialVelocityTestimony(evidence({
  primaryGaia: '1', secondaryGaia: '2', rows: [p, s], rhoLast: 10.0, totalMassMsun: 2.0, ...over,
}));

describe('radialVelocityTestimony', () => {
  /** 2.5 × the escape velocity of 2 M☉ at 1,000 AU, about 4.7 km/s, and the companion allowance. */
  const REACH = 4.71 + RV_COMPANION_ALLOWANCE_KM_S;

  it('rejects past what the pair\'s gravity and a hidden companion allow', () => {
    expect(ask(row('1', 0.0), row('2', REACH + 0.1))).toBe('optical');
    expect(ask(row('1', 0.0), row('2', REACH - 0.1))).toBe('silent');
  });

  it('raises the reach by the motion of the tighter pairs the two stars sit in', () => {
    expect(ask(row('1', 0.0), row('2', REACH + 1.0), { budget: 2.0 })).toBe('silent');
    expect(ask(row('1', 0.0), row('2', REACH + 1.0), { fastBudget: 2.0 })).toBe('silent');
  });

  it('is silent inside the errors', () => {
    const noisy = (id: string, v: number) => row(id, v, { radialVelocityErrorKmS: 20.0 / (RV_DIFFERENCE_SIGMA * Math.SQRT2) });
    expect(ask(noisy('1', 0.0), noisy('2', 19.9))).toBe('silent');
    expect(ask(noisy('1', 0.0), noisy('2', 20.1))).toBe('optical');
  });

  it('takes the nearer distance, whose escape velocity is the larger', () => {
    const v = 4.71 * Math.sqrt(4.0) + RV_COMPANION_ALLOWANCE_KM_S;
    expect(ask(row('1', 0.0), row('2', v - 0.2, { parallaxMas: 40.0 }))).toBe('silent');
    expect(ask(row('1', 0.0), row('2', v - 0.2, { parallaxMas: -1.0 }))).toBe('optical');
  });

  it('is silent for equal velocities, one source, a missing velocity or error, no positive parallax and no separation', () => {
    expect(ask(row('1', 5.0), row('2', 5.0))).toBe('silent');
    expect(ask(row('1', 0.0), row('2', 50.0), { secondaryGaia: '1' })).toBe('silent');
    expect(ask(row('1', 0.0), row('2', 50.0), { secondaryGaiaOrigin: inheritedFrom('C', 'blend') }), 'a third star\'s velocity').toBe('silent');
    expect(ask(row('1', 0.0), row('2', null))).toBe('silent');
    expect(ask(row('1', 0.0), row('2', 50.0, { radialVelocityErrorKmS: null }))).toBe('silent');
    expect(ask(row('1', 0.0, { parallaxMas: -1.0 }), row('2', 50.0, { parallaxMas: -1.0 }))).toBe('silent');
    expect(ask(row('1', 0.0), row('2', 50.0), { rhoLast: null })).toBe('silent');
  });
});
