import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_SUMMATION_ARCSEC2 } from '../../../astro-core/instruments';
import { ARCSEC_TO_RAD } from '../../../astro-core/astronomy-constants';
import { AV_PER_EZGR, AV_PER_NH_PC } from '../../../astro-core/baker-constants';
import { ACCEPTANCE_PX_PER_RADIAN } from '../../scene/frame-ctx-mock';
import { MOCK_ENVELOPE_FADE_START } from '../cloud-mock';
import {
  brickAvAreaMagPc2, DimmingVisibility, maxDimming, modelAvAreaMagPc2,
  type PlacedDimmingVolume,
} from './cloud-dimming-pure';
import { ALPHA_CAP, absorptionAlpha, cloudModelDensity } from './cloud-presence-pure';

const AXES: [number, number, number] = [12, 8, 5];
const MODEL = { axes: AXES, envelopeFadeStart: MOCK_ENVELOPE_FADE_START, n0Cal: 120, rflatPc: 2, p: 1.5, uEnv: 0.9 };
const VOLUME = { radiusPc: AXES[0] * MODEL.uEnv, avAreaMagPc2: modelAvAreaMagPc2(MODEL) };
const VIEW = {
  pxPerRadian: ACCEPTANCE_PX_PER_RADIAN, omegaSummationArcsec2: DEFAULT_SUMMATION_ARCSEC2,
};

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
      expect(silhouetteIntegral(along, (av) => av) / VOLUME.avAreaMagPc2).toBeCloseTo(1, 2);
    }
  });
});

describe('maxDimming', () => {
  it('bounds what the march removes, seen from any side', () => {
    const distancePc = 20_000;
    const patchPc2 = DEFAULT_SUMMATION_ARCSEC2 * (ARCSEC_TO_RAD * distancePc) ** 2;
    const bound = maxDimming(VOLUME, distancePc, VIEW);
    expect(bound).toBeLessThan(ALPHA_CAP);
    for (const along of [0, 1, 2] as const) {
      expect(silhouetteIntegral(along, absorptionAlpha) / patchPc2).toBeLessThan(bound);
    }
  });

  it('never exceeds the march cap, and holds it with the camera inside', () => {
    expect(maxDimming({ avAreaMagPc2: 1e12, radiusPc: 10 }, 1000, VIEW)).toBe(ALPHA_CAP);
    expect(maxDimming({ avAreaMagPc2: 1e-12, radiusPc: 10 }, 9, VIEW)).toBe(ALPHA_CAP);
  });
});

describe('DimmingVisibility', () => {
  const ORIGIN = new THREE.Vector3();
  const cloud = (avAreaMagPc2: number, x: number, y = 0) =>
    ({ avAreaMagPc2, radiusPc: 10, centreAbs: new THREE.Vector3(x, y, 0) });
  const visible = (...clouds: PlacedDimmingVolume[]) =>
    [...new DimmingVisibility(clouds, () => []).evaluate(ORIGIN, VIEW)];

  it('keeps an opaque cloud well under the 6 px outline floor', () => {
    // 10 pc at 5 kpc is a 2 px radius.
    expect(visible(cloud(2000, 5000))).toEqual([true]);
  });

  it('drops the same cloud once its bound falls under the visible step', () => {
    expect(visible(cloud(2000, 50_000))).toEqual([false]);
  });

  it('drops a cloud too thin to see beside a thick one that stays', () => {
    expect(visible(cloud(1, 5000), cloud(2000, 5000))).toEqual([false, true]);
  });

  it('always draws with the camera inside', () => {
    expect(visible(cloud(1e-6, 5))).toEqual([true]);
  });

  it('keeps a faint cloud in front of a compact light, and only there', () => {
    const galaxy = { centreAbs: new THREE.Vector3(780_000, 0, 0), radiusPc: 2000 };
    const clouds = [cloud(1, 5000), cloud(1, 5000, 500)];
    expect([...new DimmingVisibility(clouds, () => [galaxy]).evaluate(ORIGIN, VIEW)])
      .toEqual([true, false]);
  });

  describe('clouds that only show together', () => {
    // Each bounds at 3.6 % against a 5 % step.
    const faint = 11;

    it('draws both where they share a sightline', () => {
      expect(visible(cloud(faint, 5000))).toEqual([false]);
      expect(visible(cloud(faint, 5000), cloud(faint, 5100))).toEqual([true, true]);
    });

    it('drops both where they stand apart on the sky', () => {
      expect(visible(cloud(faint, 5000), cloud(faint, 5000, 500))).toEqual([false, false]);
    });
  });
});
