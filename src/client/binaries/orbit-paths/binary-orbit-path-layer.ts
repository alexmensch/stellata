// Focus-gated orbital-path ellipses for the members of the focused
// multi-star system. See the folder README.

import * as THREE from 'three';
import type { MemberSphere } from '../../local-depth/bracket/slice-pure';
import { RING_EXTENT_MARGIN } from '../../solar-system/local-cluster-pure';
import { AU_PC } from '../../../astro-core/astronomy-constants';
import { type BinariesData } from '../binaries-loader';
import { relationIndicesInBounds } from '../orbit-relation-cache';
import { keplerRelationParams } from '../../../catalog-format/binaries/kepler-relation';
import { keplerChainRelationIdxs, buildBinaryOrbitRingPoints } from './binary-orbit-path-pure';
import { recordHasLight } from '../../../catalog-format/record/catalog-pure';
import type { ChromeLineMaterial, ChromeLineMaterials } from '../../chrome-lines/chrome-line-materials';
import {
  makeOrbitLineLoop,
  ORBIT_LINE_SEGMENTS,
  ORBIT_LINE_COLOUR,
  ORBIT_LINE_OPACITY,
  pixelsPerRadian,
  angularRadiusPx,
} from '../../util/orbit-line';

// In-pass order (the group lives in the local depth pass, same slot the
// planet orbit rings use): after the member-star disc mirror (0) so the
// bracket z-buffer hides far-side arcs behind a resolved disc and draws
// near-side arcs over it; before the member glow (3.5), which adds on top.
const PATH_RENDER_ORDER = 3.2;
// Hide a pair once its larger drawn ellipse subtends less than this on-screen
// radius: at that size the orbit no longer reads as a loop, and the focus
// ring (24 px) takes back over as the "you are here" marker.
const PATH_MIN_RADIUS_PX = 24;

const _offset = new THREE.Vector3();

/** The one thing this layer needs from the orbit walk: a pair's rendered
 *  relative offset `R(t)`. `BinaryOrbitField` satisfies it. */
export interface RelationOffsetSource {
  relationOffsetPcInto(relationIdx: number, out: THREE.Vector3): boolean;
}

interface OrbitPathPair {
  readonly relationIdx: number;
  readonly primaryIdx: number;
  readonly secondaryIdx: number;
  /** Secondary mass fraction M_s/(M_p+M_s); drives the barycentre split. */
  readonly q: number;
  readonly e: number;
  /** Each member's ellipse semi-major (pc) about the barycentre. */
  readonly primarySemiPc: number;
  readonly secondarySemiPc: number;
  /** Larger DRAWN ellipse's semi-major (pc), set by `update` — the
   *  on-screen-size gate's proxy and the extent sphere's base. */
  drawnSemiPc: number;
  readonly group: THREE.Group;
  /** Null for a no-light member — README.md#no-light-members. */
  readonly primaryLoop: THREE.Line | null;
  readonly secondaryLoop: THREE.Line | null;
}

/**
 * One closed-line pair per Kepler relation on the focused star's chain —
 * each member's barycentric ellipse. Mirrors `OrbitRingsLayer`: an
 * event-driven rebuild (`setSystem` on focus change) plus a per-frame
 * barycentre reposition from the walked local positions.
 */
export class BinaryOrbitPathLayer {
  readonly group: THREE.Group;
  private stroke: ChromeLineMaterial;
  private pairs: OrbitPathPair[] = [];
  // Detail-cycle permission (floor 'representational'); false hides the
  // paths even while a system is focused.
  private permitted = true;
  // Whether the last update() left any pair above the on-screen-size gate.
  private anyVisible = false;

  constructor(chromeLines: ChromeLineMaterials) {
    this.group = new THREE.Group();
    this.group.renderOrder = PATH_RENDER_ORDER;
    this.group.visible = false;
    this.stroke = chromeLines.solid(ORBIT_LINE_COLOUR, ORBIT_LINE_OPACITY);
  }

  /**
   * Rebuilds geometry — call on focus change, never per frame. Visual
   * companions (no elements) and unfocused systems yield none;
   * `absolutePositions` anchors each Tier-1 tangent basis at its system's
   * ICRS direction.
   */
  setSystem(
    binaries: BinariesData | null,
    focalIdx: number | null,
    absolutePositions: Float32Array,
    flags: Uint8Array,
  ): void {
    this.disposePairs();
    if (binaries === null) {
      this.group.visible = false;
      return;
    }
    for (const ri of keplerChainRelationIdxs(binaries, focalIdx)) {
      const r = binaries.relations[ri];
      const params = keplerRelationParams(r);
      if (params === null) continue;
      if (!relationIndicesInBounds(r, absolutePositions.length)) continue;
      const primaryLit = recordHasLight(flags[r.primaryIdx]);
      const secondaryLit = recordHasLight(flags[r.secondaryIdx]);
      if (!primaryLit && !secondaryLit) continue;
      const pBase = r.primaryIdx * 3;
      const { primary, secondary } = buildBinaryOrbitRingPoints(
        params.elements,
        params.tier,
        { x: absolutePositions[pBase], y: absolutePositions[pBase + 1], z: absolutePositions[pBase + 2] },
        ORBIT_LINE_SEGMENTS,
      );
      const g = new THREE.Group();
      const loopIf = (lit: boolean, points: typeof primary): THREE.Line | null => {
        if (!lit) return null;
        const loop = makeOrbitLineLoop(points, this.stroke.material, this.group.renderOrder);
        g.add(loop);
        return loop;
      };
      const primaryLoop = loopIf(primaryLit, primary);
      const secondaryLoop = loopIf(secondaryLit, secondary);
      this.group.add(g);
      const aPc = params.elements.a * AU_PC;
      this.pairs.push({
        relationIdx: ri,
        primaryIdx: r.primaryIdx,
        secondaryIdx: r.secondaryIdx,
        q: params.elements.q,
        e: params.elements.e,
        primarySemiPc: params.elements.q * aPc,
        secondarySemiPc: (1 - params.elements.q) * aPc,
        drawnSemiPc: 0,
        group: g,
        primaryLoop,
        secondaryLoop,
      });
    }
    this.group.visible = this.permitted && this.pairs.length > 0;
  }

  /**
   * Per-frame barycentre reposition + on-screen-size visibility gate. Must
   * run AFTER `BinaryOrbitField.update()` writes this frame's slots, so
   * each ellipse rides its pair's live drift and the two members sit on
   * their own paths. A pair hides once its orbit shrinks below
   * `PATH_MIN_RADIUS_PX` (zoom-out / distant system), mirroring the planet
   * orbit rings' pixel gate.
   *
   * The barycentre must come off the secondary's slot and the walk's own
   * `R(t)`, never the mass-weighted average of the two slots — README
   * README.md#anchor.
   *
   * `observeAnchorStar` (`ObserveTransition.observeAnchorOf('star')`)
   * drops the loop the camera stands on — README.md#observing-from-a-member.
   */
  update(
    offsets: RelationOffsetSource | null,
    localPositions: Float32Array,
    camera: THREE.PerspectiveCamera,
    viewportHeightPx: number,
    observeAnchorStar: number | null,
  ): void {
    if (!this.permitted || this.pairs.length === 0) {
      this.group.visible = false;
      this.anyVisible = false;
      return;
    }
    this.group.visible = true;
    const pxPerRad = pixelsPerRadian(camera.fov, viewportHeightPx);
    let anyVisible = false;
    for (const p of this.pairs) {
      const sB = p.secondaryIdx * 3;
      if (offsets?.relationOffsetPcInto(p.relationIdx, _offset) !== true) {
        p.group.visible = false;
        continue;
      }
      const secondaryFrac = 1 - p.q;
      p.group.position.set(
        localPositions[sB] - secondaryFrac * _offset.x,
        localPositions[sB + 1] - secondaryFrac * _offset.y,
        localPositions[sB + 2] - secondaryFrac * _offset.z,
      );
      const primaryDrawn = p.primaryLoop !== null && observeAnchorStar !== p.primaryIdx;
      const secondaryDrawn = p.secondaryLoop !== null && observeAnchorStar !== p.secondaryIdx;
      if (p.primaryLoop) p.primaryLoop.visible = primaryDrawn;
      if (p.secondaryLoop) p.secondaryLoop.visible = secondaryDrawn;
      p.drawnSemiPc = Math.max(
        primaryDrawn ? p.primarySemiPc : 0,
        secondaryDrawn ? p.secondarySemiPc : 0,
      );
      const dPc = camera.position.distanceTo(p.group.position);
      const visible = angularRadiusPx(p.drawnSemiPc, dPc, pxPerRad) >= PATH_MIN_RADIUS_PX;
      p.group.visible = visible;
      if (visible) anyVisible = true;
    }
    this.anyVisible = anyVisible;
  }

  setPermitted(on: boolean): void {
    this.permitted = on;
    if (!on) this.group.visible = false;
  }

  /**
   * True when at least one of the focused system's paths is drawn AND
   * large enough on screen to read as an orbit. The focus ring overlay
   * reads this (via `Stellata.anyOrbitRingVisible`) to suppress itself
   * while the paths mark the focal star — mirrors
   * `OrbitRingsLayer.anyOrbitRingVisible`. The star local cluster reads
   * it too: paths drawing engage the whole focal chain's mirror draws.
   */
  anyOrbitRingVisible(): boolean {
    return this.permitted && this.group.visible && this.anyVisible;
  }

  /** Append each drawn pair's barycentre-anchored extent sphere so the
   *  local depth pass's slice bracket contains the ellipses. Positions
   *  were set by this frame's `update()`. */
  collectSpheres(camera: THREE.PerspectiveCamera, out: MemberSphere[]): void {
    if (!this.anyOrbitRingVisible()) return;
    for (const p of this.pairs) {
      if (!p.group.visible) continue;
      out.push({
        distPc: camera.position.distanceTo(p.group.position),
        radiusPc: p.drawnSemiPc * (1 + p.e) * RING_EXTENT_MARGIN,
      });
    }
  }

  dispose(): void {
    this.disposePairs();
    this.stroke.dispose();
  }

  private disposePairs(): void {
    for (const p of this.pairs) {
      this.group.remove(p.group);
      p.primaryLoop?.geometry.dispose();
      p.secondaryLoop?.geometry.dispose();
    }
    this.pairs = [];
  }
}
