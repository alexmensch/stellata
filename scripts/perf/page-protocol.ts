// Every page.evaluate this folder makes — boot, settle, probes, priceFrame —
// the --url preflight, and visitSettled, the per-vantage visit survivors.ts
// and pipelines/ share. See README.md.

import type { Browser, BrowserContext, Page } from 'playwright';
import type {
  PriceFrameOptions, PriceFrameRow,
} from '../../src/client/debug/frame-cost/frame-cost';
import type { PassToggle } from '../../src/client/debug/frame-cost/passes/passes';
import type { FramePacing } from '../../src/client/scene/frame-loop/frame-loop';
import type { Stellata } from '../../src/client/stellata';
import { GATE_ELEMENT_ID } from '../../src/client/webgpu/gate/gate-advice-pure';
import type { PassCounter } from './dwell/dwell-pure';
import { GATE_BOOT_PREFIX, bootFailure } from './run-pure';
import type { AdapterProbe, Viewport, WebGlProbe, WebGpuProbe } from './schema';
import type { Backend } from './scenarios';
import { settleVerdict, type GateSnapshot } from './settle-pure';

export type PerfWindow = Readonly<Required<DevConsoleGlobals>>;

export class BootError extends Error {}
export class SettleTimeout extends Error {}

/** The switches every Chromium this folder launches needs to reach a real
 *  GPU adapter. Composed with any `--chrome-arg` the caller typed. */
export const DEFAULT_CHROME_ARGS = ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu'];
const REACHABILITY_TIMEOUT_MS = 5000;

/** Why `url` cannot be served from, or null when it can. */
export async function unreachableUrl(url: string): Promise<string | null> {
  let reason: string;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REACHABILITY_TIMEOUT_MS) });
    if (response.ok) return null;
    reason = `HTTP ${response.status}`;
  } catch (e) {
    reason = (e as Error).message;
  }
  return `${url} is not reachable (${reason}). Nothing here starts a dev server — point --url at the one that is running.`;
}

export const BOOT_TIMEOUT_MS = 120_000;
export const SETTLE_TIMEOUT_MS = 120_000;

export const DISMISSAL_SEEDS = {
  localStorage: { 'stellata.info-dismissed': '1' },
  sessionStorage: { 'stellata.mobile-advisory-dismissed': '1' },
} as const;

export async function seedDismissals(context: BrowserContext): Promise<void> {
  await context.addInitScript((seeds) => {
    for (const [k, v] of Object.entries(seeds.localStorage)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(seeds.sessionStorage)) sessionStorage.setItem(k, v);
  }, DISMISSAL_SEEDS);
}

export interface BootOptions {
  readonly backend: Backend;
  readonly timeoutMs: number;
}

export async function bootScenario(page: Page, url: string, { backend, timeoutMs }: BootOptions): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
  // The gate is read FIRST because it hides the boot's elements rather than
  // removing them: #loading survives with display:none, so every predicate
  // below stays false and the wait would run out its timeout instead.
  const outcome = await page.waitForFunction((gate) => {
    const mounted = document.getElementById(gate.id);
    if (mounted !== null) return `${gate.prefix}${mounted.dataset.verdict ?? 'unknown'}`;
    const status = document.getElementById('loading-status')?.textContent ?? '';
    if (status.startsWith('Error:')) return status;
    const w = window as unknown as Partial<PerfWindow>;
    const booted = document.getElementById('loading') === null && w.debug !== undefined && w.stellata !== undefined;
    return booted ? 'ok' : null;
  }, { id: GATE_ELEMENT_ID, prefix: GATE_BOOT_PREFIX }, { timeout: timeoutMs, polling: 250 }).catch(async (e: unknown) => {
    if (!(e instanceof Error && e.name === 'TimeoutError')) throw e;
    const status = await page.evaluate(() => document.getElementById('loading-status')?.textContent ?? '(no #loading-status)');
    throw new BootError(`not booted after ${timeoutMs} ms — loading status "${status.trim()}"`);
  });
  const failure = bootFailure((await outcome.jsonValue()) as string);
  if (failure !== null) throw new BootError(failure);

  const booted = await page.evaluate(() =>
    (window as unknown as PerfWindow).stellata.webgpu !== null);
  if (!booted) {
    throw new BootError(
      `the ${backend} page came up without a seam` +
      ' — a mislabelled measurement is worse than none',
    );
  }
}

export function readGateSnapshot(page: Page): Promise<GateSnapshot> {
  return page.evaluate(() => {
    const s = (window as unknown as PerfWindow).stellata;
    const gate = s.renderGate.debugState;
    return {
      now: performance.now(),
      holds: gate.holds,
      lastActiveMs: gate.lastActiveMs,
      lastWakeReason: gate.lastWake?.reason ?? null,
      transition: s.isCameraTransitionActive(),
    };
  });
}

export interface SettleOptions {
  readonly quietMs: number;
  readonly timeoutMs: number;
  readonly pollMs?: number;
}

export async function awaitSettle(page: Page, { quietMs, timeoutMs, pollMs = 250 }: SettleOptions): Promise<number> {
  const started = Date.now();
  for (;;) {
    const verdict = settleVerdict(await readGateSnapshot(page), quietMs);
    if (verdict.settled) return Date.now() - started;
    if (Date.now() - started > timeoutMs) {
      throw new SettleTimeout(`not settled after ${timeoutMs} ms — stuck on ${verdict.stuckOn}: ${verdict.detail}`);
    }
    await page.waitForTimeout(pollMs);
  }
}

/** The settle the non-clock instruments wait for; no timing rides on it. */
export const NON_CLOCK_QUIET_MS = 1500;

export interface SettledVisit {
  readonly page: Page;
  readonly settleMs: number;
}

export interface VisitOptions {
  readonly viewport: Viewport;
  /** Runs on the fresh page before it navigates, so a listener sees the boot. */
  readonly beforeBoot?: (page: Page) => void;
}

/** One canon vantage in its own context: boot, settle, `read`, close. */
export async function visitSettled<T>(
  browser: Browser,
  url: string,
  { viewport, beforeBoot }: VisitOptions,
  read: (visit: SettledVisit) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.dpr,
  });
  try {
    await seedDismissals(context);
    const page = await context.newPage();
    beforeBoot?.(page);
    await bootScenario(page, url, { backend: 'webgpu', timeoutMs: BOOT_TIMEOUT_MS });
    const settleMs = await awaitSettle(page, { quietMs: NON_CLOCK_QUIET_MS, timeoutMs: SETTLE_TIMEOUT_MS });
    return await read({ page, settleMs });
  } finally {
    await context.close();
  }
}

/** Resolves once the device has finished every submitted command and a task
 *  has run after it, so a device error dispatched late has been logged. */
export function drainDevice(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const renderer = (window as unknown as PerfWindow).stellata.renderer as unknown as {
      backend: { device: { queue: { onSubmittedWorkDone(): Promise<void> } } };
    };
    await renderer.backend.device.queue.onSubmittedWorkDone();
    await new Promise((done) => { setTimeout(done, 0); });
  });
}

export function probeAdapters(page: Page): Promise<AdapterProbe> {
  return page.evaluate(async () => {
    const s = (window as unknown as PerfWindow).stellata;
    const gl = document.createElement('canvas').getContext('webgl2') as WebGL2RenderingContext | null;
    let webgl: WebGlProbe | null = null;
    if (gl !== null) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      webgl = {
        renderer: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
        vendor: String(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
        timerQuery: gl.getExtension('EXT_disjoint_timer_query_webgl2') !== null,
      };
      // The instrument must not leave a second GPU context alive in the
      // page whose frame it is about to price.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    type AdapterLike = { readonly info?: Record<string, unknown>; readonly isFallbackAdapter?: boolean };
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<AdapterLike | null> } }).gpu;
    const adapter = gpu ? await gpu.requestAdapter() : null;
    let webgpu: WebGpuProbe | null = null;
    if (adapter !== null) {
      const info = adapter.info ?? {};
      webgpu = {
        vendor: String(info.vendor ?? ''),
        architecture: String(info.architecture ?? ''),
        device: String(info.device ?? ''),
        description: String(info.description ?? ''),
        isFallbackAdapter: Boolean(info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false),
        timestampsAvailable: s.webgpu?.timestampsAvailable ?? null,
      };
    }
    return { webgl, webgpu };
  });
}

// Page functions hold no inner named helpers: tsx wraps those in a `__name`
// call that does not exist once Playwright serialises the body into the page.
export function probeRafDeltas(page: Page, frames: number): Promise<number[]> {
  return page.evaluate(async (count) => {
    let last = await new Promise<number>((r) => requestAnimationFrame(r));
    const deltas: number[] = [];
    for (let i = 0; i < count; i++) {
      const now = await new Promise<number>((r) => requestAnimationFrame(r));
      deltas.push(now - last);
      last = now;
    }
    return deltas;
  }, frames);
}

export function readDrawingBuffer(page: Page): Promise<{ width: number; height: number }> {
  return page.evaluate(() => {
    const canvas = (window as unknown as PerfWindow).stellata.renderer.domElement;
    return { width: canvas.width, height: canvas.height };
  });
}

/** Star records the page loaded, off the catalogue binary's own header —
 *  the scene every star pass draws. Null where the field is not a number,
 *  which a comparison refuses rather than treating as any particular scene. */
export function readRecordCount(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const count = (window as unknown as PerfWindow).stellata.catalog.count;
    return typeof count === 'number' && Number.isFinite(count) ? count : null;
  });
}

export interface DifferentialSetup {
  /** Roster passes switched off before the sweep and restored after it, in a
   *  `finally` outside priceFrame's own. */
  readonly preDisable: readonly string[];
  /** Hold the adaptation measurement unparked for the sweep
   *  (`/src/client/hdr/exposure/park/README.md#the-lever`). */
  readonly noPark: boolean;
  /** Refill the per-star A_V cache every frame, which a parked camera
   *  otherwise skips (`/src/client/debug/frame-cost/passes/README.md#the-extinction-rows`).
   * */
  readonly forceRecompute: boolean;
  /** Where the dev server serves the pass roster from. */
  readonly toggleModuleUrl: string;
}

/**
 * The priceFrame sweep, under any pre-conditions the run asked for. A
 * pre-disabled pass that is not active at this vantage throws rather than
 * silently pricing the frame it was meant to remove from — the same rule the
 * round trip applies.
 */
export function runDifferential(
  page: Page,
  options: PriceFrameOptions,
  setup: DifferentialSetup,
): Promise<PriceFrameRow[]> {
  return page.evaluate(async ({ o, setup: p }) => {
    const w = window as unknown as PerfWindow;
    const restores: (() => void)[] = [];
    try {
      if (p.forceRecompute) {
        const forcedWas = w.stellata.extinction.isRecomputeForced();
        w.stellata.extinction.setRecomputeForced(true);
        restores.push(() => w.stellata.extinction.setRecomputeForced(forcedWas));
      }
      if (p.preDisable.length > 0) {
        const mod = await import(p.toggleModuleUrl) as {
          buildPassToggles(stellata: Stellata): PassToggle[];
        };
        const toggles = mod.buildPassToggles(w.stellata);
        for (const key of p.preDisable) {
          const toggle = toggles.find((t) => t.key === key);
          if (toggle === undefined) throw new Error(`no pass '${key}' in the priceFrame roster`);
          if (!toggle.present()) {
            throw new Error(`'${key}' is not active at this vantage — nothing to pre-disable`);
          }
          restores.push(toggle.disable());
        }
      }
      if (p.noPark) {
        const parkWas = w.stellata.adaptation.isParkEnabled();
        w.stellata.adaptation.setParkEnabled(false);
        restores.push(() => w.stellata.adaptation.setParkEnabled(parkWas));
      }
      return await w.debug.priceFrame(o);
    } finally {
      for (const restore of restores.reverse()) restore();
    }
  }, { o: options, setup });
}

export interface DwellParams {
  readonly frames: number;
  readonly warmupFrames: number;
  /** Where the dev server serves the sample module from. The stream has no
   *  window surface, so the dwell reaches it through the module graph. */
  readonly samplesModuleUrl: string;
  /** Rendered frames between statistic readbacks, held there from before
   *  the warmup until the restore (`dwell/README.md`). */
  readonly readbackEvery: number;
  /** Refill the per-star A_V cache every timed frame, so `computePasses`
   *  counts the kernel a parked camera skips
   *  (`/src/client/debug/frame-cost/passes/README.md#the-extinction-rows`). */
  readonly forceRecompute: boolean;
  /** Set on the frame loop from before the warmup until the restore
   *  (`dwell/README.md#pacing`). */
  readonly pacing: FramePacing;
}

export interface DwellRaw {
  readonly deltasMs: number[];
  readonly gpuMs: number[];
  readonly computeMs: number[];
  readonly cpuMs: number[];
  readonly gpuNote: string;
  readonly passCounts: Record<PassCounter, number[]> | null;
  readonly passNote: string;
  readonly readbackPerFrame: number;
  readonly effectiveLimitMag: number;
  readonly dm: number;
  readonly rateBefore: number;
  /** The rate the timed frames actually ran at, sampled before the restore.
   *  Zero unless something outside the dwell moved the clock mid-measurement. */
  readonly rateDuring: number;
  /** Holds live before the dwell took its own, so a hold the page already
   *  owned (an open debug panel takes one) does not read as a leak. */
  readonly holdsBefore: number;
}

/**
 * Dwell on the live frame under a render-gate hold, with the simulation
 * clock stopped, the exposure pinned where the warmup left it and the
 * statistic readback held at one frame in `readbackEvery` — the
 * differential's own three preconditions
 * (`/src/client/debug/frame-cost/README.md#preconditions`) plus the one a
 * whole-frame median at a two-class vantage needs (`dwell/README.md`).
 *
 * rAF deltas are the primary metric because they are the one clock every
 * adapter supplies — `timestamp-query` is an optional feature — and every
 * archived pin was recorded on them. The WebGPU timestamp stream rides
 * alongside where it is sound, as a second opinion on the same frames
 * rather than a replacement: the two are different instruments and are
 * never differenced against each other.
 *
 * The pass counts wrap `GPUQueue.submit` and the two `GPUCommandEncoder`
 * begin-pass methods on their prototypes for the timed frames only, and
 * put the originals back in the same `finally` as the other restores.
 * Prototype members are assigned rather than declared as helpers because
 * tsx wraps a named inner function in `__name`, which does not exist once
 * the body is serialised into the page.
 */
export function runDwell(page: Page, params: DwellParams): Promise<DwellRaw> {
  return page.evaluate(async (p) => {
    const s = (window as unknown as PerfWindow).stellata;
    const gpuMs: number[] = [];
    const computeMs: number[] = [];
    const cpuMs: number[] = [];
    let offCpu: (() => void) | null = null;
    let stopGpu: (() => void) | null = null;
    let stopCompute: (() => void) | null = null;
    let gpuNote: string;

    type Proto = Record<string, unknown>;
    const g = globalThis as unknown as Record<string, { prototype: Proto } | undefined>;
    const queueProto = g.GPUQueue?.prototype;
    const encoderProto = g.GPUCommandEncoder?.prototype;
    const live = { submits: 0, commandBuffers: 0, renderPasses: 0, computePasses: 0 };
    const perFrame: Record<PassCounter, number[]> = {
      submits: [], commandBuffers: [], renderPasses: [], computePasses: [],
    };
    let passNote = 'no GPUQueue / GPUCommandEncoder prototype on this page';
    let origSubmit: unknown = null;
    let origRenderPass: unknown = null;
    let origComputePass: unknown = null;
    // Member-assigned, for the same `__name` reason as the prototype members
    // below: tsx names an arrow in an object literal too.
    const pace = {} as { nextFrame: () => Promise<number> };
    pace.nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));
    let frameWaiter: ((now: number) => void) | null = null;
    let offFrame: (() => void) | null = null;

    try {
      const samples = await import(p.samplesModuleUrl) as {
        gpuFrameSamplesAreSound(): boolean;
        gpuComputeSamplesAreSound(): boolean;
        onGpuFrameSample(fn: (ms: number) => void): () => void;
        onGpuComputeSample(fn: (ms: number) => void): () => void;
      };
      const renderSound = samples.gpuFrameSamplesAreSound();
      const computeSound = samples.gpuComputeSamplesAreSound();
      if (renderSound) stopGpu = samples.onGpuFrameSample((ms) => gpuMs.push(ms));
      if (computeSound) stopCompute = samples.onGpuComputeSample((ms) => computeMs.push(ms));
      const unsound = 'resolved durations no frame can have';
      if (renderSound && computeSound) gpuNote = 'subscribed, render and compute';
      else if (renderSound) gpuNote = `subscribed, render only — the compute pool ${unsound}`;
      else if (computeSound) gpuNote = `subscribed, compute only — the render pool ${unsound}`;
      else gpuNote = `timestamp-query granted but both pools ${unsound}`;
    } catch (e) {
      gpuNote = `${p.samplesModuleUrl} did not load (${(e as Error).message})`;
    }

    const clock = s.timeClock;
    const cadence = s.reduction.readbackCadence;
    const readbackEveryBefore = cadence.every;
    const recomputeForcedBefore = s.extinction.isRecomputeForced();
    const rateBefore = clock.getRate();
    const holdsBefore = s.renderGate.debugState.holds;
    const releaseHold = s.renderGate.hold();
    const deltasMs: number[] = [];
    let readbacks = 0;
    let effectiveLimitMag = 0;
    let dm = 0;
    // Sampled before the finally restores. A rate read back after the same
    // block wrote it could only ever fail if setRate itself refused; read
    // here it answers the question worth asking — did anything move the
    // clock while the frames being timed were drawn.
    let rateDuring = 0;
    try {
      // Inside the try: the restore is in its finally, so the wrap must not
      // be reachable without it.
      if (queueProto !== undefined && encoderProto !== undefined) {
        origSubmit = queueProto.submit;
        origRenderPass = encoderProto.beginRenderPass;
        origComputePass = encoderProto.beginComputePass;
        const submit = origSubmit as (this: unknown, b: readonly unknown[]) => void;
        const renderPass = origRenderPass as (this: unknown, d: unknown) => unknown;
        const computePass = origComputePass as (this: unknown, d?: unknown) => unknown;
        queueProto.submit = function (this: unknown, buffers: readonly unknown[]) {
          live.submits += 1;
          live.commandBuffers += buffers.length;
          return submit.call(this, buffers);
        };
        encoderProto.beginRenderPass = function (this: unknown, descriptor: unknown) {
          live.renderPasses += 1;
          return renderPass.call(this, descriptor);
        };
        encoderProto.beginComputePass = function (this: unknown, descriptor?: unknown) {
          live.computePasses += 1;
          return computePass.call(this, descriptor);
        };
        passNote = 'counted on GPUQueue.submit and GPUCommandEncoder.beginRenderPass/beginComputePass';
      }
      if (rateBefore !== 0) clock.setRate(0);
      // Before the warmup, so the frames being timed are drawn at a cadence
      // the page has already been running.
      cadence.every = p.readbackEvery;
      s.extinction.setRecomputeForced(p.forceRecompute);
      if (p.pacing === 'gpu') {
        offFrame = s.on('frame', () => {
          const resolve = frameWaiter;
          frameWaiter = null;
          resolve?.(performance.now());
        });
        pace.nextFrame = () => new Promise<number>((r) => { frameWaiter = r; });
        s.framePacing.setPacing('gpu');
      }
      for (let f = 0; f < p.warmupFrames; f++) {
        await pace.nextFrame();
      }
      s.adaptation.setHeld(true);
      dm = s.adaptation.getDm();
      gpuMs.length = 0;
      computeMs.length = 0;
      const readbacksBefore = s.reduction.readbackRequests;
      let last = await pace.nextFrame();
      offCpu = s.framePacing.onRenderedTick((ms) => { cpuMs.push(ms); });
      live.submits = 0;
      live.commandBuffers = 0;
      live.renderPasses = 0;
      live.computePasses = 0;
      for (let f = 0; f < p.frames; f++) {
        const now = await pace.nextFrame();
        deltasMs.push(now - last);
        last = now;
        perFrame.submits.push(live.submits);
        perFrame.commandBuffers.push(live.commandBuffers);
        perFrame.renderPasses.push(live.renderPasses);
        perFrame.computePasses.push(live.computePasses);
        live.submits = 0;
        live.commandBuffers = 0;
        live.renderPasses = 0;
        live.computePasses = 0;
      }
      readbacks = s.reduction.readbackRequests - readbacksBefore;
      effectiveLimitMag = s.exposure.getEffectiveLimitMag(s.filters.getFilter().chart);
    } finally {
      rateDuring = clock.getRate();
      s.framePacing.setPacing('raf');
      offFrame?.();
      offCpu?.();
      cadence.every = readbackEveryBefore;
      s.extinction.setRecomputeForced(recomputeForcedBefore);
      stopGpu?.();
      stopCompute?.();
      if (origSubmit !== null && queueProto !== undefined && encoderProto !== undefined) {
        queueProto.submit = origSubmit;
        encoderProto.beginRenderPass = origRenderPass;
        encoderProto.beginComputePass = origComputePass;
      }
      s.adaptation.setHeld(false);
      if (rateDuring !== rateBefore) clock.setRate(rateBefore);
      releaseHold();
    }

    return {
      deltasMs,
      gpuMs,
      computeMs,
      cpuMs,
      gpuNote,
      passCounts: origSubmit !== null ? perFrame : null,
      passNote,
      readbackPerFrame: readbacks / p.frames,
      effectiveLimitMag,
      dm,
      rateBefore,
      rateDuring,
      holdsBefore,
    };
  }, params);
}

export interface RoundTripParams {
  /** A priceFrame pass key, or the idle sentinel the caller passes through
   *  for the time-matched control. */
  readonly pass: string;
  readonly idleKey: string;
  readonly offFrames: number;
  readonly settleFrames: number;
  /** Where the dev server serves the pass roster from: `buildPassToggles`,
   *  reached through the module graph. */
  readonly toggleModuleUrl: string;
}

/**
 * Between two dwells: hold the render gate, stop the clock and pin the
 * exposure exactly as priceFrame does around its own disabled dwell, apply
 * the pass's own toggle, render `offFrames`, restore it, render
 * `settleFrames`, and put every precondition back. The idle key does the
 * same frames with nothing toggled. Throws if the pass is not in the
 * roster or not active at this vantage — a round trip of nothing is not a
 * control, it is the idle case wearing a pass's name.
 */
export function runRoundTrip(page: Page, params: RoundTripParams): Promise<void> {
  return page.evaluate(async (p) => {
    const s = (window as unknown as PerfWindow).stellata;
    const clock = s.timeClock;
    const rateBefore = clock.getRate();
    const releaseHold = s.renderGate.hold();
    let restore: (() => void) | null = null;
    try {
      if (rateBefore !== 0) clock.setRate(0);
      s.adaptation.setHeld(true);
      if (p.pass !== p.idleKey) {
        const mod = await import(p.toggleModuleUrl) as {
          buildPassToggles(stellata: Stellata): PassToggle[];
        };
        const toggle = mod.buildPassToggles(s).find((t) => t.key === p.pass);
        if (toggle === undefined) throw new Error(`no pass '${p.pass}' in the priceFrame roster`);
        if (!toggle.present()) {
          throw new Error(`'${p.pass}' is not active at this vantage — nothing to round-trip`);
        }
        restore = toggle.disable();
      }
      for (let f = 0; f < p.offFrames; f++) {
        await new Promise((r) => requestAnimationFrame(r));
      }
      restore?.();
      restore = null;
      for (let f = 0; f < p.settleFrames; f++) {
        await new Promise((r) => requestAnimationFrame(r));
      }
    } finally {
      restore?.();
      s.adaptation.setHeld(false);
      if (clock.getRate() !== rateBefore) clock.setRate(rateBefore);
      releaseHold();
    }
  }, params);
}

/**
 * Clock rate and hold count read from OUTSIDE the dwell, so the restore is
 * checked by something other than the block that performed it.
 */
export function readRestoreState(page: Page): Promise<{ holds: number; clockRate: number }> {
  return page.evaluate(() => {
    const s = (window as unknown as PerfWindow).stellata;
    return { holds: s.renderGate.debugState.holds, clockRate: s.timeClock.getRate() };
  });
}
