import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { angularToPx } from '../../camera/controls/star-geometry';
import { DEFAULT_FILTER, starPxSizes } from '../../filters/filter-state';
import { buildSharedUniforms, NO_INSTANCE } from '../../frame/shared-uniforms';
import { ExposureController } from '../../hdr/exposure/exposure-controller';
import { makeHdrEmitterUniforms } from '../../hdr/hdr-emitter-uniforms';
import { clockModelDays } from '../../star-pipeline/pulsation/pulsation-phase-pure';
import { tToJdUt, VirtualClock } from '../../solar-system/time/time';
import { buildSharedUniformNodes } from '../../webgpu/tsl/shared-uniform-nodes';
import { J2000_JD } from '../../../astro-core/astronomy-constants';
import type { FrameCtx, SceneLayer } from '../scene-layer';
import {
  CAMERA_DERIVED_SLOTS, FRAME_DERIVED_SLOTS, type FrameDerivedSlot, type FrameDerivedSources,
} from './frame-derived-slots';
import { FrameLoop, GPU_FRAMES_IN_FLIGHT, type FrameLoopDeps } from './frame-loop';

interface Knobs {
  render: boolean;
  animating: boolean;
  realtime: boolean;
  epochStep: boolean;
  recentred: boolean;
  pinnedStar: number | null;
  epochFollowedStar: number | null;
}

const FIXED_CLOCK = {
  getT: () => 946_728_000, getRate: () => 86_400, inFrame: <T>(fn: () => T): T => fn(),
};

function harness(
  overrides: Partial<Knobs> = {},
  clock: FrameLoopDeps['clock'] = FIXED_CLOCK,
  wire: (deps: FrameLoopDeps) => void = () => {},
) {
  const knobs: Knobs = {
    render: true, animating: false, realtime: false, epochStep: false,
    recentred: false, pinnedStar: null, epochFollowedStar: 7, ...overrides,
  };
  const log: string[] = [];
  const note = (name: string) => () => { log.push(name); };
  const camera = new THREE.PerspectiveCamera(50, 1, 1e-6, 1e6);
  camera.position.set(1, 2, 2);
  const worldOffset = new THREE.Vector3(3, 4, 12);
  const scene = new THREE.Scene();
  const uniforms = {
    uCameraPos: { value: new THREE.Vector3() },
    uPinFocusToCenter: { value: 99 },
    uPulsationClock: { value: new THREE.Vector4() },
    uPixelRatio: { value: 2 },
  };
  const gateInputs: { continuous: boolean; cadenceDue: boolean }[] = [];
  const ctxs: FrameCtx[] = [];
  const reads: Record<string, number> = {};
  const renderer = { render: note('render') };
  const workDone: (() => void)[] = [];
  const submittedWorkDone = () => new Promise<void>((resolve) => { workDone.push(resolve); });
  const deps = {
    scene,
    camera,
    orbitTarget: new THREE.Vector3(),
    webgpu: {
      renderer, timestampsAvailable: false, syncUniformNodes: note('syncUniformNodes'), submittedWorkDone,
      startTimestampFrame: note('startTimestampFrame'),
    },
    hdr: { bind: note('hdr.bind'), resolve: note('hdr.resolve') },
    uniforms,
    clock,
    origin: {
      worldOffset,
      tick: () => { log.push('origin.tick'); return knobs.recentred; },
    },
    starFrame: {
      advanceEpochTo: (t: number, _focal: number | null, out: THREE.Vector3) => {
        log.push('advanceEpochTo');
        reads.epoch = t;
        if (knobs.epochStep) out.set(0.5, 0, 0);
        return knobs.epochStep;
      },
      flushLocalPositions: note('flushLocalPositions'),
      syncPhysSizeWindow: note('syncPhysSizeWindow'),
    },
    focalRides: {
      reseedMoving: note('reseedMoving'),
      followEpochStep: (d: Readonly<THREE.Vector3>) => { log.push(`followEpochStep:${d.x}`); },
    },
    cameraStep: { advance: () => { log.push('cameraStep'); return knobs.animating; } },
    focus: {
      epochFollowedStar: () => knobs.epochFollowedStar,
      pinnedStar: () => knobs.pinnedStar,
    },
    warp: { isActive: () => true },
    layers: {
      realtimeFramesNeeded: () => { log.push('realtime?'); return knobs.realtime; },
      updateAll: (ctx: FrameCtx) => {
        log.push('updateAll');
        ctxs.push({ ...ctx });
        reads.layer = clock.getT();
      },
    },
    cadence: {
      isDue: () => false,
      refresh: note('cadence.refresh'),
    },
    renderGate: {
      tick: (_c: unknown, _t: unknown, _w: unknown, inputs: { continuous: boolean; cadenceDue: boolean }) => {
        log.push('gate');
        gateInputs.push(inputs);
        return knobs.render;
      },
      invalidate: (reason: string) => { log.push(`invalidate:${reason}`); },
      lastFrameWasCadenceScheduled: false,
    },
    occluders: { beginFrame: note('occluders.beginFrame') },
    extinction: { update: note('extinction.update'), refreshPositions: note('extinction.refreshPositions') },
    exposureFrame: {
      frameExposure: () => null,
      measure: () => { log.push('measure'); return false; },
      reduce: note('reduce'),
    },
    starPipeline: { update: note('starPipeline.update') },
    localDepthPass: { render: note('localDepth.render') },
    pxPerRadian: () => 1234,
    emitFrame: () => { log.push('emitFrame'); reads.frameEvent = clock.getT(); },
  } as unknown as FrameLoopDeps;
  wire(deps);
  const loop = new FrameLoop(deps);
  return { loop, log, knobs, uniforms, gateInputs, ctxs, scene, deps, reads, workDone };
}

let scheduled: FrameRequestCallback[] = [];

beforeEach(() => {
  scheduled = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    scheduled.push(cb);
    return scheduled.length;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function runNext(): void {
  const cb = scheduled.shift();
  if (!cb) throw new Error('no frame scheduled');
  cb(0);
}

describe('FrameLoop tick', () => {
  it('runs a rendered tick in the documented order and schedules the next', () => {
    const { loop, log } = harness();
    loop.start();
    expect(log).toEqual([
      'advanceEpochTo', 'origin.tick', 'flushLocalPositions', 'cameraStep', 'realtime?', 'gate',
      'startTimestampFrame', 'occluders.beginFrame', 'updateAll', 'extinction.update', 'cadence.refresh', 'measure',
      'hdr.bind', 'syncPhysSizeWindow', 'syncUniformNodes', 'starPipeline.update', 'render',
      'localDepth.render', 'hdr.resolve', 'reduce', 'emitFrame',
    ]);
    expect(scheduled).toHaveLength(1);
  });

  it('a refused tick stops at the gate and still schedules the next', () => {
    const { loop, log } = harness({ render: false });
    loop.start();
    expect(log).toEqual([
      'advanceEpochTo', 'origin.tick', 'flushLocalPositions', 'cameraStep', 'realtime?', 'gate',
    ]);
    expect(scheduled).toHaveLength(1);
  });

  it.each([
    [false, false, false],
    [true, false, true],
    [false, true, true],
  ])('animating %s, realtime %s → continuous %s', (animating, realtime, continuous) => {
    const { loop, gateInputs } = harness({ animating, realtime });
    loop.start();
    expect(gateInputs[0].continuous).toBe(continuous);
    expect(loop.realtimeFramesNeeded).toBe(realtime);
  });

  it('builds the frame context before the gate, with Sol distance summed across the origin', () => {
    const { loop, ctxs } = harness();
    loop.start();
    expect(ctxs[0]).toMatchObject({
      distFromSol: Math.hypot(4, 6, 14),
      t: 946_728_000,
      warpActive: true,
      pxPerRadian: 1234,
      exposure: null,
    });
  });

  it('writes the per-frame uniforms', () => {
    const { loop, uniforms } = harness({ pinnedStar: 7 });
    loop.start();
    expect(uniforms.uPinFocusToCenter.value).toBe(7);
    expect(clockModelDays(uniforms.uPulsationClock.value)).toBeCloseTo(0, 6);
    expect(uniforms.uPulsationClock.value.z).toBe(4);
  });

  it('writes the disabled pin sentinel when the pin is not engaged', () => {
    const { loop, uniforms } = harness({ pinnedStar: null });
    loop.start();
    expect(uniforms.uPinFocusToCenter.value).toBe(NO_INSTANCE);
  });

  it('an epoch step invalidates, refreshes extinction and hands the follow its delta', () => {
    const { loop, log } = harness({ epochStep: true, render: false });
    loop.start();
    expect(log.slice(0, 4)).toEqual([
      'advanceEpochTo', 'invalidate:epoch-bucket', 'extinction.refreshPositions', 'followEpochStep:0.5',
    ]);
  });

  it('a recentre reseeds the moving-focal ride', () => {
    const { loop, log } = harness({ recentred: true, render: false });
    loop.start();
    expect(log).toContain('reseedMoving');
  });
});

describe('FrameLoop — one sim instant per tick', () => {
  const T0 = 946_728_000;
  // A millisecond of wall time between reads is ~50 sim days at this rate.
  function steppingClock(): VirtualClock {
    let wall = 1_000;
    const clock = new VirtualClock(() => (wall += 1e-3));
    clock.setRate(2 ** 32);
    clock.setTimeAbsolute(T0);
    return clock;
  }

  it('the epoch step, FrameCtx.t, the pulsation clock and every reader in the tick agree', () => {
    const clock = steppingClock();
    const { loop, ctxs, uniforms, reads } = harness({}, clock);
    loop.start();
    const t = ctxs[0].t;
    expect(reads).toEqual({ epoch: t, layer: t, frameEvent: t });
    expect(clockModelDays(uniforms.uPulsationClock.value)).toBe(tToJdUt(t) - J2000_JD);
  });

  it('releases the clock after a rendered tick and after a refused one', () => {
    for (const render of [true, false]) {
      const clock = steppingClock();
      const { loop, reads } = harness({ render }, clock);
      loop.start();
      expect(clock.getT()).toBeGreaterThan(reads.epoch);
    }
  });
});

describe('FrameLoop GLSL residents check', () => {
  it('reports a raw ShaderMaterial on the first rendered frame only', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { loop, scene } = harness();
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial()));
    loop.start();
    runNext();
    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe('FrameLoop lastCameraWriteEntry', () => {
  it('runs the write, then leaves the frustum valid and the camera uniform current for the readers below', () => {
    const { loop, deps, uniforms } = harness();
    const entry = loop.lastCameraWriteEntry(() => { deps.camera.position.set(9, 9, 9); });
    let validBefore = true;
    let validAfter = false;
    (deps.layers as { updateAll: (ctx: FrameCtx) => void }).updateAll = (ctx) => {
      validBefore = ctx.frustum.isValid;
      entry.update!(ctx);
      validAfter = ctx.frustum.isValid;
    };
    loop.start();
    expect(validBefore).toBe(false);
    expect(validAfter).toBe(true);
    expect(deps.camera.position.toArray()).toEqual([9, 9, 9]);
    expect(uniforms.uCameraPos.value.toArray()).toEqual([9, 9, 9]);
  });
});

describe('FrameLoop — every camera- and exposure-derived slot equals its source where the frame reads it', () => {
  const DERIVED = Object.keys(FRAME_DERIVED_SLOTS) as FrameDerivedSlot[];
  type SlotValue = number | THREE.Vector3;
  const VIEWPORT_H = 900;

  const sameValue = (a: SlotValue, b: SlotValue) =>
    typeof a === 'number' ? Object.is(a, b) : a.equals(b as THREE.Vector3);

  function derivedHarness() {
    let lock: SceneLayer | undefined;
    let exposure!: ExposureController;
    const stale: string[] = [];
    const h = harness({}, FIXED_CLOCK, (deps) => {
      const shared = buildSharedUniforms({
        pixelRatio: 2, fovYRad: THREE.MathUtils.degToRad(deps.camera.fov), viewportW: 1600, viewportH: VIEWPORT_H,
        hdr: makeHdrEmitterUniforms(),
      });
      const registry = buildSharedUniformNodes(shared);
      exposure = new ExposureController({ uniforms: shared, onChange: () => {} }, DEFAULT_FILTER.instrument);
      let physSizeWindowPc = 0.25;
      const sources: FrameDerivedSources = {
        camera: deps.camera,
        exposure,
        filters: { starPxSizes: () => starPxSizes(DEFAULT_FILTER.instrument, deps.camera.fov, VIEWPORT_H) },
        pxPerRadian: () => angularToPx(VIEWPORT_H, THREE.MathUtils.degToRad(deps.camera.fov)),
        starFrame: { physSizeWindowPc: () => physSizeWindowPc },
      };
      const sourceOf = (k: FrameDerivedSlot): SlotValue => FRAME_DERIVED_SLOTS[k](sources, shared);
      for (const k of Object.keys(CAMERA_DERIVED_SLOTS) as (keyof typeof CAMERA_DERIVED_SLOTS)[]) {
        const slot = shared[k] as { value: SlotValue };
        const want = sourceOf(k);
        if (typeof want === 'number') slot.value = want;
        else (slot.value as THREE.Vector3).copy(want);
      }
      const checkAt = (step: string) => () => {
        for (const k of DERIVED) {
          if (!sameValue(registry.nodes[k].value as SlotValue, sourceOf(k))) stale.push(`${k} at ${step}`);
        }
      };

      deps.uniforms = shared;
      deps.webgpu.syncUniformNodes = () => registry.sync();
      deps.cameraStep.advance = () => {
        deps.camera.position.x += 1;
        physSizeWindowPc *= 2;
        return false;
      };
      deps.starFrame.syncPhysSizeWindow = () => { shared.uPhysSizeWindowPc.value = physSizeWindowPc; };
      deps.layers.updateAll = (ctx) => { lock!.update!(ctx); };
      deps.exposureFrame.measure = () => { exposure.setAdaptation(exposure.getAdaptationDm() - 0.5); return false; };
      deps.starPipeline.update = checkAt('compaction');
      (deps.webgpu.renderer as unknown as { render: () => void }).render = checkAt('draw');
    });
    lock = h.loop.lastCameraWriteEntry(() => { h.deps.camera.position.y += 1; });
    return { ...h, exposure, stale };
  }

  it('after the tick moves the camera, the exposure and the size window', () => {
    const { loop, deps, exposure, stale } = derivedHarness();
    const before = deps.camera.position.clone();
    const exposureBefore = exposure.getExposure();
    loop.start();
    expect(deps.camera.position.toArray()).toEqual([before.x + 1, before.y + 1, before.z]);
    expect(exposure.getExposure()).not.toBe(exposureBefore);
    expect(stale).toEqual([]);
  });
});

describe('FrameLoop dispose', () => {
  it('stops the loop, clears the realtime verdict and invalidates the frustum', () => {
    const { loop, log, deps } = harness({ realtime: true });
    const entry = loop.lastCameraWriteEntry(() => {});
    let ctx: FrameCtx | null = null;
    (deps.layers as { updateAll: (c: FrameCtx) => void }).updateAll = (c) => {
      ctx = c;
      entry.update!(c);
    };
    loop.start();
    loop.dispose();
    expect(loop.realtimeFramesNeeded).toBe(false);
    expect(ctx!.frustum.isValid).toBe(false);
    log.length = 0;
    runNext();
    expect(log).toEqual([]);
    expect(scheduled).toHaveLength(0);
  });

  it('a GPU-paced tick waiting on the GPU when disposed renders nothing', async () => {
    const { loop, log, workDone } = harness();
    loop.setPacing('gpu');
    loop.start();
    await flushMicrotasks();
    loop.dispose();
    log.length = 0;
    workDone.forEach((resolve) => resolve());
    await flushMicrotasks();
    expect(log).toEqual([]);
  });
});

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

function renders(log: readonly string[]): number {
  return log.filter((entry) => entry === 'render').length;
}

describe('FrameLoop GPU pacing', () => {
  it(`keeps ${GPU_FRAMES_IN_FLIGHT} frames on the GPU and ticks as the older one finishes`, async () => {
    const { loop, log, workDone } = harness();
    loop.setPacing('gpu');
    loop.start();
    await flushMicrotasks();
    expect(renders(log)).toBe(GPU_FRAMES_IN_FLIGHT);
    expect(scheduled).toHaveLength(0);
    workDone[0]();
    await flushMicrotasks();
    expect(renders(log)).toBe(GPU_FRAMES_IN_FLIGHT + 1);
    await flushMicrotasks();
    expect(renders(log)).toBe(GPU_FRAMES_IN_FLIGHT + 1);
    workDone[1]();
    await flushMicrotasks();
    expect(renders(log)).toBe(GPU_FRAMES_IN_FLIGHT + 2);
    expect(scheduled).toHaveLength(0);
  });

  it(`re-selecting GPU pacing mid-run still holds ${GPU_FRAMES_IN_FLIGHT} frames on the GPU`, async () => {
    const { loop, log, workDone } = harness();
    loop.setPacing('gpu');
    loop.start();
    await flushMicrotasks();
    loop.setPacing('gpu');
    workDone[0]();
    await flushMicrotasks();
    expect(renders(log)).toBe(GPU_FRAMES_IN_FLIGHT + 1);
  });

  it('opens a timestamp frame on every rendered tick, ahead of its first GPU work', async () => {
    const { loop, log } = harness();
    loop.setPacing('gpu');
    loop.start();
    await flushMicrotasks();
    const opened = log.filter((entry) => entry === 'startTimestampFrame').length;
    expect(opened).toBe(renders(log));
    expect(log.indexOf('startTimestampFrame')).toBeLessThan(log.indexOf('extinction.update'));
  });

  it('reports each rendered tick\'s CPU time, and nothing for a refused one or after unsubscribe', () => {
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValueOnce(100).mockReturnValue(103.5);
    const { loop, knobs } = harness();
    const seen: number[] = [];
    const off = loop.onRenderedTick((ms) => seen.push(ms));
    loop.start();
    expect(seen).toEqual([3.5]);
    knobs.render = false;
    runNext();
    expect(seen).toHaveLength(1);
    off();
    knobs.render = true;
    runNext();
    expect(seen).toHaveLength(1);
  });

  it('a refused tick waits for the display, not the GPU', async () => {
    const { loop, workDone } = harness({ render: false });
    loop.setPacing('gpu');
    loop.start();
    await flushMicrotasks();
    expect(workDone).toHaveLength(0);
    expect(scheduled).toHaveLength(1);
  });

  it('back on rAF pacing, the next tick is the display refresh', async () => {
    const { loop, log, workDone } = harness();
    loop.setPacing('gpu');
    loop.start();
    await flushMicrotasks();
    loop.setPacing('raf');
    workDone[0]();
    await flushMicrotasks();
    expect(renders(log)).toBe(GPU_FRAMES_IN_FLIGHT + 1);
    expect(scheduled).toHaveLength(1);
    expect(workDone).toHaveLength(GPU_FRAMES_IN_FLIGHT);
  });
});
