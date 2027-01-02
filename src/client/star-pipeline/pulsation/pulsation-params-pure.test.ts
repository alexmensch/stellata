import { describe, it, expect } from 'vitest';
import {
  pulsationParamsForType,
  writePulsationRho,
  PULSATION_PARAMS_DEFAULT,
} from './pulsation-params-pure';
import {
  VAR_TYPE_UNKNOWN,
  VAR_TYPE_PULSATING,
  VAR_TYPE_ECLIPSING,
  VAR_TYPE_OTHER,
  VAR_TYPE_MIRA,
  VAR_TYPE_SEMIREGULAR,
  VAR_TYPE_CEPHEID,
  VAR_TYPE_RR_LYRAE,
  VAR_TYPE_DSCT,
} from '../../../catalog-format/record/catalog-pure';

describe('pulsationParamsForType', () => {
  it('maps each pulsator family to its {ρ, ΔB−V}', () => {
    expect(pulsationParamsForType(VAR_TYPE_MIRA)).toEqual({ rho: 1.4, colorSwing: 0.35 });
    expect(pulsationParamsForType(VAR_TYPE_SEMIREGULAR)).toEqual({ rho: 1.2, colorSwing: 0.2 });
    expect(pulsationParamsForType(VAR_TYPE_CEPHEID)).toEqual({ rho: 1.15, colorSwing: 0.3 });
    expect(pulsationParamsForType(VAR_TYPE_RR_LYRAE)).toEqual({ rho: 1.1, colorSwing: 0.25 });
    expect(pulsationParamsForType(VAR_TYPE_DSCT)).toEqual({ rho: 1.02, colorSwing: 0.05 });
  });

  it('falls back to the default row for generic/unbucketed types', () => {
    for (const t of [VAR_TYPE_UNKNOWN, VAR_TYPE_PULSATING, VAR_TYPE_ECLIPSING, VAR_TYPE_OTHER]) {
      expect(pulsationParamsForType(t)).toEqual(PULSATION_PARAMS_DEFAULT);
    }
    expect(PULSATION_PARAMS_DEFAULT).toEqual({ rho: 1.1, colorSwing: 0.1 });
  });

  it('Mira ρ implies a bounded peak-to-peak disc swing (√ρ ≈ 1.18, not order-of-magnitude)', () => {
    // The whole point of the R+T split: a Mira's on-screen disc swings
    // by ≤ ~18% up from the static radius, matching interferometry —
    // not the 25× the constant-T V-band model produced.
    expect(Math.sqrt(pulsationParamsForType(VAR_TYPE_MIRA).rho)).toBeCloseTo(1.1832, 4);
  });
});

describe('writePulsationRho', () => {
  it('fills each star\'s ρ from its variability code', () => {
    const rho = new Float32Array(3);
    writePulsationRho(Uint8Array.of(VAR_TYPE_MIRA, VAR_TYPE_CEPHEID, VAR_TYPE_UNKNOWN), rho);
    expect([...rho]).toEqual([1.4, 1.15, 1.1].map(Math.fround));
  });
});
