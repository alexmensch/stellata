// PulsationCadence — the pulsating stars' half of the star layer's rate
// report. See README.md#the-redraw-rate.

import * as THREE from 'three';
import { SECONDS_PER_DAY } from '../../../astro-core/astronomy-constants';
import type { Catalog } from '../../loaders/catalog-loader';
import {
  CADENCE_REPORT_STILL,
  fasterRate,
  type CadenceReport,
} from '../../render-gate/cadence/clock-cadence-pure';
import { FrameFrustum } from '../../scene/contribution/frame-frustum';
import type { CadenceCtx } from '../../scene/scene-layer';
import { visibleSteps } from '../../visible-step/visible-step-pure';
import { canOutpaceCap, pulsationFluxChange, pulsationFluxRate } from './pulsation-rate-pure';

export interface PulsationCadenceDeps {
  readonly catalog: Pick<Catalog, 'periodDays' | 'amplitudeMag'>;
  /** The shader's `iSuppressPulsation`, written for a window before it is absorbed. */
  readonly suppressPulsation: Float32Array;
  readonly localPositionInto: (idx: number, out: THREE.Vector3) => THREE.Vector3;
  readonly radiusPc: (idx: number) => number;
  /** The width the star is drawn at in CSS px; null when it puts nothing on screen. */
  readonly drawnWidthPx: (idx: number) => number | null;
  readonly modelDays: () => number;
}

export class PulsationCadence {
  private readonly fast: number[] = [];
  private readonly frustum = new FrameFrustum();
  private readonly sphere = new THREE.Sphere();

  constructor(private readonly deps: PulsationCadenceDeps) {}

  absorb(first: number, end: number): void {
    const { catalog, suppressPulsation } = this.deps;
    for (let i = first; i < end; i++) {
      if (suppressPulsation[i] < 0.5 && canOutpaceCap(catalog.amplitudeMag[i], catalog.periodDays[i])) {
        this.fast.push(i);
      }
    }
  }

  report(ctx: CadenceCtx): CadenceReport {
    if (this.fast.length === 0) return CADENCE_REPORT_STILL;
    const { catalog, modelDays } = this.deps;
    const now = modelDays();
    const stepDays = ctx.simDtS / SECONDS_PER_DAY;
    this.frustum.refresh(ctx.camera);
    let brightnessStepsPerSimS = 0;
    let observedBrightnessSteps = 0;
    for (const i of this.fast) {
      this.deps.localPositionInto(i, this.sphere.center);
      this.sphere.radius = this.deps.radiusPc(i);
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      const widthPx = this.deps.drawnWidthPx(i);
      if (widthPx === null) continue;
      const amp = catalog.amplitudeMag[i];
      const period = catalog.periodDays[i];
      brightnessStepsPerSimS = fasterRate(
        brightnessStepsPerSimS, visibleSteps(pulsationFluxRate(amp, period, now), widthPx));
      if (Number.isFinite(stepDays)) {
        observedBrightnessSteps = fasterRate(
          observedBrightnessSteps, visibleSteps(pulsationFluxChange(amp, period, now - stepDays, now), widthPx));
      }
    }
    return { ...CADENCE_REPORT_STILL, brightnessStepsPerSimS, observedBrightnessSteps };
  }
}
