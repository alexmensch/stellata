// See README.md#when-a-clouds-dimming-is-skipped.

import * as THREE from 'three';
import { ARCSEC_TO_RAD } from '../../../astro-core/astronomy-constants';
import { AV_PER_EZGR, AV_PER_NH_PC } from '../../../astro-core/baker-constants';
import { visibleStep } from '../../visible-step/visible-step-pure';
import type { Cloud } from '../cloud-loader';
import type { CloudBrick } from '../cloud-surfaces-loader';
import { ALPHA_CAP, TAU_PER_AV, cloudModelDensity } from './cloud-presence-pure';

const MODEL_RADIAL_STEPS = 256;

/** An absorption envelope, as far as its dimming is concerned. */
export interface DimmingVolume {
  /** Longest half-extent. */
  readonly radiusPc: number;
  /** A_V integrated over the volume, mag·pc². */
  readonly avAreaMagPc2: number;
}

export interface PlacedDimmingVolume extends DimmingVolume {
  readonly centreAbs: Readonly<THREE.Vector3>;
}

/** A source whose light can be packed tighter than the summation patch. */
export interface CompactLight {
  readonly centreAbs: Readonly<THREE.Vector3>;
  /** Everything it emits lies inside. */
  readonly radiusPc: number;
}

export interface DimmingView {
  /** CSS px. */
  readonly pxPerRadian: number;
  readonly omegaSummationArcsec2: number;
}

export type CloudDensityModel =
  Pick<Cloud, 'axes' | 'n0Cal' | 'rflatPc' | 'p' | 'uEnv'> & { readonly envelopeFadeStart: number };

export function brickAvAreaMagPc2(brick: CloudBrick): number {
  let sum = 0;
  const { data } = brick;
  for (let i = 0; i < data.length; i++) sum += data[i];
  return (sum / 255) * brick.densityMax * AV_PER_EZGR * brick.stepPc ** 3;
}

export function modelAvAreaMagPc2(
  { axes, n0Cal, rflatPc, p, uEnv, envelopeFadeStart }: CloudDensityModel,
): number {
  const du = uEnv / MODEL_RADIAL_STEPS;
  let sum = 0;
  for (let i = 0; i < MODEL_RADIAL_STEPS; i++) {
    const u = (i + 0.5) * du;
    sum += cloudModelDensity(u, axes[2], n0Cal, rflatPc, p, uEnv, envelopeFadeStart) * u * u * du;
  }
  return 4 * Math.PI * axes[0] * axes[1] * axes[2] * sum * AV_PER_NH_PC;
}

/** Fraction of an evenly spread background, never under-stated. */
export function maxDimming(
  { avAreaMagPc2, radiusPc }: DimmingVolume,
  distancePc: number,
  { omegaSummationArcsec2 }: DimmingView,
): number {
  const nearPc = distancePc - radiusPc;
  if (nearPc <= 0) return ALPHA_CAP;
  const patchAreaPc2 = omegaSummationArcsec2 * (ARCSEC_TO_RAD * nearPc) ** 2;
  return Math.min(ALPHA_CAP, (TAU_PER_AV * avAreaMagPc2) / patchAreaPc2);
}

/** Decides which volumes of one population can dim visibly, alone or
 *  together. */
export class DimmingVisibility {
  private readonly directions: THREE.Vector3[];
  private readonly angularRadii: Float64Array;
  private readonly dimmings: Float64Array;
  private readonly visible: boolean[];
  private readonly candidates: number[] = [];
  private readonly tmpLight = new THREE.Vector3();

  constructor(
    private readonly volumes: readonly PlacedDimmingVolume[],
    private readonly compactLights: () => readonly CompactLight[],
  ) {
    this.directions = volumes.map(() => new THREE.Vector3());
    this.angularRadii = new Float64Array(volumes.length);
    this.dimmings = new Float64Array(volumes.length);
    this.visible = volumes.map(() => true);
  }

  /** In the population's order; rewritten by the next call. */
  evaluate(cameraAbs: Readonly<THREE.Vector3>, view: DimmingView): readonly boolean[] {
    const patch = patchRadiusRad(view);
    this.candidates.length = 0;
    for (let i = 0; i < this.volumes.length; i++) {
      const volume = this.volumes[i];
      const direction = this.directions[i].subVectors(volume.centreAbs, cameraAbs);
      const distancePc = direction.length();
      this.dimmings[i] = maxDimming(volume, distancePc, view);
      this.angularRadii[i] = angularRadiusRad(volume.radiusPc, distancePc);
      this.visible[i] = isVisibleStep(this.dimmings[i], this.angularRadii[i] + patch, view);
      if (this.visible[i]) continue;
      direction.divideScalar(distancePc);
      this.candidates.push(i);
    }
    for (const i of this.candidates) this.visible[i] = this.isVisibleTogether(i, patch, view);
    for (const light of this.compactLights()) this.keepInFrontOf(light, cameraAbs, patch);
    return this.visible;
  }

  private keepInFrontOf(
    light: CompactLight, cameraAbs: Readonly<THREE.Vector3>, patch: number,
  ): void {
    const direction = this.tmpLight.subVectors(light.centreAbs, cameraAbs);
    const distancePc = direction.length();
    const lightRadius = angularRadiusRad(light.radiusPc, distancePc);
    direction.divideScalar(Math.max(distancePc, Number.MIN_VALUE));
    for (const i of this.candidates) {
      if (this.directions[i].distanceTo(direction) <= this.angularRadii[i] + lightRadius + patch) {
        this.visible[i] = true;
      }
    }
  }

  private isVisibleTogether(i: number, patch: number, view: DimmingView): boolean {
    let dimming = 0;
    let reach = 0;
    for (const j of this.candidates) {
      const touching = this.angularRadii[i] + this.angularRadii[j] + 2 * patch;
      const chord = this.directions[i].distanceTo(this.directions[j]);
      if (chord > touching) continue;
      dimming += this.dimmings[j];
      reach = Math.max(reach, 2 * Math.asin(Math.min(1, chord / 2)) + this.angularRadii[j]);
    }
    return isVisibleStep(dimming, reach + patch, view);
  }
}

function angularRadiusRad(radiusPc: number, distancePc: number): number {
  return distancePc > radiusPc ? Math.asin(radiusPc / distancePc) : Math.PI;
}

function patchRadiusRad({ omegaSummationArcsec2 }: DimmingView): number {
  return Math.sqrt(omegaSummationArcsec2 / Math.PI) * ARCSEC_TO_RAD;
}

function isVisibleStep(dimming: number, radiusRad: number, { pxPerRadian }: DimmingView): boolean {
  return dimming >= visibleStep(2 * radiusRad * pxPerRadian);
}
