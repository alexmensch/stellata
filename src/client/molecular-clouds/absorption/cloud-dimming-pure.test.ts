import { describe, expect, it } from 'vitest';
import { DEFAULT_SUMMATION_ARCSEC2 } from '../../../astro-core/instruments';
import { ARCSEC_TO_RAD } from '../../../astro-core/astronomy-constants';
import { AV_PER_EZGR, AV_PER_NH_PC } from '../../../astro-core/baker-constants';
import { ACCEPTANCE_PX_PER_RADIAN } from '../../scene/frame-ctx-mock';
import { MOCK_ENVELOPE_FADE_START } from '../cloud-mock';
import { brickAvAreaMagPc2, canDimVisibly, maxDimming, modelAvAreaMagPc2 } from './cloud-dimming-pure';
import { ALPHA_CAP, absorptionAlpha, cloudModelDensity } from './cloud-presence-pure';

const AXES = [12, 8, 5] as const;
const MODEL = { n0Cal: 120, rflatPc: 2, p: 1.5, uEnv: 0.9 };
const MODEL_AV_AREA = modelAvAreaMagPc2(
  AXES, MODEL.n0Cal, MODEL.rflatPc, MODEL.p, MODEL.uEnv, MOCK_ENVELOPE_FADE_START);
const RADIUS_PC = AXES[0] * MODEL.uEnv;

/** ∫ f(A_V) over the silhouette seen along local axis `along`, by marching
 *  parallel rays through the same density the shader samples. */
function silhouetteIntegral(along: 0 | 1 | 2, f: (av: number) => number): number {
  const [a, b] = [0, 1, 2].filter((k) => k !== along);
  const n = 80;
  let total = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const pa = ((2 * (i + 0.5)) / n - 1) * MODEL.uEnv;
      const pb = ((2 * (j + 0.5)) / n - 1) * MODEL.uEnv;
      let av = 0;
      for (let k = 0; k < n; k++) {
        const pc = ((2 * (k + 0.5)) / n - 1) * MODEL.uEnv;
        av += cloudModelDensity(
          Math.hypot(pa, pb, pc), AXES[2], MODEL.n0Cal, MODEL.rflatPc, MODEL.p,
          MODEL.uEnv, MOCK_ENVELOPE_FADE_START);
      }
      total += f(av * AV_PER_NH_PC * (2 * MODEL.uEnv * AXES[along]) / n);
    }
  }
  return total * (2 * MODEL.uEnv / n) ** 2 * AXES[a] * AXES[b];
}

describe('A_V integrated over a cloud', () => {
  it('sums a brick in physical units', () => {
    const area = brickAvAreaMagPc2({
      dims: [2, 1, 1], aabbMinAbs: [0, 0, 0], stepPc: 2, densityMax: 0.5, envelopeU: 1,
      data: new Uint8Array([255, 51]),
    });
    expect(area).toBeCloseTo(1.2 * 0.5 * AV_PER_EZGR * 8, 10);
  });

  it('is the same from every side', () => {
    for (const along of [0, 1, 2] as const) {
      expect(silhouetteIntegral(along, (av) => av) / MODEL_AV_AREA).toBeCloseTo(1, 2);
    }
  });
});

describe('maxDimming', () => {
  it('bounds what the march removes, seen from any side', () => {
    const distancePc = 20_000;
    const patchPc2 = DEFAULT_SUMMATION_ARCSEC2 * (ARCSEC_TO_RAD * distancePc) ** 2;
    const bound = maxDimming(MODEL_AV_AREA, RADIUS_PC, distancePc, DEFAULT_SUMMATION_ARCSEC2);
    expect(bound).toBeLessThan(ALPHA_CAP);
    for (const along of [0, 1, 2] as const) {
      expect(silhouetteIntegral(along, absorptionAlpha) / patchPc2).toBeLessThan(bound);
    }
  });

  it('never exceeds the march cap, and holds it with the camera inside', () => {
    expect(maxDimming(1e12, 10, 1000, DEFAULT_SUMMATION_ARCSEC2)).toBe(ALPHA_CAP);
    expect(maxDimming(1e-12, 10, 9, DEFAULT_SUMMATION_ARCSEC2)).toBe(ALPHA_CAP);
  });
});

describe('canDimVisibly', () => {
  const at = (avArea: number, distancePc: number) => canDimVisibly(
    avArea, 10, distancePc, ACCEPTANCE_PX_PER_RADIAN, DEFAULT_SUMMATION_ARCSEC2);

  it('keeps an opaque cloud well under the 6 px outline floor', () => {
    // 10 pc at 5 kpc is a 2 px radius.
    expect(at(2000, 5000)).toBe(true);
  });

  it('drops the same cloud once its bound falls under the visible step', () => {
    expect(at(2000, 50_000)).toBe(false);
  });

  it('drops a cloud too thin to see at a distance that keeps a thick one', () => {
    expect(at(1, 5000)).toBe(false);
  });

  it('always draws with the camera inside', () => {
    expect(at(1e-6, 5)).toBe(true);
  });
});
