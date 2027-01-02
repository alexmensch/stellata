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
import type { CadenceCtx } from '../../scene/scene-layer';
import { visibleSteps } from '../../visible-step/visible-step-pure';
import {
  activePulsationAmp, earlierClock, effectivePeriodDays, pulsationPhase, type PulsationClock,
} from './pulsation-phase-pure';
import { canOutpaceCap, pulsationFluxChange, pulsationFluxRate } from './pulsation-rate-pure';

export interface PulsationCadenceDeps {
  readonly catalog: Pick<Catalog, 'periodDays' | 'amplitudeMag' | 'drawnPhaseAtJ2000'>;
  /** The shader's `iSuppressPulsation`, written for a window before it is absorbed. */
  readonly suppressPulsation: Float32Array;
  readonly localPositionInto: (idx: number, out: THREE.Vector3) => THREE.Vector3;
  readonly radiusPc: (idx: number) => number;
  /** The width the star is drawn at in CSS px; null when it puts nothing on screen. */
  readonly drawnWidthPx: (idx: number) => number | null;
  readonly clock: PulsationClock;
}

export class PulsationCadence {
  private readonly fast: number[] = [];
  private readonly sphere = new THREE.Sphere();
  private readonly lastClock = new THREE.Vector4();

  constructor(private readonly deps: PulsationCadenceDeps) {}

  absorb(first: number, end: number): void {
    const { catalog, suppressPulsation } = this.deps;
    for (let i = first; i < end; i++) {
      if (canOutpaceCap(activePulsationAmp(catalog, i, suppressPulsation), catalog.periodDays[i])) this.fast.push(i);
    }
  }

  report(ctx: CadenceCtx): CadenceReport {
    if (this.fast.length === 0) return CADENCE_REPORT_STILL;
    const { catalog, clock } = this.deps;
    const last = Number.isFinite(ctx.simDtS)
      ? earlierClock(clock, ctx.simDtS / SECONDS_PER_DAY, this.lastClock)
      : null;
    let brightnessStepsPerSimS = 0;
    let observedBrightnessSteps = 0;
    for (const i of this.fast) {
      this.deps.localPositionInto(i, this.sphere.center);
      this.sphere.radius = this.deps.radiusPc(i);
      if (!ctx.frustum.intersectsSphere(this.sphere)) continue;
      const widthPx = this.deps.drawnWidthPx(i);
      if (widthPx === null) continue;
      const amp = catalog.amplitudeMag[i];
      const period = catalog.periodDays[i];
      const atJ2000 = catalog.drawnPhaseAtJ2000[i];
      const phase = pulsationPhase(clock, period, atJ2000);
      brightnessStepsPerSimS = fasterRate(
        brightnessStepsPerSimS, visibleSteps(pulsationFluxRate(amp, effectivePeriodDays(clock, period), phase), widthPx));
      if (last !== null) {
        observedBrightnessSteps = fasterRate(
          observedBrightnessSteps, visibleSteps(pulsationFluxChange(amp, pulsationPhase(last, period, atJ2000), phase), widthPx));
      }
    }
    return { ...CADENCE_REPORT_STILL, brightnessStepsPerSimS, observedBrightnessSteps };
  }
}
