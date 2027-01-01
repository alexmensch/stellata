import { describe, expect, it } from 'vitest';
import { CADENCE_CAP_SIM_S } from '../../render-gate/cadence/clock-cadence-pure';
import { FLUX_FRAC_PER_MAG } from '../../visible-step/visible-step-pure';
import { canOutpaceCap, peakPulsationFluxRate, pulsationFluxChange, pulsationFluxRate } from './pulsation-rate-pure';

const GAM_EQU = { amp: 0.19, period: 0.00868 };
const PER_DAY = 1 / 86400;

describe('pulsation flux rate', () => {
  it('peaks at A·π/P a quarter cycle from maximum light and is zero at it', () => {
    const peak = (FLUX_FRAC_PER_MAG * 0.19 * Math.PI) / (0.00868 * 86400);
    expect(peakPulsationFluxRate(GAM_EQU.amp, GAM_EQU.period)).toBeCloseTo(peak, 15);
    expect(pulsationFluxRate(GAM_EQU.amp, GAM_EQU.period, GAM_EQU.period / 4)).toBeCloseTo(peak, 15);
    expect(pulsationFluxRate(GAM_EQU.amp, GAM_EQU.period, 0)).toBe(0);
  });

  it('agrees with the change measured over one second', () => {
    const t = 0.3 * GAM_EQU.period;
    const measured = pulsationFluxChange(GAM_EQU.amp, GAM_EQU.period, t - PER_DAY / 2, t + PER_DAY / 2);
    expect(pulsationFluxRate(GAM_EQU.amp, GAM_EQU.period, t) / measured).toBeCloseTo(1, 3);
  });
});

describe('pulsationFluxChange', () => {
  it('spans the whole amplitude over half a cycle', () => {
    expect(pulsationFluxChange(1, 10, 0, 5)).toBeCloseTo(1 - 10 ** -0.4, 12);
    expect(pulsationFluxChange(1, 10, 3, 13)).toBeCloseTo(0, 12);
  });
});

describe('canOutpaceCap', () => {
  it('admits the fastest GCVS pulsators and refuses an RR Lyrae', () => {
    expect(canOutpaceCap(GAM_EQU.amp, GAM_EQU.period)).toBe(true);
    expect(canOutpaceCap(1.06, 0.56686776)).toBe(false);
  });

  it('is exact at the cap: one visible step in exactly the cap never binds', () => {
    const period = 0.05;
    const atCap = (0.01 / CADENCE_CAP_SIM_S) / peakPulsationFluxRate(1, period);
    expect(canOutpaceCap(atCap * 0.999, period)).toBe(false);
    expect(canOutpaceCap(atCap * 1.001, period)).toBe(true);
  });

  it('refuses a record that is not variable', () => {
    expect(canOutpaceCap(0, 0.01)).toBe(false);
    expect(canOutpaceCap(0.5, 0)).toBe(false);
  });
});
