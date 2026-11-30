// Both focal rides — see README.md.

import * as THREE from 'three';
import type { CadenceReport } from '../../../render-gate/cadence/clock-cadence-pure';
import type { CadenceCtx, SceneLayer } from '../../../scene/scene-layer';
import type { ObserveTransition } from '../../observe/observe-transition';
import type { WalkedPositions } from '../../../binaries/binaries-attachment';
import type { FocusController } from '../focus-controller';
import { KIND_TRAITS, type FocusableProviders } from '../focus-target';
import { focalRideStep } from './focal-ride-pure';

export interface FocalRidesDeps {
  cameraPosition: THREE.Vector3;
  orbitTarget: THREE.Vector3;
  focus: Pick<FocusController,
    'getFocusedStar' | 'getFocusedTarget' | 'getCameraMode' | 'translateFocusFrame'>;
  observe: Pick<ObserveTransition, 'translateFocusFrame'>;
  focusables: FocusableProviders;
  starLocalPositionInto: (idx: number, out: THREE.Vector3) => THREE.Vector3;
  warpActive: () => boolean;
  rebasePose: (delta: Readonly<THREE.Vector3>) => void;
  noteRideStep: (delta: Readonly<THREE.Vector3>) => void;
  planetRate: (cc: CadenceCtx) => CadenceReport;
  onFocus: (handler: () => void) => () => void;
}

export class FocalRides {
  readonly movingEntry: SceneLayer;

  private readonly focalLive = new THREE.Vector3();
  private readonly lastAppliedPos = new THREE.Vector3();
  private readonly rideDelta = new THREE.Vector3();
  private readonly rideLive = new THREE.Vector3();
  private rideFocalIdx: number | null = null;

  private readonly movingLast = new THREE.Vector3();
  private readonly movingLive = new THREE.Vector3();
  private readonly movingDelta = new THREE.Vector3();
  private movingIdx: number | null = null;

  private readonly offFocus: () => void;

  constructor(private readonly deps: FocalRidesDeps) {
    this.movingEntry = {
      timeBehaviour: { kind: 'clock', rate: deps.planetRate },
      contribution: { kind: 'always' },
      update: () => this.rideMovingFocal(),
      dispose: () => this.dispose(),
    };
    this.offFocus = deps.onFocus(() => this.reseedMoving());
  }

  rideBinaryFocal(walkedPositions: WalkedPositions): void {
    const d = this.deps;
    const focal = d.focus.getFocusedStar();
    const walked = focal !== null && walkedPositions.into(focal, this.focalLive);
    if (!walked) this.focalLive.set(0, 0, 0);

    const live = focal !== null
      ? d.starLocalPositionInto(focal, this.rideLive)
      : this.rideLive.set(0, 0, 0);
    const step = focalRideStep({
      focal,
      rideFocalIdx: this.rideFocalIdx,
      warpActive: d.warpActive(),
      focalPos: this.focalLive,
      lastAppliedPos: this.lastAppliedPos,
      liveLocal: live,
      target: d.orbitTarget,
      cameraPosition: d.cameraPosition,
      observeMode: d.focus.getCameraMode() === 'observe',
    });
    this.rideFocalIdx = step.rideFocalIdx;
    this.lastAppliedPos.set(step.px, step.py, step.pz);
    this.rideDelta.set(step.dx, step.dy, step.dz);
    this.applyRideDelta(this.rideDelta, step.steady);
  }

  /** Owed after a policy recentre only — README.md#files. */
  reseedMoving(): void {
    this.movingIdx = null;
  }

  followEpochStep(delta: Readonly<THREE.Vector3>): void {
    if (!this.deps.warpActive()) this.translatePose(delta);
  }

  private dispose(): void {
    this.offFocus();
    this.focalLive.set(0, 0, 0);
    this.lastAppliedPos.set(0, 0, 0);
    this.rideFocalIdx = null;
    this.movingLast.set(0, 0, 0);
    this.movingIdx = null;
  }

  private rideMovingFocal(): void {
    const d = this.deps;
    const focused = d.focus.getFocusedTarget();
    if (focused === null || !KIND_TRAITS[focused.kind].moving) {
      this.movingIdx = null;
      return;
    }
    const idx = focused.idx;
    const live = this.movingLive;
    if (!d.focusables[focused.kind].localPositionInto(idx, live)) {
      this.movingIdx = null;
      return;
    }
    const step = focalRideStep({
      focal: idx,
      rideFocalIdx: this.movingIdx,
      warpActive: d.warpActive(),
      focalPos: live,
      lastAppliedPos: this.movingLast,
      liveLocal: live,
      target: d.orbitTarget,
      cameraPosition: d.cameraPosition,
      observeMode: d.focus.getCameraMode() === 'observe',
    });
    this.movingIdx = step.rideFocalIdx;
    this.movingLast.set(step.px, step.py, step.pz);
    this.movingDelta.set(step.dx, step.dy, step.dz);
    this.applyRideDelta(this.movingDelta, step.steady);
  }

  private applyRideDelta(delta: Readonly<THREE.Vector3>, steady: boolean): void {
    this.translatePose(delta);
    if (steady) this.deps.noteRideStep(delta);
  }

  /** A delta that reaches the camera without reaching `rebasePose` reads as
   *  a fresh camera move on the next tick; below the gate that pins it open
   *  (../../../render-gate/README.md#the-focal-ride). */
  private translatePose(delta: Readonly<THREE.Vector3>): void {
    if (delta.lengthSq() === 0) return;
    const d = this.deps;
    d.cameraPosition.add(delta);
    d.orbitTarget.add(delta);
    d.focus.translateFocusFrame(delta);
    d.observe.translateFocusFrame(delta);
    d.rebasePose(delta);
  }
}
