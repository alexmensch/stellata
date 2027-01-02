// Per-frame field that walks binary relations + perturbs star-pipeline
// positions. See /src/client/binaries/README.md#tier-mapping + LOD.

import * as THREE from 'three';
import { ARCSEC_TO_RAD } from '../../astro-core/astronomy-constants';
import { tToJdUt } from '../solar-system/time/time';
import type { DrawCutoffMag } from '../hdr/exposure/exposure-epoch';
import { julianYearOfJd } from '../../astro-core/precession';
import { advancedPositionInto, writeAdvancedLocal } from '../loaders/epoch-advance-pure';
import { type BinariesData, type BinaryRelation } from './binaries-loader';
import { slotDependencyRelationSet } from './focal-chain';
import {
  buildOrbitRelationCaches,
  evaluateOrbitRelationDeltaPc,
  orbitMemberSlots,
  type OrbitRelationCache,
} from './orbit-relation-cache';
import { DirtyItemUploader } from '../util/attribute-upload';
import {
  SUB_PIXEL_THRESHOLD_PX,
  VISIBILITY_HORIZON_PC,
} from './binary-tuning';
import { apparentMagnitude } from '../../astro-core/perceptual-magnitude';
import { recordHasLight } from '../../catalog-format/record/catalog-pure';
import {
  CADENCE_REPORT_STILL,
  fasterRate,
  type CadenceReport,
} from '../render-gate/cadence/clock-cadence-pure';
import type { CadenceCtx } from '../scene/scene-layer';
import { angleBetweenRad } from '../../astro-core/angles';

export interface BinaryOrbitFieldOptions {
  binaries: BinariesData;
  /** Length `catalog.count * 3`, read-only inside this field. The pair's
   *  RELATIVE offset never comes from subtracting two of these slots — it
   *  rides `OrbitRelationCache.baseDiffPc` + ΔR(t). */
  absolutePositions: Float32Array;
  /** Immutable J2016.0 catalog baseline (count × 3) + per-star space-motion
   *  velocities (pc/yr). Relations reset their local slots from these in
   *  float64 via `writeAdvancedLocal` rather than from the float32
   *  `absolutePositions`. See README.md#walk-active-lod. */
  basePositions: Float32Array;
  velocities: Float32Array;
  /** Catalog-wide absolute magnitudes, length = catalog.count. Drives
   *  the per-relation primary-visibility LOD. */
  absoluteMags: Float32Array;
  /** Catalog record flags, length = catalog.count. */
  flags: Uint8Array;
  /** The star pipeline's `iPosition` attribute backs this buffer. Mutated
   *  in place each frame for active relations. */
  localPositions: Float32Array;
  /** 1.0 means the close-range disc + core depth-mask passes skip this
   *  instance; the additive glow pass still runs so the two near-coincident
   *  point sources sum brightness correctly. Mutated in place each frame. */
  compositeSuppress: Float32Array;
  /** Star-pipeline attributes the field flushes after each update(). */
  iPositionAttr: THREE.BufferAttribute;
  iCompositeSuppressAttr: THREE.BufferAttribute;
}

const DELTA_OUT: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };
const SYSTEM_XYZ: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };

interface LiveSlot { x: number; y: number; z: number; gen: number }

export class BinaryOrbitField {
  private opts: BinaryOrbitFieldOptions;
  private worldOffset = new THREE.Vector3();
  private relations: OrbitRelationCache[] = [];
  private positionUploader: DirtyItemUploader;
  private suppressUploader: DirtyItemUploader;

  // Rebuilt only when the focal index changes. Members bypass all LOD
  // gates so the focal-frame ride reads a continuous position.
  private focalDepRelIdx = new Set<number>();
  private focalDepIdx: number | null = null;
  private readonly walkOrder: readonly number[];
  /** Per cache slot: the member whose magnitude gates the pair, or -1 when
   *  neither member has light. README.md#walk-active-lod. */
  private readonly gateStar: Int32Array;
  /** README.md#walk-active-lod. */
  private readonly mergesWhenCollapsed: Uint8Array;
  // liveAbsoluteInto's replay slots, retained across calls; an entry whose
  // `gen` is not the current call's has not been reset for it yet.
  private slotLive = new Map<number, LiveSlot>();
  private slotLiveGen = 0;

  // Static-frame skip state. When the previous update() evaluated zero
  // Kepler relations (everything gated out or sub-pixel-suppressed),
  // every buffer write is a pure function of the inputs below — an
  // update() with identical inputs would rewrite identical values, so
  // both the walk and the attribute re-uploads are skipped. Poisoned so
  // the first update() always runs; recenter()/markBaselinesDirty()
  // re-poison when the baselines the writes derive from move.
  private baselinesDirty = true;
  private lastKeplerCount = -1;
  private lastActiveCount = 0;
  // Cadence state, all in relation-index space and all written by the
  // walk. `relDelta` is this frame's ΔR per relation and `prevRelDelta`
  // the last rendered frame's, so differencing them gives the pair's own
  // sweep rate — the quantity the walk already computed, rather than the
  // periapsis peak the LOD gate happens to hold.
  private relDelta: Float64Array;
  private prevRelDelta: Float64Array;
  /** 1 once a walk has written `relDelta` for that cache slot. Zero-init
   *  fails the first read, so `relationOffsetPcInto` cannot hand out the
   *  zero vector as if it were an evaluated ΔR. */
  private relDeltaWritten: Uint8Array;
  private readonly cacheSlotByRelationIdx: Map<number, number>;
  /** Relations that ran Kepler this frame, in walk order. Exactly the set
   *  that moves anything on screen: gated-out and sub-pixel-suppressed
   *  relations never reach the split. */
  private activeRelations: number[] = [];
  /** In `memberOrdinal` order, as the last rendered frame drew them. */
  private prevMemberLocal: Float64Array;
  private readonly memberOrdinal: Map<number, number>;
  /** False for one frame after a wholesale rewrite of `localPositions`
   *  (epoch re-advance, recentre): the snapshot then predates a step no
   *  pair actually swept, and reading it would report a violation for the
   *  gate doing its job. */
  private memberSnapshotValid = false;
  private observedUsable = false;
  // Every registry entry drawing member-anchored content shares one walk
  // per frame — the orbit paths, the star cluster mirror, the figures.
  private cadenceCacheFrame = -1;
  private cadenceCache: CadenceReport = CADENCE_REPORT_STILL;
  private lastCamPos = new THREE.Vector3(NaN, NaN, NaN);
  private lastDrawCutoffMag = NaN;
  private lastViewportPx = NaN;
  private lastFovYRad = NaN;
  private lastFocalIdx: number | null = null;

  constructor(opts: BinaryOrbitFieldOptions) {
    this.opts = opts;
    this.relations = buildOrbitRelationCaches(
      opts.binaries,
      opts.absolutePositions,
    );
    this.walkOrder = this.relations.map((rc) => rc.relationIdx);
    this.gateStar = Int32Array.from(this.relations, (rc) => {
      const r = opts.binaries.relations[rc.relationIdx];
      if (recordHasLight(opts.flags[r.primaryIdx])) return r.primaryIdx;
      if (recordHasLight(opts.flags[r.secondaryIdx])) return r.secondaryIdx;
      return -1;
    });
    this.mergesWhenCollapsed = Uint8Array.from(this.relations, (rc) => {
      const r = opts.binaries.relations[rc.relationIdx];
      return recordHasLight(opts.flags[r.primaryIdx]) && recordHasLight(opts.flags[r.secondaryIdx])
        ? 1 : 0;
    });
    const memberSlots = orbitMemberSlots(this.relations, opts.binaries);
    this.positionUploader = new DirtyItemUploader(opts.iPositionAttr, memberSlots);
    this.suppressUploader = new DirtyItemUploader(opts.iCompositeSuppressAttr, memberSlots);
    this.relDelta = new Float64Array(this.relations.length * 3);
    this.prevRelDelta = new Float64Array(this.relations.length * 3);
    this.relDeltaWritten = new Uint8Array(this.relations.length);
    this.cacheSlotByRelationIdx = new Map();
    for (let i = 0; i < this.relations.length; i++) {
      this.cacheSlotByRelationIdx.set(this.relations[i].relationIdx, i);
    }
    this.memberOrdinal = new Map();
    for (let i = 0; i < memberSlots.length; i++) this.memberOrdinal.set(memberSlots[i], i);
    this.prevMemberLocal = new Float64Array(memberSlots.length * 3);
  }

  /** Lets the tests iterate orbital pairs without re-parsing
   *  binaries.bin. */
  get cachedRelations(): readonly OrbitRelationCache[] {
    return this.relations;
  }

  /** Refresh the world-origin offset used to convert absolute positions
   *  to local-frame each frame. `BinariesAttachment`'s recenter leg calls this so
   *  the next `update()` writes positions in the new local frame.
   *  Cheap — just a vector copy; per-frame work already pulls the
   *  offset for every active relation. */
  recenter(newOrigin: Readonly<THREE.Vector3>): void {
    this.worldOffset.copy(newOrigin);
    this.baselinesDirty = true;
    this.memberSnapshotValid = false;
  }

  /** Force the next update() to walk + re-upload even when the static-
   *  frame skip would otherwise fire. The integration shell calls this
   *  whenever it rewrites `localPositions` wholesale (epoch re-advance,
   *  origin recentre) — those writes park every slot at its bare
   *  baseline, and the walk must re-apply the suppressed secondaries'
   *  `baseDiffPc` placements on top. */
  markBaselinesDirty(): void {
    this.baselinesDirty = true;
    this.memberSnapshotValid = false;
  }

  /** Per-frame walk + perturbation pass.
   *
   *  - `drawCutoffMag` is the faintest magnitude the render style draws
   *    (`drawCutoffMag` in exposure-epoch.ts) — relations whose primary is
   *    fainter skip Kepler eval and composite suppression entirely.
   *  - `viewportPx` is the GL canvas's pixel height; `fovYRad` the
   *    camera's vertical field of view. Together they convert an angle
   *    in radians to pixels: `pxPerRad = viewportPx / fovYRad`.
   *
   *  Returns the count of relations that cleared the magnitude + horizon
   *  visibility filters this frame, including those collapsed by the
   *  screen-separation gate. Surfaced for test assertions on the LOD
   *  cascade; the runtime caller ignores it. */
  update(
    t: number,
    cameraPos: Readonly<THREE.Vector3>,
    drawCutoffMag: DrawCutoffMag,
    viewportPx: number,
    fovYRad: number,
    focalIdx: number | null = null,
  ): number {
    if (
      !this.baselinesDirty
      && this.lastKeplerCount === 0
      && focalIdx === this.lastFocalIdx
      && drawCutoffMag === this.lastDrawCutoffMag
      && viewportPx === this.lastViewportPx
      && fovYRad === this.lastFovYRad
      && cameraPos.equals(this.lastCamPos)
    ) {
      return this.lastActiveCount;
    }

    // Freeze what the last rendered frame drew before the reset loop
    // overwrites it. Both snapshots are read only by `cadenceReport`.
    const local0 = this.opts.localPositions;
    for (const [slot, ordinal] of this.memberOrdinal) {
      this.prevMemberLocal[ordinal * 3 + 0] = local0[slot * 3 + 0];
      this.prevMemberLocal[ordinal * 3 + 1] = local0[slot * 3 + 1];
      this.prevMemberLocal[ordinal * 3 + 2] = local0[slot * 3 + 2];
    }
    this.prevRelDelta.set(this.relDelta);
    const observedUsable = this.memberSnapshotValid;
    this.memberSnapshotValid = true;
    this.observedUsable = observedUsable;
    this.activeRelations.length = 0;

    const tJd = tToJdUt(t);
    this.ensureFocalDeps(focalIdx);
    let keplerCount = 0;
    const pxPerRad = viewportPx / Math.max(fovYRad, 1e-9);
    const wox = this.worldOffset.x;
    const woy = this.worldOffset.y;
    const woz = this.worldOffset.z;
    const base = this.opts.basePositions;
    const vel = this.opts.velocities;
    const epochJyr = julianYearOfJd(tJd);
    const local = this.opts.localPositions;
    const suppress = this.opts.compositeSuppress;
    const absMags = this.opts.absoluteMags;
    let activeCount = 0;

    for (let i = 0; i < this.relations.length; i++) {
      const rc = this.relations[i];
      const r = this.opts.binaries.relations[rc.relationIdx];
      const pIdx = r.primaryIdx;
      const sIdx = r.secondaryIdx;

      // Reset to the systemic baseline (minus worldOffset) and clear
      // suppress so transient active→inactive transitions don't leave stale
      // state behind. This also restores the parent-perturbation baseline
      // for hierarchical walks — the inner-pair pass below ADDs onto the
      // slot the outer pass wrote first. README.md#walk-active-lod.
      writeAdvancedLocal(base, vel, epochJyr, pIdx * 3, wox, woy, woz, local);
      writeAdvancedLocal(base, vel, epochJyr, sIdx * 3, wox, woy, woz, local);
      suppress[sIdx] = 0;
    }

    for (let i = 0; i < this.relations.length; i++) {
      const rc = this.relations[i];
      const r = this.opts.binaries.relations[rc.relationIdx];
      const pIdx = r.primaryIdx;
      const sIdx = r.secondaryIdx;
      const pBase = pIdx * 3;
      const sBase = sIdx * 3;

      // Primary's CURRENT local position (may have been perturbed by a
      // parent relation earlier in this walk).
      const aPx = local[pBase + 0];
      const aPy = local[pBase + 1];
      const aPz = local[pBase + 2];

      // README.md#walk-active-lod — the focal's dependencies never gate.
      const reachesFocal = focalIdx !== null && this.focalDepRelIdx.has(rc.relationIdx);
      if (!reachesFocal) {
        // Primary's camera distance — magnitude + horizon filters share it.
        const dx = aPx - cameraPos.x;
        const dy = aPy - cameraPos.y;
        const dz = aPz - cameraPos.z;
        const dCamPc = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dCamPc > VISIBILITY_HORIZON_PC) continue;
        const gateIdx = this.gateStar[i];
        if (gateIdx < 0) continue;
        const appMag = apparentMagnitude(absMags[gateIdx], dCamPc);
        if (appMag > drawCutoffMag) continue;
        activeCount++;
        // Peak angular separation envelope. AU / pc converts to arcsec
        // because 1 AU subtends 1″ at 1 pc by definition.
        const peakArcsec = rc.peakSepAU / Math.max(dCamPc, 1e-30);
        const peakPx = peakArcsec * ARCSEC_TO_RAD * pxPerRad;
        if (peakPx < SUB_PIXEL_THRESHOLD_PX) {
          // Composite suppression: skip Kepler, mark the secondary so the
          // close-range + depth-mask passes drop its quad. Collapse it onto
          // the primary's CURRENT slot + baseDiffPc (drop only the sub-pixel
          // ΔR) — same anchor as the active walk, so crossing the gate never
          // steps the secondary by baseDiffPc − bakedDiff. aPx carries any
          // parent perturbation, which the secondary inherits.
          suppress[sIdx] = this.mergesWhenCollapsed[i];
          local[sBase + 0] = aPx + rc.baseDiffPc.x;
          local[sBase + 1] = aPy + rc.baseDiffPc.y;
          local[sBase + 2] = aPz + rc.baseDiffPc.z;
          continue;
        }
      } else {
        activeCount++;
      }

      // Barycentric split (sCoeff − pCoeff = 1): primary += −q·ΔR, secondary
      // tracks primary + baseDiffPc + ΔR. aPx carries any parent
      // perturbation, so a hierarchical inner pair inherits it on both
      // members while its relative offset stays clean. See README.md#tier-mapping
      // + README.md#hierarchical-walk.
      this.evaluateDelta(rc, r, tJd);
      keplerCount++;
      const dxDelta = DELTA_OUT.x;
      const dyDelta = DELTA_OUT.y;
      const dzDelta = DELTA_OUT.z;
      this.relDelta[i * 3 + 0] = dxDelta;
      this.relDelta[i * 3 + 1] = dyDelta;
      this.relDelta[i * 3 + 2] = dzDelta;
      this.relDeltaWritten[i] = 1;
      this.activeRelations.push(i);
      const pCoeff = -rc.elements.q;
      local[pBase + 0] = aPx + dxDelta * pCoeff;
      local[pBase + 1] = aPy + dyDelta * pCoeff;
      local[pBase + 2] = aPz + dzDelta * pCoeff;
      local[sBase + 0] = local[pBase + 0] + rc.baseDiffPc.x + dxDelta;
      local[sBase + 1] = local[pBase + 1] + rc.baseDiffPc.y + dyDelta;
      local[sBase + 2] = local[pBase + 2] + rc.baseDiffPc.z + dzDelta;
    }

    // Only localPositions is rewritten wholesale from outside this field,
    // so only it falls back to a full upload; nothing else writes
    // compositeSuppress. See README.md#partial-re-upload.
    this.positionUploader.flush(this.baselinesDirty);
    this.suppressUploader.flush(false);
    this.baselinesDirty = false;
    this.lastKeplerCount = keplerCount;
    this.lastActiveCount = activeCount;
    this.lastCamPos.copy(cameraPos);
    this.lastDrawCutoffMag = drawCutoffMag;
    this.lastViewportPx = viewportPx;
    this.lastFovYRad = fovYRad;
    this.lastFocalIdx = focalIdx;
    return activeCount;
  }

  /** One pair's rendered relative offset `R(t) = baseDiffPc + ΔR(t)` in
   *  ICRS pc, as the last walk placed it. False when the relation carries
   *  no Kepler elements or no walk has evaluated it yet.
   *
   *  This is the vector between the relation's ANCHOR and its secondary —
   *  not `local[secondary] − local[primary]`, which for a hierarchical
   *  outer pair also carries the inner pair's split of the shared primary
   *  slot. The orbit-path layer needs the anchor form to place the pair's
   *  barycentre (`orbit-paths/README.md#anchor`). */
  relationOffsetPcInto(relationIdx: number, out: THREE.Vector3): boolean {
    const slot = this.cacheSlotByRelationIdx.get(relationIdx);
    if (slot === undefined || this.relDeltaWritten[slot] === 0) return false;
    const rc = this.relations[slot];
    out.set(
      rc.baseDiffPc.x + this.relDelta[slot * 3 + 0],
      rc.baseDiffPc.y + this.relDelta[slot * 3 + 1],
      rc.baseDiffPc.z + this.relDelta[slot * 3 + 2],
    );
    return true;
  }

  /** True when an orbit relation writes star `idx`'s slot — exactly when
   *  `liveAbsoluteInto` answers. */
  walksSlot(idx: number): boolean {
    return this.memberOrdinal.has(idx);
  }

  /** README.md#hierarchical-walk. `out` untouched on false. */
  liveAbsoluteInto(idx: number, t: number, out: THREE.Vector3): boolean {
    if (!this.walksSlot(idx)) return false;
    const chain = idx === this.focalDepIdx
      ? this.focalDepRelIdx
      : slotDependencyRelationSet(this.opts.binaries, this.walkOrder, idx);
    const tJd = tToJdUt(t);
    const epochJyr = julianYearOfJd(tJd);
    this.slotLiveGen++;
    for (let i = 0; i < this.relations.length; i++) {
      const rc = this.relations[i];
      if (!chain.has(rc.relationIdx)) continue;
      const r = this.opts.binaries.relations[rc.relationIdx];
      this.evaluateDelta(rc, r, tJd);
      const q = rc.elements.q;
      const p = this.liveSlot(r.primaryIdx, epochJyr);
      p.x -= DELTA_OUT.x * q;
      p.y -= DELTA_OUT.y * q;
      p.z -= DELTA_OUT.z * q;
      const s = this.liveSlot(r.secondaryIdx, epochJyr);
      s.x = p.x + rc.baseDiffPc.x + DELTA_OUT.x;
      s.y = p.y + rc.baseDiffPc.y + DELTA_OUT.y;
      s.z = p.z + rc.baseDiffPc.z + DELTA_OUT.z;
    }
    const f = this.liveSlot(idx, epochJyr);
    out.set(f.x, f.y, f.z);
    return true;
  }

  /** This frame's cadence report over the pairs the walk actually
   *  animated — the render gate's README owns the design.
   *
   *  Per active relation, the pair's own sweep rate is `ΔR` differenced
   *  over the last rendered frame, split by the same barycentric
   *  coefficients the walk applied. That replaces the periapsis peak the
   *  LOD gate holds: a pair three quarters of the way round a
   *  0.9-eccentricity orbit is crawling, and pricing it at its periapsis
   *  speed cost two orders of magnitude for nothing.
   *
   *  Camera velocity comes off each member the same way it does
   *  everywhere else, so a focused member's ride cancels. A hierarchical
   *  focal leaves a residual — the parent pair's own sweep, which that
   *  relation reports on its own line — rather than cancelling to zero.
   *
   *  `observedPx` differences the member slots the walk WROTE, which is
   *  the one signal here independent of the ΔR arithmetic above. */
  cadenceReport(ctx: CadenceCtx): CadenceReport {
    if (this.cadenceCacheFrame === ctx.frameId) return this.cadenceCache;
    this.cadenceCacheFrame = ctx.frameId;
    this.cadenceCache = this.walkCadenceReport(ctx);
    return this.cadenceCache;
  }

  private walkCadenceReport(ctx: CadenceCtx): CadenceReport {
    if (this.activeRelations.length === 0) return CADENCE_REPORT_STILL;
    const local = this.opts.localPositions;
    const camPos = ctx.camera.position;
    const vc = ctx.cameraVelPcPerSimS;
    const dt = ctx.simDtS;
    if (!(Number.isFinite(dt) && dt !== 0)) return CADENCE_REPORT_STILL;
    const prevCamX = camPos.x - vc.x * dt;
    const prevCamY = camPos.y - vc.y * dt;
    const prevCamZ = camPos.z - vc.z * dt;
    let screenPxPerSimS = 0;
    let observedPx = 0;
    for (const i of this.activeRelations) {
      const rc = this.relations[i];
      const r = this.opts.binaries.relations[rc.relationIdx];
      const sweepX = (this.relDelta[i * 3 + 0] - this.prevRelDelta[i * 3 + 0]) / dt;
      const sweepY = (this.relDelta[i * 3 + 1] - this.prevRelDelta[i * 3 + 1]) / dt;
      const sweepZ = (this.relDelta[i * 3 + 2] - this.prevRelDelta[i * 3 + 2]) / dt;
      for (const [slot, coeff] of [
        [r.primaryIdx, -rc.elements.q] as const,
        [r.secondaryIdx, 1 - rc.elements.q] as const,
      ]) {
        const base = slot * 3;
        const dx = local[base + 0] - camPos.x;
        const dy = local[base + 1] - camPos.y;
        const dz = local[base + 2] - camPos.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d <= 0) continue;
        const ux = dx / d;
        const uy = dy / d;
        const uz = dz / d;
        const vx = sweepX * coeff - vc.x;
        const vy = sweepY * coeff - vc.y;
        const vz = sweepZ * coeff - vc.z;
        const along = vx * ux + vy * uy + vz * uz;
        const tx = vx - along * ux;
        const ty = vy - along * uy;
        const tz = vz - along * uz;
        screenPxPerSimS = fasterRate(
          screenPxPerSimS,
          (Math.sqrt(tx * tx + ty * ty + tz * tz) / d) * ctx.pxPerRadian,
        );
        const ordinal = this.memberOrdinal.get(slot);
        if (!this.observedUsable || ordinal === undefined) continue;
        observedPx = fasterRate(observedPx, ctx.pxPerRadian * angleBetweenRad(
          ux, uy, uz,
          this.prevMemberLocal[ordinal * 3 + 0] - prevCamX,
          this.prevMemberLocal[ordinal * 3 + 1] - prevCamY,
          this.prevMemberLocal[ordinal * 3 + 2] - prevCamZ,
        ));
      }
    }
    return { screenPxPerSimS, brightnessStepsPerSimS: 0, observedPx, observedBrightnessSteps: 0 };
  }

  dispose(): void {
    // No GPU/three.js resources held internally — the star pipeline
    // owns the attribute lifecycle. Method exists for parity with the
    // other field classes' lifecycle contract.
    this.focalDepRelIdx.clear();
    this.focalDepIdx = null;
    this.slotLive.clear();
    this.baselinesDirty = true;
    this.lastKeplerCount = -1;
    this.lastCamPos.set(NaN, NaN, NaN);
    this.relDelta.fill(0);
    this.prevRelDelta.fill(0);
    this.relDeltaWritten.fill(0);
    this.activeRelations.length = 0;
    this.memberSnapshotValid = false;
    this.observedUsable = false;
    this.positionUploader.reset();
    this.suppressUploader.reset();
  }

  // ── private ─────────────────────────────────────────────────────────

  private liveSlot(i: number, epochJyr: number): LiveSlot {
    let v = this.slotLive.get(i);
    if (!v) {
      v = { x: 0, y: 0, z: 0, gen: -1 };
      this.slotLive.set(i, v);
    }
    if (v.gen !== this.slotLiveGen) {
      advancedPositionInto(this.opts.basePositions, this.opts.velocities, epochJyr, i * 3, v);
      v.gen = this.slotLiveGen;
    }
    return v;
  }

  private ensureFocalDeps(focalIdx: number | null): void {
    if (focalIdx === this.focalDepIdx) return;
    this.focalDepIdx = focalIdx;
    this.focalDepRelIdx = focalIdx === null
      ? new Set()
      : slotDependencyRelationSet(this.opts.binaries, this.walkOrder, focalIdx);
  }

  private evaluateDelta(
    rc: OrbitRelationCache,
    r: BinaryRelation,
    tJd: number,
  ): void {
    const abs = this.opts.absolutePositions;
    const pBase = r.primaryIdx * 3;
    SYSTEM_XYZ.x = abs[pBase + 0];
    SYSTEM_XYZ.y = abs[pBase + 1];
    SYSTEM_XYZ.z = abs[pBase + 2];
    const v = evaluateOrbitRelationDeltaPc(rc, tJd, SYSTEM_XYZ);
    DELTA_OUT.x = v.x;
    DELTA_OUT.y = v.y;
    DELTA_OUT.z = v.z;
  }
}
