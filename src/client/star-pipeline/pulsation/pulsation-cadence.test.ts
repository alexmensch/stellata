import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CADENCE_REPORT_STILL, cadenceSimBudgetS } from '../../render-gate/cadence/clock-cadence-pure';
import { makeCadenceCtx } from '../../scene/frame-ctx-mock';
import { PulsationCadence } from './pulsation-cadence';
import { setPulsationClock } from './pulsation-phase-pure';

const PERIOD = 0.00868;
const AHEAD = new THREE.Vector3(0, 0, -10);
const BEHIND = new THREE.Vector3(0, 0, 10);

function rig(over: { widthPx?: number | null; at?: THREE.Vector3; suppress?: number; modelDays?: number } = {}) {
  const cadence = new PulsationCadence({
    // Gam Equ's shape in slot 0, an RR Lyrae in slot 1.
    catalog: {
      periodDays: Float32Array.of(PERIOD, 0.567),
      amplitudeMag: Float32Array.of(0.19, 1.06),
      drawnPhaseAtJ2000: new Float32Array(2),
    },
    suppressPulsation: Float32Array.of(over.suppress ?? 0, 0),
    localPositionInto: (_, out) => out.copy(over.at ?? AHEAD),
    radiusPc: () => 1e-7,
    drawnWidthPx: () => (over.widthPx === undefined ? 400 : over.widthPx),
    clock: setPulsationClock(new THREE.Vector4(), over.modelDays ?? PERIOD / 4, 1 / 86400),
  });
  cadence.absorb(0, 2);
  return cadence;
}

const ctx = (simDtS = 1) => makeCadenceCtx(new THREE.PerspectiveCamera(50, 16 / 9, 1e-6, 1e6), { simDtS });
const budget = (c: PulsationCadence) => cadenceSimBudgetS(c.report(ctx()), 2);

describe('PulsationCadence', () => {
  it('a fast pulsator filling the view asks for a frame well inside the cap', () => {
    expect(budget(rig())).toBeCloseTo(13.64, 2);
  });

  it('the same star as a dot changes by nothing a viewer could see', () => {
    expect(budget(rig({ widthPx: 10 }))).toBe(30);
  });

  it('off screen, undrawn or suppressed, it reports nothing', () => {
    expect(rig({ at: BEHIND }).report(ctx())).toEqual(CADENCE_REPORT_STILL);
    expect(rig({ widthPx: null }).report(ctx())).toEqual(CADENCE_REPORT_STILL);
    expect(rig({ suppress: 1 }).report(ctx())).toEqual(CADENCE_REPORT_STILL);
  });

  it('the slope is this moment\'s, not the cycle\'s steepest', () => {
    expect(rig({ modelDays: PERIOD }).report(ctx()).brightnessStepsPerSimS).toBeCloseTo(0, 6);
  });

  it('measures the change since the last frame apart from the slope', () => {
    const { brightnessStepsPerSimS, observedBrightnessSteps } = rig().report(ctx(10));
    expect(observedBrightnessSteps / 10 / brightnessStepsPerSimS).toBeCloseTo(1, 1);
    expect(rig().report(ctx(Number.NaN)).observedBrightnessSteps).toBe(0);
  });
});
