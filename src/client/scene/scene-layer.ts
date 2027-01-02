// SceneLayer contract + registry: one registration per render layer drives
// the update / monochrome / recenter / dispose fan-outs, with each update
// gated on the layer's declared contribution. See README.md.

import type * as THREE from 'three';
import { fanOut } from '../util/fan-out';
import {
  CADENCE_REPORT_STILL,
  maxCadenceReport,
  type CadenceReport,
} from '../render-gate/cadence/clock-cadence-pure';
import type { FrameFrustum } from './contribution/frame-frustum';
import type { FrameExposure } from '../hdr/exposure/visibility/emitter-visibility-pure';

/** A camera and the floating-origin offset its position is relative to. */
export interface CameraPose {
  readonly camera: THREE.Camera;
  readonly worldOffset: Readonly<THREE.Vector3>;
}

/** Per-frame inputs shared by every layer, computed ONCE per frame by
 *  the integration shell. Layers keep their own visibility gates
 *  internally (including how they behave while a warp is in flight). */
export interface FrameCtx extends CameraPose {
  readonly camera: THREE.PerspectiveCamera;
  /** Camera distance from Sol in absolute ICRS pc (float64 sum). */
  readonly distFromSol: number;
  /** Model clock (Unix seconds) — Stellata.getT() snapshot. */
  readonly t: number;
  readonly warpActive: boolean;
  /** CSS pixels per radian at the live viewport / FOV — the plate scale
   *  every projected-size test divides through. */
  readonly pxPerRadian: number;
  /** The view planes in the renderer-local frame. Valid only after the
   *  frame's last camera write (the orbit lock); a read before that
   *  throws, so a frustum test belongs on layers registered below it. */
  readonly frustum: FrameFrustum;
  /** The frame's exposure state, for the `'brightness'` test — null in
   *  chart, where the seam is off. Carries the cut the LAST rendered
   *  frame was drawn with, because the fan-out runs before `measure()`
   *  folds this frame's; the share bound's lateness argument (/docs/science-hdr-pipeline.md#35-skipping-a-diffuse-emitter-the-display-cannot-show--the-share-bound) covers it, and a slew
   *  in flight invalidates every frame anyway. */
  readonly exposure: FrameExposure | null;
}

/** Inputs a `'clock'` layer's rate report reads. Built AFTER the per-frame
 *  fan-out, so every position it divides by is this frame's.
 *
 *  Deliberately has no pixel ratio and no threshold: layers report rates
 *  in CSS px per sim second and the gate converts once
 *  (`../render-gate/cadence/clock-cadence-pure.ts` `cadenceSimBudgetS`). A layer
 *  that could reach the device-pixel threshold itself would be a second
 *  place for it to drift. */
export interface CadenceCtx {
  readonly camera: THREE.PerspectiveCamera;
  /** The frame's own, `FrameCtx.frustum`. */
  readonly frustum: FrameFrustum;
  /** Monotonic rendered-frame counter. Several registry entries can draw
   *  views of ONE subsystem's content — a moon's orbit ring is centred on
   *  the moon's parent, the star cluster mirrors slots the binary walk
   *  wrote — and each must declare a rate rather than stay silent. They
   *  declare the rate of the subsystem whose content they are anchored to,
   *  and the field caches on this token so its walk runs once per frame
   *  however many entries ask (README.md#anchored-content-declares-its-anchors-rate). */
  readonly frameId: number;
  /** CSS pixels per radian at the live viewport / FOV — the plate scale
   *  that turns an angular rate into an on-screen one. */
  readonly pxPerRadian: number;
  /** Sim seconds since the last rendered frame; NaN before the first.
   *  The interval every difference in a report is taken over. */
  readonly simDtS: number;
  /** The camera's OWN velocity in the local frame, pc per sim second —
   *  the focal ride's applied delta over `simDtS`, zero when no ride
   *  moved the camera this frame.
   *
   *  Layers SUBTRACT it rather than bounding it. The ride translates the
   *  camera by exactly the focal's displacement over this interval, and a
   *  body differencing its own position over the same interval therefore
   *  cancels it exactly — which is why the ridden focal contributes only
   *  its own rotation, and why no ride-specific fudge factor exists
   *  (`../render-gate/README.md#the-focal-ride`). */
  readonly cameraVelPcPerSimS: Readonly<THREE.Vector3>;
}

/** How the passage of time changes what a layer draws.
 *
 *  REQUIRED on every layer, and a discriminated union rather than an
 *  optional hook, because the failure being prevented is **silence**: an
 *  omitted hook reads as "nothing I draw moves", and a layer that does
 *  move then freezes between the render gate's cadence frames — the worst
 *  failure mode arrived at by doing nothing. A new layer cannot compile
 *  without answering, and every answer is a claim reviewable on its own
 *  terms rather than an absence nobody can see.
 *
 *  Enforced by the type, not by a test: a test can only check the layers
 *  that exist when it is written. What `tests/cadence-layer-declarations.
 *  test.ts` adds is the count of `'realtime'` declarations, which is a
 *  property of the shipped registry and has to be scanned for. */
export type LayerTimeBehaviour =
  /** Nothing this layer draws changes as either clock advances. It still
   *  repaints on an explicit `renderGate.invalidate(reason)` — this is a
   *  claim about TIME, not about being immutable. */
  | { readonly kind: 'static' }
  /** Content changes as SIM time advances. `rate` reports how fast, per
   *  sim second, for what the layer is drawing RIGHT NOW — see
   *  `CadenceReport`. */
  | { readonly kind: 'clock'; rate(ctx: CadenceCtx): CadenceReport }
  /** Animates on WALL-CLOCK time, so it needs real frames even with the
   *  sim clock paused — which no sim-time rate can express.
   *
   *  **This kind defeats idling for as long as `needsFrames` is true**, so
   *  it is a last resort and the predicate must be as narrow as the layer
   *  can make it. Prefer converging over a count of RENDERED FRAMES
   *  instead: an N-frame blend looks the same at 60 Hz and at one frame
   *  per 30 s, and declares `'static'`.
   *
   *  The predicate is evaluated ABOVE the gate, on every tick, so a layer
   *  that starts needing wall-clock frames gets them on the next tick
   *  rather than after one cap — and gets them at all with the clock
   *  paused, which fires no cadence frame to be read on.
   *
   *  There are ZERO users, and `tests/cadence-layer-declarations.test.ts`
   *  pins that at zero. */
  | { readonly kind: 'realtime'; needsFrames(ctx: FrameCtx): boolean };

/** Why a gated layer cannot put a display-visible pixel on screen this
 *  frame (/docs/render-rules.md#2-contribution-gated-liveness): its bounding volume is outside the
 *  view, its projected extent is too small to show anything, its own
 *  authored opacity has faded to zero, or its brightest pixel encodes
 *  under half an 8-bit step at the live exposure. */
export type ContributionSkip = 'frustum' | 'legibility' | 'opacity' | 'brightness';

/** Whether what a layer draws can reach the display from this vantage.
 *
 *  REQUIRED, and a discriminated union for the same reason as
 *  `LayerTimeBehaviour`: an omitted hook would read as "always draws",
 *  which is the silent answer every layer gave before the contract.
 *
 *  A `'gated'` layer's `skip` runs BEFORE its `update`, and on a skip the
 *  registry calls neither `update` nor lets the draw happen — the layer
 *  hides its own groups in `setContributing(false)`, which the registry
 *  calls on the transition only. That hook MUST also reset every
 *  dirty-track sentinel the layer holds (`/docs/authoring-patterns.md#sentinel-init-for-dirty-track`),
 * or the layer refuses to repaint when it returns. */
export type LayerContribution =
  | { readonly kind: 'always' }
  | {
    readonly kind: 'gated';
    skip(ctx: FrameCtx): ContributionSkip | null;
    setContributing(on: boolean): void;
  };

/** Count of layers per contribution kind plus, for the gated ones, how
 *  many are skipping right now and why — the audit surface beside
 *  `behaviourCensus`. */
export interface ContributionCensus {
  always: number;
  gated: number;
  skipped: Record<ContributionSkip, number>;
}

/** One scene layer's per-frame + lifecycle hooks. Every hook except
 *  `dispose`, `timeBehaviour` and `contribution` is optional — a layer
 *  registers only the fan-outs it participates in, and registration
 *  guarantees inclusion in each. */
export interface SceneLayer {
  /** Required. See `LayerTimeBehaviour` — omitting it is the bug the
   *  union exists to make impossible. */
  readonly timeBehaviour: LayerTimeBehaviour;
  /** Required. See `LayerContribution`. */
  readonly contribution: LayerContribution;
  update?(ctx: FrameCtx): void;
  setMonochrome?(on: boolean): void;
  /** Floating-origin recentre — layers holding local-frame positions
   *  re-derive them against the new origin. */
  recenter?(newOrigin: Readonly<THREE.Vector3>): void;
  dispose(): void;
}

/** The camera's absolute ICRS position this frame, into `out`, summed in
 *  float64. */
export function cameraAbsInto(
  ctx: CameraPose,
  out: THREE.Vector3,
): THREE.Vector3 {
  return out.copy(ctx.camera.position).add(ctx.worldOffset);
}

/** Per-frame update body shared by the warp-gated reference layers
 *  (galactic disc, constellation boundaries, LG wireframe): hidden
 *  during warp or when the declutter floor forbids, else distance-faded
 *  by the layer's own update. Null layer → no-op so a lazily-attached
 *  layer registers unconditionally. */
export function updateWarpGatedRefLayer(
  layer: {
    group: { visible: boolean };
    update: (worldOffset: Readonly<THREE.Vector3>, distFromSol: number) => void;
  } | null,
  ctx: FrameCtx,
  permitted: boolean,
): void {
  if (!layer) return;
  if (ctx.warpActive || !permitted) {
    layer.group.visible = false;
    return;
  }
  layer.update(ctx.worldOffset, ctx.distFromSol);
}

/** Ordered layer collection. update runs in registration order —
 *  register in draw-dependency order (continuously-ticking layers
 *  first, SVG projectors after the camera-matrix refresh they need). */
export class SceneLayerRegistry {
  private readonly layers: SceneLayer[] = [];
  /** Per-layer contribution state, parallel to `layers`. Seeded `true`
   *  so a layer's constructed visibility stands until its first skip. */
  private readonly contributing: boolean[] = [];
  private readonly skips: (ContributionSkip | null)[] = [];

  register(layer: SceneLayer): void {
    this.layers.push(layer);
    this.contributing.push(true);
    this.skips.push(null);
  }

  /** Each layer's `skip` test, then its `update` only if it draws this
   *  frame. `setContributing` fires on transitions alone, so a layer that
   *  stays skipped pays one predicate call per frame and nothing else. */
  updateAll(ctx: FrameCtx): void {
    fanOut('updateAll', this.layers.keys(), (i) => {
      const layer = this.layers[i];
      if (this.contributes(i, layer.contribution, ctx)) layer.update?.(ctx);
    });
  }

  private contributes(i: number, c: LayerContribution, ctx: FrameCtx): boolean {
    if (c.kind === 'always') return true;
    const skip = c.skip(ctx);
    this.skips[i] = skip;
    const on = skip === null;
    if (on !== this.contributing[i]) {
      this.contributing[i] = on;
      c.setContributing(on);
    }
    return on;
  }

  contributionCensus(): ContributionCensus {
    const out: ContributionCensus = {
      always: 0,
      gated: 0,
      skipped: { frustum: 0, legibility: 0, opacity: 0, brightness: 0 },
    };
    for (let i = 0; i < this.layers.length; i++) {
      out[this.layers[i].contribution.kind]++;
      const skip = this.skips[i];
      if (skip !== null) out.skipped[skip]++;
    }
    return out;
  }

  /** Channel-wise fastest report over every CONTRIBUTING `'clock'` layer —
   *  the frame's single rate, which the gate turns into one budget. Run
   *  AFTER `updateAll`, so each report reads the state its own update just
   *  wrote and this frame's skip verdicts are already in, and after the
   *  focal ride, so `ctx.cameraVelPcPerSimS` is this frame's.
   *
   *  A skipped layer is excluded rather than asked: its `update` did not
   *  run, so its rate would read the state of whichever frame it last
   *  drew — and content that cannot reach a pixel cannot move one
   *  (contribution/README.md#a-skipped-layer-reports-nothing).
   *
   *  A NaN rate cannot win: `maxCadenceReport` compares rather than
   *  calling `Math.max`, so a layer returning garbage cannot freeze the
   *  clock for every other layer. */
  cadenceReport(ctx: CadenceCtx): CadenceReport {
    let out = CADENCE_REPORT_STILL;
    for (let i = 0; i < this.layers.length; i++) {
      if (!this.contributing[i]) continue;
      const { timeBehaviour } = this.layers[i];
      if (timeBehaviour.kind !== 'clock') continue;
      out = maxCadenceReport(out, timeBehaviour.rate(ctx));
    }
    return out;
  }

  /** Whether any contributing `'realtime'` layer needs wall-clock frames
   *  right now. True defeats idling entirely, which is why the kind is a
   *  last resort and this is worth reading in the render watcher.
   *
   *  Evaluated ABOVE the gate — see `LayerTimeBehaviour` — so unlike
   *  `cadenceReport` it reads the skip verdicts of the last rendered
   *  frame, not this tick's. A skipped layer is excluded on the same
   *  ground, which is safe only while every admissible reason answers for
   *  its own wake: the geometric three are functions of camera pose, which
   *  renders by itself, and `'brightness'` is not — every input to it
   *  changes only on a rendered frame instead. A fifth reason owes that
   *  argument before it may be declared (contribution/README.md#a-skipped-layer-reports-nothing).
   * */
  realtimeFramesNeeded(ctx: FrameCtx): boolean {
    for (let i = 0; i < this.layers.length; i++) {
      if (!this.contributing[i]) continue;
      const { timeBehaviour } = this.layers[i];
      if (timeBehaviour.kind === 'realtime' && timeBehaviour.needsFrames(ctx)) return true;
    }
    return false;
  }

  /** Count of layers per declared behaviour — the audit surface. A rising
   *  `realtime` count is a regression whatever else is green. */
  behaviourCensus(): Record<LayerTimeBehaviour['kind'], number> {
    const out = { static: 0, clock: 0, realtime: 0 };
    for (const layer of this.layers) out[layer.timeBehaviour.kind]++;
    return out;
  }

  setMonochromeAll(on: boolean): void {
    fanOut('setMonochromeAll', this.layers, (layer) => layer.setMonochrome?.(on));
  }

  recenterAll(newOrigin: Readonly<THREE.Vector3>): void {
    fanOut('recenterAll', this.layers, (layer) => layer.recenter?.(newOrigin));
  }

  disposeAll(): void {
    fanOut('disposeAll', this.layers, (layer) => layer.dispose());
    this.contributing.fill(true);
    this.skips.fill(null);
  }
}
