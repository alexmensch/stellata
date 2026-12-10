// FocusController tests — focus FSM, focus-park lerp, pin-engage
// geometry, FocusTarget round-trip, observe-cleanup / unfocus-close-zoom
// branches.

import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
  FocusController,
  type FocusControllerDeps,
  type CameraMode,
  type FrameAnchor,
  GLOBAL_MIN_DIST_PC,
  PIN_ENGAGE_THRESHOLD_SQ_PC,
} from './focus-controller';
import type { WalkedPositions } from '../../binaries/binaries-attachment';
import { LateCell } from '../../util/late/late';
import { lateReady } from '../../util/late/late-fixture';
import { makeAimStub, makeControlsStub, makeObserveControlsStub } from '../camera-test-stubs';
import type { ObserveTransition } from '../observe/observe-transition';
import type { WarpController } from '../warp/warp-controller';
import {
  EVERY_OBJECT_FOCUSABLE,
  type FocusableProvider,
  type FocusableProviders,
  type Target,
  type TargetKind,
} from './focus-target';
import { ShellRegistry, type ShellInstance } from '../../fresnel-shell/shell-registry';
import { PlanetBodyField } from '../../solar-system/planets/planet-body-field';
const planetSystemLoad = vi.hoisted(() => ({ fails: false }));
vi.mock('../../solar-system/planet-system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../solar-system/planet-system')>();
  return {
    ...actual,
    getPlanetSystem: (solIndex: number, starIdx: number | null) => (planetSystemLoad.fails
      ? Promise.reject(new Error('planet system fetch failed'))
      : actual.getPlanetSystem(solIndex, starIdx)),
  };
});
import { PROBE_MARKER_PX, ProbeField } from '../../solar-system/probes/probe-field';
import type { PlanetSystem } from '../../solar-system/planet-system';
import {
  AU_PC,
  KM_PC,
  MIN_PHYSICAL_RADIUS_R_SUN,
  R_SUN_PC,
} from '../../../astro-core/astronomy-constants';
import {
  fovMinorRad,
  minOrbitDistForPlanet,
  minOrbitDistForStar,
  parkDistForPlanet,
} from '../controls/star-physics';
import {
  PROBE_ORBIT_FLOOR_PC,
  PROBE_PARK_DIST_PC,
} from '../../solar-system/probes/probe-focus-geometry';
import type { Catalog } from '../../loaders/catalog-loader';
import { makeEmptyCatalog } from '../../loaders/catalog-mock';
import type { StellataEventMap } from '../../stellata';
import { EventBus } from '../../util/event-bus';
import { FOCUS_LERP_MS } from '../timing';
import { RollController } from '../controls/input/roll-controller';
import { makePlanetFieldUniforms } from '../../solar-system/planets/planet-field-uniforms-fixture';
import { fakeProbeMaterials } from '../../solar-system/materials/solar-system-materials-mock';

interface WarpStub {
  isActive: ReturnType<typeof vi.fn>;
  isRecenteredToDest: ReturnType<typeof vi.fn>;
}
function makeWarpStub(): WarpController & WarpStub {
  return {
    isActive: vi.fn(() => false),
    isRecenteredToDest: vi.fn(() => false),
  } as unknown as WarpController & WarpStub;
}

interface ObserveStub {
  isActive: ReturnType<typeof vi.fn>;
  isAnyActive: ReturnType<typeof vi.fn>;
  cancelTransition: ReturnType<typeof vi.fn>;
  cancelUnfocusLerp: ReturnType<typeof vi.fn>;
  startExit: ReturnType<typeof vi.fn>;
  startUnfocusLerp: ReturnType<typeof vi.fn>;
}
function makeObserveStub(): ObserveTransition & ObserveStub {
  return {
    isActive: vi.fn(() => false),
    isAnyActive: vi.fn(() => false),
    cancelTransition: vi.fn(),
    cancelUnfocusLerp: vi.fn(),
    startExit: vi.fn(),
    startUnfocusLerp: vi.fn(),
  } as unknown as ObserveTransition & ObserveStub;
}

// Seeds N stars at evenly spaced positions along +X with a uniform
// physical radius so parkDistForStar / minOrbitDistForStar are
// deterministic. solIndex defaults to 0 so the initial `setFocus(0)`
// round-trip mirrors the production cold-start.
function makeCatalog(opts: {
  count?: number;
  positions?: number[];
  physicalRadius?: number;
  absmag?: number[];
  solIndex?: number;
} = {}): Catalog {
  const count = opts.count ?? 4;
  const cat = makeEmptyCatalog(count);
  if (opts.positions) {
    for (let i = 0; i < opts.positions.length; i++) cat.positions[i] = opts.positions[i];
  } else {
    const xs = [0, 10, 50, 100];
    for (let i = 0; i < count; i++) cat.positions[i * 3] = xs[i] ?? i * 10;
  }
  cat.physicalRadius.fill(opts.physicalRadius ?? 1.0);
  if (opts.absmag) {
    for (let i = 0; i < opts.absmag.length; i++) cat.absmag[i] = opts.absmag[i];
  }
  cat.solIndex = opts.solIndex ?? 0;
  return cat;
}

// FrameAnchor stub — mirrors the production behaviour: shifts a
// per-instance worldOffset, lets star-local positions roll through
// (catalog.positions - worldOffset).
interface OriginStub {
  worldOffset: THREE.Vector3;
  recenterTo: (newOrigin: THREE.Vector3) => THREE.Vector3 | null;
}
interface FrameStub {
  anchor: FrameAnchor;
  origin: OriginStub;
  worldOffset: THREE.Vector3;
  catalog: Catalog;
  recenterCalls: THREE.Vector3[];
}
function makeFrameAnchor(
  catalog: Catalog,
  pert: { fn: (idx: number, out: THREE.Vector3) => boolean },
): FrameStub {
  const worldOffset = new THREE.Vector3();
  const recenterCalls: THREE.Vector3[] = [];
  const scratch = new THREE.Vector3();
  // Mirror production: the star buffer holds baseline + orbital
  // perturbation (the walk wrote it). Reads add the pert hook's output so
  // starLocalPositionInto returns the LIVE local position.
  const liveInto = (idx: number, out: THREE.Vector3): THREE.Vector3 => {
    const p = catalog.positions;
    out.set(
      p[idx * 3] - worldOffset.x,
      p[idx * 3 + 1] - worldOffset.y,
      p[idx * 3 + 2] - worldOffset.z,
    );
    if (pert.fn(idx, scratch)) out.add(scratch);
    return out;
  };
  const origin: OriginStub = {
    worldOffset,
    recenterTo: (newOrigin) => {
      const dx = newOrigin.x - worldOffset.x;
      const dy = newOrigin.y - worldOffset.y;
      const dz = newOrigin.z - worldOffset.z;
      if (dx === 0 && dy === 0 && dz === 0) return null;
      worldOffset.copy(newOrigin);
      recenterCalls.push(new THREE.Vector3(dx, dy, dz));
      return new THREE.Vector3(dx, dy, dz);
    },
  };
  const anchor: FrameAnchor = {
    origin,
    stars: {
      localPositionInto: (idx, out) => liveInto(idx, out),
      absolutePositionInto: (idx, out) => {
        const p = catalog.positions;
        return out.set(p[idx * 3], p[idx * 3 + 1], p[idx * 3 + 2]);
      },
    },
  };
  return { anchor, origin, worldOffset, catalog, recenterCalls };
}

interface Harness {
  focus: FocusController;
  camera: THREE.PerspectiveCamera;
  controls: ReturnType<typeof makeControlsStub>;
  observeControls: ReturnType<typeof makeObserveControlsStub>;
  aim: ReturnType<typeof makeAimStub>;
  warp: WarpController & WarpStub;
  observe: ObserveTransition & ObserveStub;
  catalog: Catalog;
  frame: FrameStub;
  uHide: { value: number };
  bus: EventBus<StellataEventMap>;
  busEvents: Array<{ name: string; payload: unknown }>;
  setCameraMode: (m: CameraMode) => void;
  getCameraMode: () => CameraMode;
  pert: { fn: (idx: number, out: THREE.Vector3) => boolean };
  walked: WalkedPositions;
  walkedCell: LateCell<WalkedPositions> | null;
  planetField: PlanetBodyField;
  shells: ShellRegistry;
}

function makeHarness(opts: {
  mode?: CameraMode;
  catalog?: Catalog;
  perturbationPending?: boolean;
  unfocusable?: readonly Target[];
} = {}): Harness {
  const catalog = opts.catalog ?? makeCatalog();
  const camera = new THREE.PerspectiveCamera(60, 1, 1e-10, 100_000);
  const controls = makeControlsStub();
  const observeControls = makeObserveControlsStub();
  const aim = makeAimStub();
  const warp = makeWarpStub();
  const observe = makeObserveStub();
  // Focal perturbation hook — default no-op (no binaries). Tests that
  // exercise the ride / live-target snap override pert.fn. Shared with the
  // frame anchor so the simulated star buffer carries the perturbation.
  const pert: { fn: (idx: number, out: THREE.Vector3) => boolean } = {
    fn: () => false,
  };
  const frame = makeFrameAnchor(catalog, pert);
  const liveScratch = new THREE.Vector3();
  const walkedCell = opts.perturbationPending ? new LateCell<WalkedPositions>() : null;
  const walked: WalkedPositions = {
    walks: (idx) => pert.fn(idx, liveScratch),
    into: (idx, out) => {
      if (!pert.fn(idx, liveScratch)) return false;
      frame.anchor.stars.absolutePositionInto(idx, out).add(liveScratch);
      return true;
    },
  };
  const uHide = { value: -1 };
  const bus = new EventBus<StellataEventMap>();

  const busEvents: Array<{ name: string; payload: unknown }> = [];
  for (const name of ['focus', 'planetSystem', 'focusLerp', 'state', 'cameraMode', 'vector'] as const) {
    bus.on(name, (payload: unknown) => {
      busEvents.push({ name, payload });
    });
  }

  // Stub geometry registry: the star leg mirrors the frame anchor; cloud
  // and lg report a fixed position so setOrbitTarget / flyTo have
  // something to aim at without a real layer. The hard kinds and the
  // shell must mirror production exactly — the controller reads its
  // focal position, park distance, orbit floor, and planet-system host
  // through this registry for every kind, so a stubbed leg would
  // silently answer for the field.
  const focusableAs = (kind: TargetKind) => (idx: number) =>
    !(opts.unfocusable ?? []).some((t) => t.kind === kind && t.idx === idx);
  const softProvider = (kind: TargetKind): FocusableProvider => ({
    focusable: focusableAs(kind),
    anchorInto: (_idx, out) => { out.set(1, 2, 3).add(frame.worldOffset); return true; },
    localPositionInto: (_idx, out) => { out.set(1, 2, 3); return true; },
    focusParkDistance: () => 1,
    orbitFloor: () => Math.min(GLOBAL_MIN_DIST_PC, 1),
    arrivalRadiusPc: () => null,
    renderedSizePx: () => 10,
    peakDiscSizePx: () => 10,
    chartPlateauDistance: () => null,
    planetSystemHost: () => null,
  });
  const focusables: FocusableProviders = {
    star: {
      focusable: focusableAs('star'),
      // The shell wires the star provider's anchor to the same accessor.
      anchorInto: (idx, out) => {
        if (idx < 0 || idx >= catalog.count) return false;
        focus.starLiveAbsoluteInto(idx, out);
        return true;
      },
      localPositionInto: (idx, out) => {
        if (idx < 0 || idx >= catalog.count) return false;
        frame.anchor.stars.localPositionInto(idx, out);
        return true;
      },
      focusParkDistance: (idx) => focus.parkDistForStar(idx),
      orbitFloor: (idx) =>
        minOrbitDistForStar({ catalog, idx, fovMinorRad: fovMinorRad(camera) }),
      arrivalRadiusPc: (idx) =>
        Math.max(catalog.physicalRadius[idx], MIN_PHYSICAL_RADIUS_R_SUN) * R_SUN_PC,
      renderedSizePx: () => 10,
      peakDiscSizePx: () => 10,
      chartPlateauDistance: () => null,
      planetSystemHost: (idx) => idx,
    },
    cloud: softProvider('cloud'),
    lg: softProvider('lg'),
    planet: {
      focusable: EVERY_OBJECT_FOCUSABLE,
      anchorInto: (idx, out) => planetField.planetAbsolutePositionInto(idx, out),
      localPositionInto: (idx, out) => planetField.planetLocalPositionInto(idx, out),
      focusParkDistance: (idx) => {
        const p = planetField.planetAt(idx);
        return p === null ? 0 : parkDistForPlanet(p.radiusKm * KM_PC, fovMinorRad(camera));
      },
      orbitFloor: (idx) => {
        const p = planetField.planetAt(idx);
        return p === null ? 0 : minOrbitDistForPlanet(p.radiusKm * KM_PC, fovMinorRad(camera));
      },
      arrivalRadiusPc: (idx) => {
        const p = planetField.planetAt(idx);
        return p === null ? null : p.radiusKm * KM_PC;
      },
      renderedSizePx: () => 10,
      peakDiscSizePx: () => 10,
      chartPlateauDistance: () => null,
      planetSystemHost: (idx) => planetField.hostPlanetOf(idx)?.hostStarIdx ?? null,
    },
    shell: {
      focusable: EVERY_OBJECT_FOCUSABLE,
      anchorInto: (idx, out) => shells.at(idx)?.centerAbsInto(out) ?? false,
      localPositionInto: (idx, out) => shells.localPositionInto(idx, frame.worldOffset, out),
      focusParkDistance: (idx) => shells.focusParkDistancePc(idx),
      orbitFloor: (idx) => Math.min(GLOBAL_MIN_DIST_PC, shells.focusParkDistancePc(idx)),
      arrivalRadiusPc: () => null,
      renderedSizePx: () => 10,
      peakDiscSizePx: () => 10,
      chartPlateauDistance: () => null,
      planetSystemHost: () => null,
    },
    probe: {
      focusable: EVERY_OBJECT_FOCUSABLE,
      anchorInto: (idx, out) => {
        if (!probeField.localPositionInto(idx, out)) return false;
        out.add(frame.worldOffset);
        return true;
      },
      localPositionInto: (idx, out) => probeField.localPositionInto(idx, out),
      focusParkDistance: () => PROBE_PARK_DIST_PC,
      orbitFloor: () => PROBE_ORBIT_FLOOR_PC,
      arrivalRadiusPc: () => null,
      renderedSizePx: () => PROBE_MARKER_PX,
      peakDiscSizePx: () => PROBE_MARKER_PX,
      chartPlateauDistance: () => null,
      planetSystemHost: () => catalog.solIndex,
    },
  };

  // Empty probe roster — probe-kind paths no-op (probeAt returns null).
  const probeField = new ProbeField(fakeProbeMaterials());

  // Body field stub with no attached hosts — planet-kind paths no-op
  // (planetAt returns null). Tests exercising planet focus construct a
  // real PlanetBodyField instead.
  const planetField = new PlanetBodyField(makePlanetFieldUniforms());

  // Production recenterTo fans out to every scene layer's recenter
  // hook (the body field included); mirror that so a planet-focus
  // recentre updates hostLocalPos before the target snap reads it.
  const innerRecenter = frame.origin.recenterTo;
  frame.origin.recenterTo = (newOrigin) => {
    planetField.recenter(newOrigin);
    return innerRecenter(newOrigin);
  };

  const shells = new ShellRegistry();

  const deps: FocusControllerDeps = {
    camera,
    controls,
    observeControls,
    catalog,
    bus,
    frameAnchor: frame.anchor,
    roll: new RollController(),
    aim,
    setFocalBodyHidden: (target) => {
      uHide.value = target?.kind === 'star' ? target.idx : -1;
    },
    getWarp: () => warp,
    getObserve: () => observe,
    getFocusables: () => focusables,
    walkedPositions: walkedCell ?? lateReady<WalkedPositions>(walked),
  };

  const focus = new FocusController(deps);
  if (opts.mode) focus.setCameraModeValue(opts.mode);

  return {
    focus,
    camera,
    controls,
    observeControls,
    aim,
    warp,
    observe,
    catalog,
    frame,
    uHide,
    bus,
    busEvents,
    setCameraMode: (m) => focus.setCameraModeValue(m),
    getCameraMode: () => focus.getCameraMode(),
    pert,
    walked,
    walkedCell,
    planetField,
    shells,
  };
}

describe('FocusController — initial state', () => {
  it('starts unfocused with no focus-lerp', () => {
    const h = makeHarness();
    expect(h.focus.getFocusedStar()).toBeNull();
    expect(h.focus.getFocusedTarget()).toBeNull();
    expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'absent' });
    expect(h.focus.isFocusLerpActive()).toBe(false);
  });

  it('isCameraBusy is false when nothing is active', () => {
    const h = makeHarness();
    expect(h.focus.isCameraBusy()).toBe(false);
  });
});

describe('FocusController.setFocus — star focus FSM', () => {
  it('focusing a star at the origin recentres worldOffset, emits focus + state', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    expect(h.focus.getFocusedStar()).toBe(1);
    // Star 1 was at (10,0,0) — worldOffset shifted to that position.
    expect(h.frame.worldOffset.x).toBeCloseTo(10, 6);
    // controls.target snapped to local (0,0,0).
    expect(h.controls.target.x).toBeCloseTo(0, 6);
    // Emitted events end with 'focus' + 'state'.
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
    expect(h.busEvents[0].payload).toEqual({ kind: 'star', idx: 1 });
  });

  describe('the focused planet system', () => {
    const planetSystemEvents = (h: ReturnType<typeof makeHarness>) =>
      h.busEvents.filter((e) => e.name === 'planetSystem');

    it('is pending between a host focus and its load, not absent', async () => {
      const h = makeHarness();
      h.focus.setFocus(1);
      h.focus.setFocus(0);
      expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'pending' });
      await Promise.resolve();
      expect(h.focus.getFocusedPlanetSystem()).toMatchObject({ status: 'ready', value: { hostStarIdx: 0 } });
    });

    it('does not reload or re-emit when the host is unchanged', async () => {
      const h = makeHarness();
      h.focus.setFocus(0);
      await Promise.resolve();
      const before = planetSystemEvents(h).length;
      h.focus.setFocus(0);
      expect(h.focus.getFocusedPlanetSystem().status).toBe('ready');
      await Promise.resolve();
      expect(planetSystemEvents(h).length).toBe(before);
    });

    it('settles absent when the load fails, rather than pending forever', async () => {
      const h = makeHarness();
      h.focus.setFocus(1);
      planetSystemLoad.fails = true;
      try {
        h.focus.setFocus(0);
        await Promise.resolve();
      } finally {
        planetSystemLoad.fails = false;
      }
      expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'absent' });
      expect(planetSystemEvents(h)).toEqual([]);
    });

    it('drops a load still in flight at dispose', async () => {
      const h = makeHarness();
      h.focus.setFocus(1);
      h.focus.setFocus(0);
      h.focus.dispose();
      await Promise.resolve();
      expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'absent' });
    });
  });

  it('setFocus(null) does NOT recentre worldOffset)', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.busEvents.length = 0;
    h.frame.recenterCalls.length = 0;
    h.focus.setFocus(null);
    expect(h.focus.getFocusedStar()).toBeNull();
    // worldOffset stays at the former focal star (10, 0, 0).
    expect(h.frame.worldOffset.x).toBeCloseTo(10, 6);
    expect(h.frame.recenterCalls).toEqual([]);
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
    expect(h.busEvents[0].payload).toBeNull();
  });

  it('re-focusing the same star is a no-op (no events, no recentre)', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.busEvents.length = 0;
    h.frame.recenterCalls.length = 0;
    h.focus.setFocus(1);
    expect(h.busEvents).toEqual([]);
    expect(h.frame.recenterCalls).toEqual([]);
  });

  it('focusing a star clears any prior cloud focus + emits cloudFocus(null) before focus(idx)', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    // Force a cloud focus through the dedicated setter; uses a custom
    // fixture since clouds layer isn't wired here.
    // Direct invocation of setFocusedCloud(null) wouldn't help — we
    // need a non-null cloud value, so re-enter through the FocusTarget
    // round-trip below in a dedicated test.
    // For this test just verify the cloud-clear branch doesn't fire on
    // a star → star transition.
    h.busEvents.length = 0;
    h.focus.setFocus(2);
    const names = h.busEvents.map((e) => e.name);
    expect(names).toEqual(['focus', 'state']);
  });

  it('observe-cleanup branch fires when setFocus runs in observe mode', () => {
    const h = makeHarness({ mode: 'navigate' });
    h.focus.setFocus(1);
    // Flip to observe mode manually (mirrors what ObserveTransition.setMode
    // would do via setCameraModeValue) then change focus.
    h.setCameraMode('observe');
    h.uHide.value = 1; // simulate observe-mode invariant
    h.busEvents.length = 0;
    h.observe.cancelTransition.mockClear();
    h.aim.cancel.mockClear();
    h.observeControls.disable.mockClear();

    h.focus.setFocus(2);
    expect(h.observe.cancelTransition).toHaveBeenCalledTimes(1);
    expect(h.aim.cancel).toHaveBeenCalledTimes(1);
    expect(h.observeControls.disable).toHaveBeenCalledTimes(1);
    expect(h.getCameraMode()).toBe('navigate');
    expect(h.uHide.value).toBe(-1);
    expect(h.controls.enabled).toBe(true);
    // Order: cameraMode → focus → state. The observe-cleanup branch
    // emits cameraMode BEFORE the focus mutation runs.
    expect(h.busEvents.map((e) => e.name)).toEqual(['cameraMode', 'focus', 'state']);
  });

  it('setFocus(null) clamps controls.minDistance to ≤ current eye distance', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    // Move camera close to the focal star (eye = 1e-4 pc < GLOBAL_MIN_DIST_PC).
    h.camera.position.set(1e-4, 0, 0);
    h.controls.target.set(0, 0, 0);
    h.focus.setFocus(null);
    expect(h.controls.minDistance).toBeLessThanOrEqual(1e-4);
    expect(h.controls.minDistance).toBeLessThan(GLOBAL_MIN_DIST_PC);
  });
});

describe('FocusController.focusStar — focus-park lerp', () => {
  it('near focus (eye ≤ parkDist): no lerp starts', () => {
    const h = makeHarness();
    h.focus.setFocus(0); // worldOffset = origin
    h.camera.position.set(1e-7, 0, 0); // very close
    h.busEvents.length = 0;
    h.focus.focusStar(0);
    expect(h.focus.isFocusLerpActive()).toBe(false);
  });

  it('far focus (eye > parkDist): starts a focus-park lerp and emits focusLerp(true)', () => {
    const h = makeHarness();
    h.camera.position.set(0, 0, 1000); // far away
    h.busEvents.length = 0;
    h.focus.focusStar(2); // star at (50,0,0)
    expect(h.focus.isFocusLerpActive()).toBe(true);
    const lerpEvents = h.busEvents.filter((e) => e.name === 'focusLerp');
    expect(lerpEvents).toHaveLength(1);
    expect(lerpEvents[0].payload).toBe(true);
  });

  it('cancelFocusLerp mid-lerp clears the slot and emits focusLerp(false)', () => {
    const h = makeHarness();
    h.camera.position.set(0, 0, 1000);
    h.focus.focusStar(2);
    expect(h.focus.isFocusLerpActive()).toBe(true);
    h.busEvents.length = 0;
    h.focus.cancelFocusLerp();
    expect(h.focus.isFocusLerpActive()).toBe(false);
    expect(h.busEvents).toEqual([{ name: 'focusLerp', payload: false }]);
  });

  it('focusStar bails when warp is active', () => {
    const h = makeHarness();
    h.warp.isActive.mockReturnValue(true);
    h.focus.focusStar(2);
    expect(h.focus.getFocusedStar()).toBeNull();
    expect(h.focus.isFocusLerpActive()).toBe(false);
  });

  it('focusStar with animate:false snaps the camera to parkDist instead of starting a lerp', () => {
    const h = makeHarness();
    h.camera.position.set(0, 0, 1000);
    h.focus.focusStar(2, { animate: false });
    expect(h.focus.isFocusLerpActive()).toBe(false);
    // Eye distance is now parkDist (or whatever the helper computed).
    const eye = h.camera.position.length();
    expect(eye).toBeGreaterThan(0);
    expect(eye).toBeLessThan(1); // not 1000 anymore
  });

  it('tick lands the focus-park lerp and emits focusLerp(false) at end', () => {
    const h = makeHarness();
    const startMs = 1000;
    vi.spyOn(performance, 'now').mockReturnValue(startMs);
    h.camera.position.set(0, 0, 1000);
    h.focus.focusStar(2);
    h.busEvents.length = 0;

    // Tick past the lerp duration to land it.
    h.focus.tick(startMs + FOCUS_LERP_MS + 100);

    expect(h.focus.isFocusLerpActive()).toBe(false);
    expect(h.busEvents).toEqual([{ name: 'focusLerp', payload: false }]);
    expect(h.controls.update).toHaveBeenCalled();
  });
});

describe('FocusController.pinnedStar', () => {
  it('engages when focused, navigate, target ≈ origin, no other animation', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.controls.target.set(0, 0, 0);
    expect(h.focus.pinnedStar()).toBe(1);
  });

  it('disengages when no star is focused', () => {
    const h = makeHarness();
    expect(h.focus.pinnedStar()).toBeNull();
  });

  it('disengages when target is past the threshold', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.controls.target.set(1e-3, 0, 0); // 1e-6 pc² > 1e-12 threshold
    expect(h.focus.pinnedStar()).toBeNull();
  });

  it('disengages during warp until recenteredToDest', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.controls.target.set(0, 0, 0);
    h.warp.isActive.mockReturnValue(true);
    expect(h.focus.pinnedStar()).toBeNull();
    h.warp.isRecenteredToDest.mockReturnValue(true);
    expect(h.focus.pinnedStar()).toBe(1);
  });

  it('disengages during aim slerp', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.controls.target.set(0, 0, 0);
    h.aim.isActive.mockReturnValue(true);
    expect(h.focus.pinnedStar()).toBeNull();
  });

  it('getPinEngageThresholdSq returns the constant', () => {
    const h = makeHarness();
    expect(h.focus.getPinEngageThresholdSq()).toBe(PIN_ENGAGE_THRESHOLD_SQ_PC);
  });
});

describe('FocusController — live focal position (binary members)', () => {
  it('setFocus anchors the origin on baseline + perturbation, preserving the pose', () => {
    const h = makeHarness();
    const P = new THREE.Vector3(1e-4, 2e-4, -3e-5);
    h.pert.fn = (idx, out) => {
      if (idx === 1) { out.copy(P); return true; }
      return false;
    };
    // Seed the pre-focus pose (focusStar's contract seeds target too).
    h.camera.position.set(10, 0, 0.5);
    h.controls.target.copy(h.frame.anchor.stars.localPositionInto(1, new THREE.Vector3()));
    const eyeBefore = h.camera.position.clone().sub(h.controls.target);
    const live = h.frame.anchor.stars.absolutePositionInto(1, new THREE.Vector3()).add(P);

    h.focus.setFocus(1);

    // The origin sits ON the star, so target and the star both land at the
    // local origin and camera-from-origin is the eye distance alone.
    expect(h.frame.worldOffset.toArray()).toEqual(live.toArray());
    expect(h.controls.target.toArray()).toEqual([0, 0, 0]);
    expect(h.frame.anchor.stars.localPositionInto(1, new THREE.Vector3()).length()).toBeLessThan(1e-12);
    const eyeAfter = h.camera.position.clone().sub(h.controls.target);
    expect(eyeAfter.distanceTo(eyeBefore)).toBeLessThan(1e-9);
    expect(h.camera.position.length()).toBeCloseTo(eyeBefore.length(), 9);
  });

  it('epochFollowedStar hands the epoch step a plain focal, never a walked one', () => {
    const h = makeHarness();
    h.pert.fn = (idx, out) => {
      if (idx === 1) { out.set(1e-4, 0, 0); return true; }
      return false;
    };
    expect(h.focus.epochFollowedStar()).toBeNull();
    h.focus.setFocus(2);
    expect(h.focus.epochFollowedStar()).toBe(2);
    h.focus.setFocus(1);
    const replay = vi.spyOn(h.walked, 'into');
    expect(h.focus.epochFollowedStar()).toBeNull();
    expect(replay).not.toHaveBeenCalled();
  });

  it('a focus taken before binaries land owes the live anchor until the origin moves', () => {
    const h = makeHarness({ perturbationPending: true });
    const P = new THREE.Vector3(1e-4, 0, 0);
    h.pert.fn = (idx, out) => {
      if (idx === 1) { out.copy(P); return true; }
      return false;
    };
    h.focus.setFocus(1);
    const out = new THREE.Vector3();
    expect(h.focus.provisionalAnchorInto(out)).toBe(false);
    h.walkedCell!.land(h.walked);
    expect(h.focus.provisionalAnchorInto(out)).toBe(true);
    const live = h.frame.anchor.stars.absolutePositionInto(1, new THREE.Vector3()).add(P);
    expect(out.toArray()).toEqual(live.toArray());
    h.frame.anchor.origin.recenterTo(out);
    expect(h.focus.provisionalAnchorInto(out)).toBe(false);
  });

  it('a focus taken after binaries land owes nothing', () => {
    const h = makeHarness();
    h.pert.fn = (idx, out) => {
      if (idx === 1) { out.set(1e-4, 0, 0); return true; }
      return false;
    };
    h.focus.setFocus(1);
    expect(h.focus.provisionalAnchorInto(new THREE.Vector3())).toBe(false);
  });

  it('a provisional anchor is dropped with its focus', () => {
    const h = makeHarness({ perturbationPending: true });
    h.pert.fn = (_idx, out) => { out.set(1e-4, 0, 0); return true; };
    h.focus.setFocus(1);
    h.focus.setFocus(null);
    h.walkedCell!.land(h.walked);
    expect(h.focus.provisionalAnchorInto(new THREE.Vector3())).toBe(false);
  });

  it('epochFollowedStar follows a would-be walked focal while binaries are pending', () => {
    const h = makeHarness({ perturbationPending: true });
    h.pert.fn = (_idx, out) => { out.set(1e-4, 0, 0); return true; };
    h.focus.setFocus(1);
    expect(h.focus.epochFollowedStar()).toBe(1);
  });

  it('setFocus before binaries land snaps onto the bare baseline', () => {
    const h = makeHarness({ perturbationPending: true });
    h.pert.fn = (_idx, out) => { out.set(1e-4, 0, 0); return true; };
    h.focus.setFocus(1);
    expect(h.controls.target.toArray()).toEqual([0, 0, 0]);
  });

  it('pinnedStar engages at a non-origin target that rides the perturbation', () => {
    const h = makeHarness();
    // Perturbation well above the pin threshold (5e-5 pc ≫ 1e-6 pc): the
    // old target.lengthSq() check would read this as disengaged.
    const P = new THREE.Vector3(5e-5, 0, 0);
    h.pert.fn = (idx, out) => {
      if (idx === 1) { out.copy(P); return true; }
      return false;
    };
    h.focus.setFocus(1);
    expect(h.focus.pinnedStar()).toBe(1);
    // The orbit then carries the star (and the ride, target) off the origin.
    P.set(9e-5, 0, 0);
    h.controls.target.x += 4e-5;
    expect(h.focus.pinnedStar()).toBe(1);
    // Pan the target off the star past the engage threshold → disengage.
    h.controls.target.x += 1e-3;
    expect(h.focus.pinnedStar()).toBeNull();
  });

  it('translateFocusFrame rides an in-flight focus-park lerp landing; idle is a no-op', () => {
    const delta = new THREE.Vector3(0.01, -0.02, 0.03);
    const land = (shift: boolean): THREE.Vector3 => {
      const h = makeHarness();
      h.camera.position.set(0, 0, 5);
      h.focus.focusStar(1); // far → focus-park lerp starts
      expect(h.focus.isFocusLerpActive()).toBe(true);
      if (shift) h.focus.translateFocusFrame(delta);
      h.focus.tick(performance.now() + FOCUS_LERP_MS + 1);
      return h.camera.position.clone();
    };
    // Idle no-op: doesn't throw with no lerp running.
    makeHarness().focus.translateFocusFrame(delta);
    // Landing shifts by exactly delta when the frame is translated mid-lerp.
    const noShift = land(false);
    const shifted = land(true);
    expect(shifted.clone().sub(noShift).distanceTo(delta)).toBeLessThan(1e-9);
  });
});

describe('FocusController.unfocus — close-zoom branch', () => {
  it('navigate inside parkDist: starts an unfocus lerp via ObserveTransition', () => {
    const h = makeHarness();
    h.focus.setFocus(1); // worldOffset = (10,0,0); local origin = star
    // Camera VERY close to the focal star (inside parkDist).
    h.camera.position.set(1e-7, 0, 0);
    h.controls.target.set(0, 0, 0);

    h.focus.unfocus();

    expect(h.observe.startUnfocusLerp).toHaveBeenCalledTimes(1);
    expect(h.focus.getFocusedStar()).toBeNull();
  });

  it('navigate beyond parkDist: hard clear, no unfocus lerp', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.camera.position.set(0, 0, 100); // way outside parkDist
    h.controls.target.set(0, 0, 0);
    h.focus.unfocus();
    expect(h.observe.startUnfocusLerp).not.toHaveBeenCalled();
    expect(h.focus.getFocusedStar()).toBeNull();
  });

  it('observe mode: starts an observe-exit then sets focus to null', () => {
    const h = makeHarness({ mode: 'navigate' });
    h.focus.setFocus(1);
    h.setCameraMode('observe'); // mimic post-enter state
    h.busEvents.length = 0;
    h.focus.unfocus();
    expect(h.observe.startExit).toHaveBeenCalledWith({ animate: true, clearFocusOnExit: false });
    expect(h.focus.getFocusedStar()).toBeNull();
  });

  it('unfocus is a no-op when warp is active', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.warp.isActive.mockReturnValue(true);
    h.focus.unfocus();
    expect(h.focus.getFocusedStar()).toBe(1);
  });

  it('unfocus is a no-op when nothing is focused', () => {
    const h = makeHarness();
    h.busEvents.length = 0;
    h.focus.unfocus();
    expect(h.busEvents).toEqual([]);
  });
});

describe('FocusController.makeFocusTarget — star round-trip', () => {
  it('applyFocus mutates focus state, emitFocusEvents fires the bus', () => {
    const h = makeHarness();
    const target = h.focus.makeFocusTarget({ kind: 'star', idx: 2 })!;
    expect(target.kind).toBe('star');
    expect(target.idx).toBe(2);

    target.applyFocus();
    expect(h.focus.getFocusedStar()).toBe(2);

    h.busEvents.length = 0;
    target.emitFocusEvents();
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
    expect(h.busEvents[0].payload).toEqual({ kind: 'star', idx: 2 });
  });

  it('applyFocus on a star displaces a prior cloud focus; one focus emit carries the transition', () => {
    const h = makeHarness();
    // Seed a cloud focus through the public soft-focus path (the stub
    // provider stands in for the shelved layer).
    h.focus.setOrbitTarget({ kind: 'cloud', idx: 42 });
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'cloud', idx: 42 });

    const target = h.focus.makeFocusTarget({ kind: 'star', idx: 1 })!;
    target.applyFocus();
    expect(h.focus.getFocusedStar()).toBe(1);
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'star', idx: 1 });

    h.busEvents.length = 0;
    target.emitFocusEvents();
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
    expect(h.busEvents[0].payload).toEqual({ kind: 'star', idx: 1 });
  });

  it('parkRadius matches starPhysics.parkDistForStar', () => {
    const h = makeHarness();
    const target = h.focus.makeFocusTarget({ kind: 'star', idx: 2 })!;
    const direct = h.focus.parkDistForStar(2);
    expect(target.parkRadius()).toBe(direct);
  });

  it('anchorInto writes absolute catalog position', () => {
    const h = makeHarness();
    const target = h.focus.makeFocusTarget({ kind: 'star', idx: 2 })!;
    const out = new THREE.Vector3();
    target.anchorInto(out);
    expect(out.x).toBe(50);
    expect(out.y).toBe(0);
    expect(out.z).toBe(0);
  });

  it('anchorInto of a walked star is its live position, not its systemic one', () => {
    const h = makeHarness();
    const P = new THREE.Vector3(1e-4, -2e-4, 3e-5);
    h.pert.fn = (idx, out) => {
      if (idx === 2) { out.copy(P); return true; }
      return false;
    };
    const out = new THREE.Vector3();
    h.focus.makeFocusTarget({ kind: 'star', idx: 2 })!.anchorInto(out);
    expect(out.toArray()).toEqual(new THREE.Vector3(50, 0, 0).add(P).toArray());
  });

  it('physicalRadius applies the MIN_PHYSICAL_RADIUS_R_SUN floor', () => {
    const tinyCat = makeCatalog({ physicalRadius: 0 });
    const h = makeHarness({ catalog: tinyCat });
    const target = h.focus.makeFocusTarget({ kind: 'star', idx: 1 })!;
    const r = target.physicalRadius();
    expect(r).not.toBeNull();
    expect(r!).toBeGreaterThan(0);
  });
});

describe('FocusController — an object that may not take focus', () => {
  const refused: Target = { kind: 'star', idx: 2 };

  it('focusStar leaves focus, origin and camera untouched', () => {
    const h = makeHarness({ unfocusable: [refused] });
    h.camera.position.set(0, 0, 1000);
    h.busEvents.length = 0;
    h.focus.focusStar(refused.idx);
    expect(h.focus.getFocusedTarget()).toBeNull();
    expect(h.frame.worldOffset.toArray()).toEqual([0, 0, 0]);
    expect(h.focus.isFocusLerpActive()).toBe(false);
    expect(h.busEvents).toEqual([]);
  });

  it('flyTo and setOrbitTarget refuse it and keep the prior focus', () => {
    const h = makeHarness({ unfocusable: [refused] });
    h.focus.setFocus(0);
    h.busEvents.length = 0;
    h.focus.flyTo(refused);
    h.focus.setOrbitTarget(refused);
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'star', idx: 0 });
    expect(h.busEvents).toEqual([]);
  });

  it('makeFocusTarget builds no warp target for it', () => {
    const h = makeHarness({ unfocusable: [refused] });
    expect(h.focus.makeFocusTarget(refused)).toBeNull();
  });

  it('a soft kind refuses through the same leg', () => {
    const cloud: Target = { kind: 'cloud', idx: 0 };
    const h = makeHarness({ unfocusable: [cloud] });
    h.focus.flyTo(cloud);
    h.focus.setOrbitTarget(cloud);
    expect(h.focus.getFocusedTarget()).toBeNull();
    expect(h.focus.makeFocusTarget(cloud)).toBeNull();
  });

  it('a sibling of the refused object still takes focus', () => {
    const h = makeHarness({ unfocusable: [refused] });
    h.focus.focusStar(1);
    expect(h.focus.getFocusedStar()).toBe(1);
  });
});

describe('FocusController — vector slot', () => {
  it('setVectorTo stores the destination and emits vector + state', () => {
    const h = makeHarness();
    h.focus.setVectorTo(3);
    expect(h.focus.getVectorTo()).toBe(3);
    expect(h.busEvents).toEqual([
      { name: 'vector', payload: { kind: 'star', idx: 3 } },
      { name: 'state', payload: undefined },
    ]);
  });

  it('setting a cloud vector displaces a star vector in one emit', () => {
    const h = makeHarness();
    h.focus.setVectorTo(3);
    h.busEvents.length = 0;
    h.focus.setVector({ kind: 'cloud', idx: 5 });
    expect(h.focus.getVectorTo()).toBeNull();
    expect(h.focus.getVectorTarget()).toEqual({ kind: 'cloud', idx: 5 });
    expect(h.busEvents.map((e) => e.name)).toEqual(['vector', 'state']);
    expect(h.busEvents[0].payload).toEqual({ kind: 'cloud', idx: 5 });
  });

  it('setVectorTo(null) leaves an other-kind destination untouched', () => {
    const h = makeHarness();
    h.focus.setVector({ kind: 'lg', idx: 9 });
    h.busEvents.length = 0;
    h.focus.setVectorTo(null);
    expect(h.focus.getVectorTarget()).toEqual({ kind: 'lg', idx: 9 });
    expect(h.busEvents).toEqual([]);
  });

  it('setVector(null) clears whichever kind is set', () => {
    const h = makeHarness();
    h.focus.setVector({ kind: 'lg', idx: 9 });
    h.busEvents.length = 0;
    h.focus.setVector(null);
    expect(h.focus.getVectorTarget()).toBeNull();
    expect(h.busEvents.map((e) => e.name)).toEqual(['vector', 'state']);
    expect(h.busEvents[0].payload).toBeNull();
  });

  it('same-value writes are silent no-ops', () => {
    const h = makeHarness();
    h.focus.setVectorTo(3);
    h.busEvents.length = 0;
    h.focus.setVectorTo(3);
    expect(h.busEvents).toEqual([]);
  });

  it('non-null vector writes are dropped in observe mode', () => {
    const h = makeHarness({ mode: 'observe' });
    h.focus.setVectorTo(3);
    expect(h.focus.getVectorTo()).toBeNull();
  });

  it('focusStar clears an in-flight star vector', () => {
    const h = makeHarness();
    h.focus.setVectorTo(2);
    h.focus.focusStar(2);
    expect(h.focus.getVectorTo()).toBeNull();
  });

  it('unfocus with nothing focused wipes a drawn vector (vector-only path)', () => {
    const h = makeHarness();
    h.focus.setVector({ kind: 'cloud', idx: 4 });
    h.busEvents.length = 0;
    h.focus.unfocus();
    expect(h.focus.getVectorTarget()).toBeNull();
    expect(h.busEvents.map((e) => e.name)).toEqual(['vector', 'state']);
  });
});

describe('FocusController — cameraMode ownership', () => {
  it('defaults to navigate; setCameraModeValue writes without emitting', () => {
    const h = makeHarness();
    expect(h.focus.getCameraMode()).toBe('navigate');
    h.busEvents.length = 0;
    h.focus.setCameraModeValue('observe');
    expect(h.focus.getCameraMode()).toBe('observe');
    expect(h.busEvents).toEqual([]);
  });
});

describe('FocusController.dispose', () => {
  it('clears focus state', () => {
    const h = makeHarness();
    h.focus.setFocus(1);
    h.focus.dispose();
    expect(h.focus.getFocusedStar()).toBeNull();
    expect(h.focus.getFocusedTarget()).toBeNull();
    expect(h.focus.isFocusLerpActive()).toBe(false);
  });
});

describe('FocusController — three-way focus exclusivity (single Target slot)', () => {
  it('lg focus clears a star focus: star unfocus settles, then the lg emit', () => {
    const h = makeHarness();
    h.focus.setFocus(3);
    h.busEvents.length = 0;
    h.focus.setOrbitTarget({ kind: 'lg', idx: 7 });
    expect(h.focus.getFocusedStar()).toBeNull();
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'lg', idx: 7 });
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state', 'focus', 'state']);
    expect(h.busEvents[0].payload).toBeNull();
    expect(h.busEvents[2].payload).toEqual({ kind: 'lg', idx: 7 });
  });

  it('lg focus displaces a cloud focus in one emit', () => {
    const h = makeHarness();
    h.focus.setOrbitTarget({ kind: 'cloud', idx: 2 });
    h.busEvents.length = 0;
    h.focus.setOrbitTarget({ kind: 'lg', idx: 7 });
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'lg', idx: 7 });
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
    expect(h.busEvents[0].payload).toEqual({ kind: 'lg', idx: 7 });
  });

  it('star focus displaces an lg focus in one emit', () => {
    const h = makeHarness();
    h.focus.setOrbitTarget({ kind: 'lg', idx: 7 });
    h.busEvents.length = 0;
    h.focus.setFocus(3);
    expect(h.focus.getFocusedStar()).toBe(3);
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
    expect(h.busEvents[0].payload).toEqual({ kind: 'star', idx: 3 });
  });

  it('cloud focus displaces an lg focus', () => {
    const h = makeHarness();
    h.focus.setOrbitTarget({ kind: 'lg', idx: 7 });
    h.busEvents.length = 0;
    h.focus.setOrbitTarget({ kind: 'cloud', idx: 2 });
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'cloud', idx: 2 });
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
  });
});

// Attach a single-planet host to the harness body field: planet planted
// at +1 AU on the local x axis with the orientation forced to identity
// (renderer-local == plane-frame, so expectations stay hand-checkable).
// Returns the planet's flat instance index.
function attachTestPlanet(h: Harness, hostIdx = 0, radiusKm = 6000): number {
  const ps: PlanetSystem = {
    hostStarIdx: hostIdx,
    planets: [{
      name: 'TestPlanet',
      radiusKm,
      semiMajorAxisAu: 1,
      eccentricity: 0,
      type: 'rocky',
      colour: [1, 1, 1],
      albedo: 0.5,
    }],
    positionsAt: (_t, out) => { out[0] = AU_PC; out[1] = 0; out[2] = 0; },
  };
  const hostAbs = new THREE.Vector3(
    h.catalog.positions[hostIdx * 3],
    h.catalog.positions[hostIdx * 3 + 1],
    h.catalog.positions[hostIdx * 3 + 2],
  );
  h.planetField.attachHost(hostIdx, ps, 4.83, R_SUN_PC, hostAbs, h.catalog.solIndex, 0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hosts = (h.planetField as any).hosts as Map<number, { orientation: THREE.Quaternion }>;
  hosts.get(hostIdx)!.orientation.identity();
  h.planetField.update(new THREE.PerspectiveCamera(), 0, 0);
  return h.planetField.instanceIndexOf(hostIdx, 0)!;
}

describe('FocusController — planet focus (kind "planet")', () => {
  const RADIUS_PC = 6000 * KM_PC;

  it('flyTo({kind:planet}) recentres onto the planet, drops the orbit floor, parks', async () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.camera.position.set(0, 0, 30);
    h.busEvents.length = 0;
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });

    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'planet', idx });
    expect(h.focus.getFocusedStar()).toBeNull();
    // worldOffset recentred onto the planet's absolute position (1 AU
    // from the host at the origin) — planet focus is a hard focus.
    expect(h.frame.worldOffset.x).toBeCloseTo(AU_PC, 10);
    // Target glued to the planet's local position (≈ local origin).
    expect(h.controls.target.length()).toBeLessThan(1e-9);
    // Orbit floor at the planet's 90 %-fill solve.
    const floor = minOrbitDistForPlanet(RADIUS_PC, fovMinorRad(h.camera));
    expect(h.controls.minDistance).toBeCloseTo(floor, 15);
    expect(h.controls.minDistance).toBeLessThan(RADIUS_PC * 3);
    // Snap path (animate: false): camera parked at parkDistForPlanet.
    const park = parkDistForPlanet(RADIUS_PC, fovMinorRad(h.camera));
    expect(h.camera.position.distanceTo(h.controls.target)).toBeCloseTo(park, 12);
    const focusEvents = h.busEvents.filter((e) => e.name === 'focus');
    expect(focusEvents[focusEvents.length - 1].payload).toEqual({ kind: 'planet', idx });
    // The HOST's planet system attaches (async resolve), keeping orbit
    // rings / labels alive exactly as the host's own focus would.
    await Promise.resolve();
    expect(h.focus.getFocusedPlanetSystem()).toMatchObject({ status: 'ready', value: { hostStarIdx: 0 } });
  });

  it('planet flyTo preserves the camera absolute pose at lerp start (no teleport)', () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.setFocus(0);
    h.camera.position.set(0, 0, 30);
    const absBefore = h.camera.position.clone().add(h.frame.worldOffset);
    h.focus.flyTo({ kind: 'planet', idx });
    const absAfter = h.camera.position.clone().add(h.frame.worldOffset);
    // The camera must not move in absolute space when the focus lerp is
    // scheduled — an unseeded controls.target here teleports the camera
    // by the old-target→planet delta, visually swapping the planet into
    // the former focus's screen position.
    expect(absAfter.distanceTo(absBefore)).toBeLessThan(1e-12);
    expect(h.controls.target.length()).toBeLessThan(1e-9);
  });

  it('unfocus from a planet clamps the floor and detaches the planet system', async () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    await Promise.resolve();
    h.busEvents.length = 0;
    const eye = h.camera.position.distanceTo(h.controls.target);
    h.focus.unfocus({ animate: false });
    expect(h.focus.getFocusedTarget()).toBeNull();
    // Clamp mirrors star unfocus: min(GLOBAL_MIN_DIST_PC, eye) so the
    // controls don't shove the camera outward from the parked pose.
    expect(h.controls.minDistance).toBeLessThanOrEqual(eye);
    expect(h.controls.minDistance).toBeLessThanOrEqual(GLOBAL_MIN_DIST_PC);
    expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'absent' });
    const focusEvent = h.busEvents.find((e) => e.name === 'focus');
    expect(focusEvent).toBeDefined();
    expect(focusEvent!.payload).toBeNull();
  });

  it('setFocus(host star) from a planet focus swaps to the star focus', () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    h.busEvents.length = 0;
    h.focus.setFocus(0);
    expect(h.focus.getFocusedStar()).toBe(0);
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'star', idx: 0 });
    // worldOffset back on the host (origin).
    expect(h.frame.worldOffset.x).toBeCloseTo(0, 8);
    expect(h.busEvents.map((e) => e.name)).toEqual(['focus', 'state']);
  });

  it('a soft-kind focus displaces a planet focus through the full detach path', async () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    await Promise.resolve();
    h.focus.flyTo({ kind: 'cloud', idx: 0 }, { animate: false });
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'cloud', idx: 0 });
    expect(h.controls.minDistance).toBeLessThanOrEqual(GLOBAL_MIN_DIST_PC);
    expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'absent' });
  });

  it('currentFocusTarget round-trips the planet kind geometry', () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    const ft = h.focus.currentFocusTarget()!;
    expect(ft.kind).toBe('planet');
    expect(ft.idx).toBe(idx);
    expect(ft.physicalRadius()).toBeCloseTo(RADIUS_PC, 15);
    // No chart-mode disc for planets — arrival falls back to log-d.
    expect(ft.chartPlateauDistance(-2)).toBeNull();
    const abs = new THREE.Vector3();
    expect(ft.anchorInto(abs)).toBe(true);
    expect(abs.x).toBeCloseTo(AU_PC, 10);
    expect(ft.parkRadius()).toBeGreaterThan(
      minOrbitDistForPlanet(RADIUS_PC, fovMinorRad(h.camera)),
    );
  });

  it('a focused planet is an observe anchor: hard target, focal position, park dist', () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    expect(h.focus.getFocusedHardTarget()).toEqual({ kind: 'planet', idx });
    const out = new THREE.Vector3(9, 9, 9);
    expect(h.focus.focalLocalPositionInto(out)).toBe(true);
    expect(out.length()).toBeLessThan(1e-9);
    expect(h.focus.hardFocusParkDist()).toBeCloseTo(
      parkDistForPlanet(RADIUS_PC, fovMinorRad(h.camera)), 15,
    );
  });

  it('soft kinds are not observe anchors', () => {
    const h = makeHarness();
    h.focus.flyTo({ kind: 'lg', idx: 0 }, { animate: false });
    expect(h.focus.getFocusedHardTarget()).toBeNull();
    expect(h.focus.hardFocusParkDist()).toBeNull();
  });

  it('unfocus from observe on a planet drives the same animated exit stars get', () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    h.setCameraMode('observe');
    h.focus.unfocus();
    expect(h.observe.startExit).toHaveBeenCalledWith({ animate: true, clearFocusOnExit: false });
    expect(h.focus.getFocusedTarget()).toBeNull();
  });

  it('flyTo an unattached planet index is a no-op', () => {
    const h = makeHarness();
    h.busEvents.length = 0;
    h.focus.flyTo({ kind: 'planet', idx: 99 }, { animate: false });
    expect(h.focus.getFocusedTarget()).toBeNull();
    expect(h.busEvents).toEqual([]);
  });

  it('soft-kind flyTo flies OUT to park when the camera sits inside it', () => {
    // A camera inside a boundary shell (Sol inside the Local Bubble /
    // heliopause) must be pushed OUT to the framing distance, not left put
    // — otherwise the back-face-culled wall stays invisible. softProvider
    // centres at (1,2,3) and parks at 1 pc; start the camera 0.1 pc inside.
    const h = makeHarness();
    const dest = new THREE.Vector3(1, 2, 3);
    h.camera.position.copy(dest).add(new THREE.Vector3(0.1, 0, 0));
    h.focus.flyTo({ kind: 'cloud', idx: 0 }, { animate: false });
    expect(h.camera.position.distanceTo(dest)).toBeCloseTo(1, 6);
  });

  it('soft applyFocus tightens minDistance to an AU-scale park (warp-arrival snap-out regression)', () => {
    // Warp / mid-fly arrival parks a soft target via FocusTarget.applyFocus,
    // NOT flyTo. A ~200 AU heliopause parks at ~480 AU ≈ 2.3e-3 pc — inside
    // the 5e-3 pc GLOBAL_MIN_DIST_PC floor. If applyFocus doesn't tighten
    // minDistance, controls.update() at finishWarp snaps the camera straight
    // back out to the floor (~1031 AU).
    const h = makeHarness();
    const auShell: ShellInstance = {
      label: 'Heliopause',
      sid: 1,
      card: { typeLine: 't', size: 's', knownFrom: 'k' },
      centerAbsInto: (out) => { out.set(0, 0, 0); return true; },
      extentPc: () => 200 * AU_PC,
      pick: { labelElementId: 'x', visible: () => true, mesh: () => null },
    };
    h.shells.register('heliopause', auShell); // SHELL_KEYS idx 1
    const park = h.shells.focusParkDistancePc(1);
    expect(park).toBeLessThan(GLOBAL_MIN_DIST_PC);
    // parkRadius reads the park leg where it used to read the viewing
    // distance. The two coincide for every registered shell — 2.4 × extent
    // dominates the AU + extent term above ~0.71 AU and the heliopause is
    // 200 AU — so the switch is a rename at runtime, not a move.
    expect(park).toBe(h.shells.viewingDistancePc(1));

    const ft = h.focus.makeFocusTarget({ kind: 'shell', idx: 1 })!;
    expect(ft.parkRadius()).toBe(park);
    ft.applyFocus();
    expect(h.controls.minDistance).toBeCloseTo(park, 12);
  });

  it('applyFocus on a planet attaches the host system with no emit (warp-arrival path)', async () => {
    // The warp mutates focus at the mid-Fly recentre and defers every event
    // to finishWarp, so applyFocus must move the floor and the planet system
    // silently. One shared implementation now serves all six kinds through
    // the provider's orbitFloor / planetSystemHost legs.
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    const ft = h.focus.makeFocusTarget({ kind: 'planet', idx })!;
    h.busEvents.length = 0;

    ft.applyFocus();
    expect(h.busEvents).toEqual([]);
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'planet', idx });
    expect(h.controls.minDistance)
      .toBeCloseTo(minOrbitDistForPlanet(RADIUS_PC, fovMinorRad(h.camera)), 15);
    await Promise.resolve();
    expect(h.focus.getFocusedPlanetSystem()).toMatchObject({ status: 'ready', value: { hostStarIdx: 0 } });
  });

  it('applyFocus on a soft kind detaches the planet system a hard focus attached', async () => {
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    await Promise.resolve();
    expect(h.focus.getFocusedPlanetSystem().status).toBe('ready');

    h.focus.makeFocusTarget({ kind: 'cloud', idx: 0 })!.applyFocus();
    expect(h.focus.getFocusedTarget()).toEqual({ kind: 'cloud', idx: 0 });
    // planetSystemHost is null for a soft kind, so the shared leg detaches
    // where the retired factories relied on a hard→soft branch.
    expect(h.focus.getFocusedPlanetSystem()).toEqual({ status: 'absent' });
    expect(h.controls.minDistance).toBe(GLOBAL_MIN_DIST_PC);
  });

  it('refreshOrbitFloor re-solves a focused planet floor after an FOV change', () => {
    // The floor is an angular solve, so an FOV change or a viewport resize
    // has to re-run it for whichever kind is focused — not just for a star.
    const h = makeHarness();
    const idx = attachTestPlanet(h);
    h.focus.flyTo({ kind: 'planet', idx }, { animate: false });
    const before = h.controls.minDistance;

    h.camera.fov = 20;
    h.camera.updateProjectionMatrix();
    h.focus.refreshOrbitFloor();

    const expected = minOrbitDistForPlanet(RADIUS_PC, fovMinorRad(h.camera));
    expect(expected).toBeGreaterThan(before * 2);
    expect(h.controls.minDistance).toBeCloseTo(expected, 15);
  });
});
