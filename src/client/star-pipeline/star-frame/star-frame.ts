// The CPU-side star position frame: floating origin, epoch advance, the
// derived per-instance buffers, and the Sol-distance-sorted proximity
// queries. See ./README.md.

import * as THREE from 'three';
import { julianYearOfJd } from '../../../astro-core/precession';
import { sortedDistRange } from '../../camera/controls/star-geometry';
import type { Catalog } from '../../loaders/catalog-loader';
import { recordHasLight } from '../../../catalog-format/record/catalog-pure';
import { mergeSortedByDistance } from './star-frame-pure';
import {
  advancePositionsToEpoch,
  bucketEpochJyr,
  maxSpeedPcPerYr,
} from '../../loaders/epoch-advance-pure';
import { T_CLAMP_MAX_S, T_CLAMP_MIN_S, tToJdUt } from '../../solar-system/time/time';
import { MIN_PHYSICAL_RADIUS_R_SUN, R_SUN_PC } from '../../../astro-core/astronomy-constants';
import { peakAmplitudeFactor } from '../../camera/controls/star-geometry';
import { bestApsisTeff } from '../star-color-routing-pure';
import { discWindowPc, RESOLVED_DISC_MIN_PX } from '../local-pass/star-local-cluster-pure';
import { physSizeElisionBoundPx } from '../perceptual-disc/phys-size-elision-pure';
import type { SharedUniforms } from '../../frame/shared-uniforms';

export interface StarFrameOptions {
  catalog: Catalog;
  uniforms: SharedUniforms;
  /** Live reference to `FloatingOrigin.worldOffset` — the absolute
   *  coordinate at local (0,0,0). Read-only here; the frame is rewritten
   *  against it by `rewriteAt` (recentre) and `flushLocalPositions`. */
  worldOffset: Readonly<THREE.Vector3>;
  /** Live reference to `camera.position` — the camera in the same local
   *  frame as `localPositions`. Read by the proximity queries. */
  cameraPosition: THREE.Vector3;
  /** Model-clock `t` the catalog positions are first advanced to. */
  t: number;
  /** Fired after every local-position rewrite: flags the GPU
   *  re-upload and re-derives any baseline captured in the old frame. */
  onLocalPositionsWritten: () => void;
}

/**
 * Owns `catalog.positions` in the renderer's frame:
 *
 *  - the `localPositions` buffer (`catalog.positions − worldOffset`)
 *    bound to the `iPosition` attribute, rewritten against the
 *    FloatingOrigin service's frame,
 *  - space-motion epoch advance off the immutable J2016.0 baseline,
 *  - the per-instance buffers derived once at load (log radius,
 *    luminosity class, Sol distance, Apsis Teff),
 *  - the Sol-distance-sorted index and the proximity queries built on
 *    it (near-camera walk, core-mask gate).
 *
 * Local-position rewrites coalesce: `advanceEpochTo` only marks the
 * buffer stale, and `flushLocalPositions` does the single rewrite, so
 * a frame where an epoch re-advance and an origin recentre both fire
 * pays one pass over the catalog instead of two.
 */
export class StarFrame {
  /** Per-star log10(physicalRadius_solar) for the `iLogRadius` attribute. */
  readonly logRadii: Float32Array;
  /** 255 = unknown, handled in the shader. */
  readonly lumClassF32: Float32Array;
  /** Per-star distance from Sol in pc — the `iDistSol` attribute, and
   *  the key the proximity index sorts on. */
  readonly distSol: Float32Array;
  /** Per-star best Apsis Teff (K); 0 = no Apsis solution. */
  readonly teffApsis: Float32Array;
  /** 1 on a no-light record, else 0 — the `iNoLight` table field. */
  readonly noLight: Float32Array;
  /** Largest physicalRadius in the catalog, in pc, at each star's pulsation
   *  PEAK — a window solved from it must not move as a star breathes
   *  (`../../camera/controls/README.md#the-live-versus-peak-pair-and-which-one-a-caller-owes`). The
   *  core-mask, member-scan and physical-size windows all read it. */
  get maxPhysicalRadiusPc(): number { return this._maxPhysicalRadiusPc; }

  /** `catalog.positions − worldOffset`, bound to the dynamic
   *  `iPosition` attribute. Rewritten in place. */
  readonly localPositions: Float32Array;

  /** Drawn catalog indices — no-light records left out — ordered by
   *  ascending distance from Sol, with that distance in the parallel
   *  array. Sol distance is intrinsic (absolute catalog positions) and
   *  therefore stable across floating-origin recenters, so the index is
   *  built once. `sortedDistRange` slices it for the near-camera walk here
   *  and for the Picker's distSol-filter window. */
  readonly sortedByDistFromSol: Uint32Array;
  readonly sortedDistFromSol: Float32Array;

  /** Pristine J2016.0 catalog positions — the immutable baseline every
   *  epoch (re-)advance writes catalog.positions from. Never mutate;
   *  `BinaryOrbitField` re-advances its own slots off it. */
  readonly basePositions: Float32Array;

  private readonly catalog: Catalog;
  private readonly uniforms: SharedUniforms;
  private readonly worldOffset: Readonly<THREE.Vector3>;
  private readonly cameraPosition: THREE.Vector3;
  private readonly onLocalPositionsWritten: () => void;

  private _advancedEpochJyr: number;
  private _maxPhysicalRadiusPc = 0;
  private maxEpochDriftPc = 0;
  private localPositionsStale = false;
  /** The write callback is a GPU-upload side channel, and the shell
   *  constructs the pipeline it uploads to AFTER this class. The
   *  constructor's own fill therefore stays silent; three uploads the
   *  attribute on its first render regardless. */
  private notifyLocalWrites = false;
  /** Records folded into the derived buffers and the proximity index so
   *  far — `catalog.loadedCount` at the last `absorbRecords`. */
  private derivedCount = 0;
  /** Slots of the proximity index filled — the drawn records among them. */
  private indexedCount = 0;

  constructor(opts: StarFrameOptions) {
    const { catalog, uniforms, worldOffset, cameraPosition, t, onLocalPositionsWritten } = opts;
    this.catalog = catalog;
    this.uniforms = uniforms;
    this.worldOffset = worldOffset;
    this.cameraPosition = cameraPosition;
    this.onLocalPositionsWritten = onLocalPositionsWritten;

    // Space-motion propagation: advance catalog.positions off the pristine
    // J2016.0 baseline (snapshotted here, kept immutable) to the model clock
    // before any consumer reads a position. localPositions, iDistSol,
    // hover/focus/warp targets, constellation lines, binaries baselines, and
    // eclipse photometry all inherit current-epoch positions by construction.
    // See /docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t.
    this.basePositions = new Float32Array(catalog.count * 3);
    this._advancedEpochJyr = bucketEpochJyr(julianYearOfJd(tToJdUt(t)));

    this.logRadii = new Float32Array(catalog.count);
    this.lumClassF32 = new Float32Array(catalog.count);
    this.distSol = new Float32Array(catalog.count).fill(Infinity);
    this.teffApsis = new Float32Array(catalog.count);
    this.noLight = new Float32Array(catalog.count);
    this.localPositions = new Float32Array(catalog.count * 3);
    this.sortedByDistFromSol = new Uint32Array(catalog.count);
    // Both sentinels: README.md#absorbing-a-chunk.
    this.sortedDistFromSol = new Float32Array(catalog.count).fill(Infinity);

    this.absorbRecords();
    this.notifyLocalWrites = true;
  }

  /** See README.md#absorbing-a-chunk — two silent traps in here. */
  absorbRecords(): void {
    const { catalog } = this;
    const first = this.derivedCount;
    const end = catalog.loadedCount;
    if (end <= first) return;

    this.basePositions.set(
      catalog.positions.subarray(first * 3, end * 3), first * 3,
    );
    advancePositionsToEpoch(
      this.basePositions,
      catalog.velocities,
      this._advancedEpochJyr,
      catalog.positions,
      first,
      end,
    );
    // How far any star can sit from its load-epoch position over the full
    // clamped scrub range — the widening the load-time sortedDistFromSol
    // windows need to stay correct at any scrubbed t.
    this.maxEpochDriftPc = Math.max(
      this.maxEpochDriftPc,
      maxSpeedPcPerYr(catalog.velocities, first, end) * Math.max(
        this._advancedEpochJyr - julianYearOfJd(tToJdUt(T_CLAMP_MIN_S)),
        julianYearOfJd(tToJdUt(T_CLAMP_MAX_S)) - this._advancedEpochJyr,
      ),
    );

    let maxPhysicalRadius = this._maxPhysicalRadiusPc / R_SUN_PC;
    for (let i = first; i < end; i++) {
      const lit = recordHasLight(catalog.flags[i]);
      const r = Math.max(catalog.physicalRadius[i], MIN_PHYSICAL_RADIUS_R_SUN);
      this.logRadii[i] = Math.log10(r);
      const rPeak = r * peakAmplitudeFactor(
        catalog.pulsRho[i], catalog.amplitudeMag[i], catalog.periodDays[i]);
      if (lit && rPeak > maxPhysicalRadius) maxPhysicalRadius = rPeak;
      this.lumClassF32[i] = catalog.luminosityClass[i];
      const x = catalog.positions[i * 3];
      const y = catalog.positions[i * 3 + 1];
      const z = catalog.positions[i * 3 + 2];
      this.distSol[i] = Math.sqrt(x * x + y * y + z * z);
      this.teffApsis[i] = bestApsisTeff(catalog.teffGspphot[i], catalog.teffGspspec[i]);
      this.noLight[i] = lit ? 0 : 1;
    }
    this._maxPhysicalRadiusPc = maxPhysicalRadius * R_SUN_PC;
    this.derivedCount = end;

    this.indexedCount = mergeSortedByDistance(
      this.distSol, this.sortedByDistFromSol, this.sortedDistFromSol,
      this.indexedCount, first, end, (i) => recordHasLight(catalog.flags[i]),
    );
    // Only the new window needs writing — the prefix already sits at this
    // origin — unless an epoch advance left the whole buffer stale, in
    // which case this call is what discharges it.
    this.writeLocalPositions(
      this.worldOffset.x, this.worldOffset.y, this.worldOffset.z,
      this.localPositionsStale ? 0 : first,
      end,
    );
  }

  /** Bucketised Julian epoch year the catalog positions currently sit
   *  at. Changes exactly when a re-advance rewrote the positions. */
  get advancedEpochJyr(): number { return this._advancedEpochJyr; }

  /** Local-frame position of star `i` written into `out`. */
  localPositionInto(i: number, out: THREE.Vector3): THREE.Vector3 {
    const p = this.localPositions;
    return out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  }

  /** Absolute (Sol-centred) position of star `i` at the advanced epoch. */
  absolutePositionInto(i: number, out: THREE.Vector3): THREE.Vector3 {
    const p = this.catalog.positions;
    return out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  }

  /**
   * Rewrite the instance-position buffer as `absolute − origin` in JS
   * Number precision (= float64) before the float32 write-back, so
   * local coordinates near the new origin retain full float32
   * resolution. Registered as the FIRST FloatingOrigin recentre
   * listener — the buffer must be in the new frame before the camera
   * shift and the scene-layer fan-out read it. Clears any stale flag an
   * earlier `advanceEpochTo` left, coalescing the two rewrites.
   */
  rewriteAt(origin: Readonly<THREE.Vector3>): void {
    this.writeLocalPositions(origin.x, origin.y, origin.z);
  }

  /**
   * Re-run the epoch-advance pass off the immutable baseline when the
   * model clock crosses a bucket. Returns false (nothing written) when
   * the positions already sit at `t`'s bucket.
   *
   * `focalIdx`'s space-motion delta lands in `outDelta` so the caller
   * can translate the camera by it and keep the focal star under the
   * pin; zero when nothing is focused. The local-position buffer is
   * left stale for `flushLocalPositions`.
   */
  advanceEpochTo(
    t: number,
    focalIdx: number | null,
    outDelta: THREE.Vector3,
  ): boolean {
    const targetJyr = bucketEpochJyr(julianYearOfJd(tToJdUt(t)));
    if (targetJyr === this._advancedEpochJyr) return false;
    const abs = this.catalog.positions;
    const fx = focalIdx === null ? 0 : abs[focalIdx * 3];
    const fy = focalIdx === null ? 0 : abs[focalIdx * 3 + 1];
    const fz = focalIdx === null ? 0 : abs[focalIdx * 3 + 2];
    advancePositionsToEpoch(
      this.basePositions,
      this.catalog.velocities,
      targetJyr,
      abs,
      0,
      this.catalog.loadedCount,
    );
    this._advancedEpochJyr = targetJyr;
    this.localPositionsStale = true;
    outDelta.set(
      focalIdx === null ? 0 : abs[focalIdx * 3] - fx,
      focalIdx === null ? 0 : abs[focalIdx * 3 + 1] - fy,
      focalIdx === null ? 0 : abs[focalIdx * 3 + 2] - fz,
    );
    return true;
  }

  /** Rewrite the local buffer if an epoch advance left it stale and no
   *  recentre has since rewritten it at the current origin. Callers
   *  must run this before anything reads `localPositions` again — the
   *  only window where the buffer trails `catalog.positions` is
   *  between `advanceEpochTo` and this call. */
  flushLocalPositions(): void {
    if (!this.localPositionsStale) return;
    this.writeLocalPositions(this.worldOffset.x, this.worldOffset.y, this.worldOffset.z);
  }

  private writeLocalPositions(
    ox: number,
    oy: number,
    oz: number,
    first = 0,
    end = this.catalog.loadedCount,
  ): void {
    const abs = this.catalog.positions;
    const loc = this.localPositions;
    for (let i = first; i < end; i++) {
      const j = i * 3;
      loc[j] = abs[j] - ox;
      loc[j + 1] = abs[j + 1] - oy;
      loc[j + 2] = abs[j + 2] - oz;
    }
    this.localPositionsStale = false;
    if (this.notifyLocalWrites) this.onLocalPositionsWritten();
  }

  /** Camera-distance bound at which the catalog's largest star subtends
   *  `px` pixels under the live FOV / viewport uniforms, so changing
   *  exaggeration K, FOV, or viewport keeps the dependent gates honest. */
  discWindowPcFor(px: number): number {
    return discWindowPc(
      this.maxPhysicalRadiusPc,
      px,
      this.uniforms.uFovYRad.value,
      this.uniforms.uViewport.value.y,
    );
  }

  /** The window `syncPhysSizeWindow` writes, from the live disc uniforms. */
  physSizeWindowPc(): number {
    return this.discWindowPcFor(physSizeElisionBoundPx(
      this.uniforms.uSizeMin.value,
      this.uniforms.uDistNMin.value,
      this.uniforms.uDistNMax.value,
    ));
  }

  /** The single writer of `uPhysSizeWindowPc` (README.md#the-physical-size-window). */
  syncPhysSizeWindow(): void {
    this.uniforms.uPhysSizeWindowPc.value = this.physSizeWindowPc();
  }

  /**
   * Walk stars within `dThreshPc` of the camera. Uses the sorted-by-
   * distance-from-Sol index plus the triangle inequality: any star
   * within `dThreshPc` of the camera must have |distFromSol(star) −
   * distFromSol(camera)| ≤ dThreshPc. That window is binary-searched
   * (typically tens to hundreds of candidates) and only those get the
   * squared-distance check. `cb` returns true to stop the walk early.
   */
  forEachStarNearCamera(dThreshPc: number, cb: (idx: number) => boolean): void {
    const dThreshSq = dThreshPc * dThreshPc;

    const cx = this.cameraPosition.x;
    const cy = this.cameraPosition.y;
    const cz = this.cameraPosition.z;
    // Camera position in absolute space (catalog frame).
    const camAbsX = cx + this.worldOffset.x;
    const camAbsY = cy + this.worldOffset.y;
    const camAbsZ = cz + this.worldOffset.z;
    const camDistFromSol = Math.sqrt(
      camAbsX * camAbsX + camAbsY * camAbsY + camAbsZ * camAbsZ,
    );
    // sortedDistFromSol holds load-epoch Sol distances; a scrubbed star can
    // sit up to maxEpochDriftPc away from its sorted value, so the window
    // widens by that bound. The in-window test below reads live positions.
    const lo = camDistFromSol - dThreshPc - this.maxEpochDriftPc;
    const hi = camDistFromSol + dThreshPc + this.maxEpochDriftPc;

    const sortedIdx = this.sortedByDistFromSol;
    const { start, end } = sortedDistRange(this.sortedDistFromSol, lo, hi);

    const positions = this.localPositions;
    for (let k = start; k < end; k++) {
      const i = sortedIdx[k];
      const dx = positions[i * 3] - cx;
      const dy = positions[i * 3 + 1] - cy;
      const dz = positions[i * 3 + 2] - cz;
      if (dx * dx + dy * dy + dz * dz < dThreshSq && cb(i)) return;
    }
  }

  /** True iff at least one star is close enough that its disc could reach
   *  RESOLVED_DISC_MIN_PX — below that, bleed-through is too small to see. */
  shouldEnableCoreMask(): boolean {
    let found = false;
    this.forEachStarNearCamera(
      this.discWindowPcFor(RESOLVED_DISC_MIN_PX),
      () => { found = true; return true; },
    );
    return found;
  }
}
