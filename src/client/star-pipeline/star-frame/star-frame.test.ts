import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeEmptyCatalog } from '../../loaders/catalog-mock';
import type { Catalog } from '../../loaders/catalog-loader';
import { julianEpochYearToT } from '../../solar-system/time/time';
import { R_SUN_PC } from '../../../astro-core/astronomy-constants';
import { makeHdrEmitterUniforms } from '../../hdr/hdr-emitter-uniforms';
import { FloatingOrigin } from '../../frame/floating-origin';
import { StarFrame } from './star-frame';
import { buildSharedUniforms } from '../../frame/shared-uniforms';
import { DEFAULT_FILTER } from '../../filters/filter-state';
import { physSizeElisionBoundPx } from '../perceptual-disc/phys-size-elision-pure';
import { FLAG_NO_LIGHT } from '../../../catalog-format/record/catalog-pure';

const T_LOAD = julianEpochYearToT(2016.0);

function makeCatalog(
  positions: number[][],
  radiiRsol?: number[],
  loadedCount = positions.length,
): Catalog {
  const catalog = makeEmptyCatalog(positions.length, loadedCount);
  positions.forEach((p, i) => {
    catalog.positions[i * 3] = p[0];
    catalog.positions[i * 3 + 1] = p[1];
    catalog.positions[i * 3 + 2] = p[2];
  });
  if (radiiRsol) catalog.physicalRadius.set(radiiRsol);
  return catalog;
}

function makeFrame(catalog: Catalog, opts: { t?: number } = {}) {
  const uniforms = buildSharedUniforms({
    pixelRatio: 1,
    fovYRad: Math.PI / 4,
    viewportW: 1000,
    viewportH: 1000,
    hdr: makeHdrEmitterUniforms(),
  });
  const origin = new FloatingOrigin(uniforms.uWorldOffset);
  const cameraPosition = new THREE.Vector3();
  let writes = 0;
  const frame = new StarFrame({
    catalog,
    uniforms,
    worldOffset: origin.worldOffset,
    cameraPosition,
    t: opts.t ?? T_LOAD,
    onLocalPositionsWritten: () => { writes += 1; },
  });
  origin.onRecenter((o) => frame.rewriteAt(o));
  return { frame, origin, uniforms, cameraPosition, writeCount: () => writes };
}

describe('StarFrame construction', () => {
  it('derives the per-instance buffers off the advanced positions', () => {
    const catalog = makeCatalog([[3, 4, 0], [0, 0, 10]], [1, 100]);
    const { frame } = makeFrame(catalog);

    expect(Array.from(frame.distSol)).toEqual([5, 10]);
    expect(frame.logRadii[1]).toBeCloseTo(2, 12);
    expect(Array.from(frame.lumClassF32)).toEqual([255, 255]);
    expect(frame.maxPhysicalRadiusPc).toBeCloseTo(100 * R_SUN_PC, 12);
  });

  it('marks each no-light record in the iNoLight buffer', () => {
    const catalog = makeCatalog([[1, 0, 0], [2, 0, 0], [3, 0, 0]]);
    catalog.flags[1] = FLAG_NO_LIGHT;
    const { frame } = makeFrame(catalog);

    expect(Array.from(frame.noLight)).toEqual([0, 1, 0]);
  });

  it('fills the local buffer without firing the write callback', () => {
    // The callback is a GPU-upload side channel and the shell builds the
    // pipeline it uploads to AFTER this class, so a notify here dereferences
    // an unassigned field and blanks the app on boot.
    const { frame, writeCount } = makeFrame(makeCatalog([[3, 4, 0], [0, 0, 10]]));

    expect(writeCount()).toBe(0);
    expect(Array.from(frame.localPositions)).toEqual([3, 4, 0, 0, 0, 10]);
  });

  it('bounds the proximity window to the decoded prefix, then grows it', () => {
    // README.md#absorbing-a-chunk the distSol/sortedDistFromSol pair.
    const catalog = makeCatalog([[3, 0, 0], [0, 12, 0], [0, 0, 7]], undefined, 2);
    const { frame } = makeFrame(catalog);

    expect(Array.from(frame.sortedDistFromSol)).toEqual([3, 12, Infinity]);
    expect(frame.distSol[2]).toBe(Infinity);
    let walked: number[] = [];
    frame.forEachStarNearCamera(1e6, (i) => { walked.push(i); return false; });
    expect(walked).toEqual([0, 1]);

    catalog.loadedCount = 3;
    frame.absorbRecords();

    expect(Array.from(frame.sortedDistFromSol)).toEqual([3, 7, 12]);
    walked = [];
    frame.forEachStarNearCamera(1e6, (i) => { walked.push(i); return false; });
    expect(walked.sort()).toEqual([0, 1, 2]);
  });

  it('leaves no-light records out of the proximity index and the radius bound', () => {
    const catalog = makeCatalog([[3, 0, 0], [0, 5, 0], [0, 0, 7], [9, 0, 0]], [1, 500, 2, 3], 2);
    catalog.flags[1] = FLAG_NO_LIGHT;
    catalog.flags[2] = FLAG_NO_LIGHT;
    const { frame } = makeFrame(catalog);
    catalog.loadedCount = 4;
    frame.absorbRecords();

    expect(Array.from(frame.sortedByDistFromSol.subarray(0, 2))).toEqual([0, 3]);
    expect(Array.from(frame.sortedDistFromSol)).toEqual([3, 9, Infinity, Infinity]);
    const walked: number[] = [];
    frame.forEachStarNearCamera(1e6, (i) => { walked.push(i); return false; });
    expect(walked).toEqual([0, 3]);
    expect(frame.maxPhysicalRadiusPc).toBeCloseTo(3 * R_SUN_PC, 12);
    expect(Array.from(frame.distSol)).toEqual([3, 5, 7, 9]);
  });

  it('snapshots an immutable J2016.0 baseline and advances the catalog to t', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    catalog.velocities[0] = 2; // pc/yr along +x
    const { frame } = makeFrame(catalog, { t: julianEpochYearToT(2116.0) });

    expect(frame.basePositions[0]).toBe(0);
    expect(catalog.positions[0]).toBeCloseTo(200, 3);
    expect(frame.localPositions[0]).toBeCloseTo(200, 3);
  });

  it('sorts the Sol-distance index ascending', () => {
    const catalog = makeCatalog([[0, 0, 9], [0, 0, 1], [0, 0, 5]]);
    const { frame } = makeFrame(catalog);

    expect(Array.from(frame.sortedByDistFromSol)).toEqual([1, 2, 0]);
    expect(Array.from(frame.sortedDistFromSol)).toEqual([1, 5, 9]);
  });
});

describe('StarFrame.rewriteAt via the FloatingOrigin recentre fan-out', () => {
  it('rewrites the local buffer against the new origin', () => {
    const catalog = makeCatalog([[10, 0, 0], [12, 0, 0]]);
    const { frame, origin, writeCount } = makeFrame(catalog);

    const delta = origin.recenterTo(new THREE.Vector3(10, 0, 0));

    expect(delta?.toArray()).toEqual([10, 0, 0]);
    expect(Array.from(frame.localPositions.slice(0, 6))).toEqual([0, 0, 0, 2, 0, 0]);
    expect(writeCount()).toBe(1);
    // Absolute positions are untouched — only the frame moved.
    expect(Array.from(catalog.positions.slice(0, 3))).toEqual([10, 0, 0]);
  });

  it('answers absolute positions unchanged by a recentre, local ones in the new frame', () => {
    const catalog = makeCatalog([[10, 0, 0], [12, 3, 4]]);
    const { frame, origin } = makeFrame(catalog);
    origin.recenterTo(new THREE.Vector3(10, 0, 0));

    expect(frame.absolutePositionInto(1, new THREE.Vector3()).toArray()).toEqual([12, 3, 4]);
    expect(frame.localPositionInto(1, new THREE.Vector3()).toArray()).toEqual([2, 3, 4]);
  });

  it('does not rewrite on the recentre no-op path', () => {
    const catalog = makeCatalog([[10, 0, 0]]);
    const { origin, writeCount } = makeFrame(catalog);

    origin.recenterTo(new THREE.Vector3(4, 0, 0));
    expect(origin.recenterTo(new THREE.Vector3(4, 0, 0))).toBeNull();
    expect(writeCount()).toBe(1);
  });
});

describe('StarFrame.advanceEpochTo', () => {
  it('reports no advance while the clock stays inside the load bucket', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    catalog.velocities[0] = 1;
    const { frame, writeCount } = makeFrame(catalog);

    expect(frame.advanceEpochTo(T_LOAD, null, new THREE.Vector3())).toBe(false);
    expect(writeCount()).toBe(0);
    expect(frame.advancedEpochJyr).toBe(2016);
  });

  it('re-advances off the baseline and reports the focal space-motion delta', () => {
    const catalog = makeCatalog([[0, 0, 0], [0, 0, 0]]);
    catalog.velocities[0] = 1; // star 0 drifts, star 1 is static
    const { frame } = makeFrame(catalog);

    const delta = new THREE.Vector3();
    expect(frame.advanceEpochTo(julianEpochYearToT(2036.0), 0, delta)).toBe(true);

    expect(frame.advancedEpochJyr).toBeCloseTo(2036, 6);
    expect(delta.x).toBeCloseTo(20, 3);
    expect(catalog.positions[0]).toBeCloseTo(20, 3);
    // A second advance measures from the previous epoch, not the baseline.
    frame.advanceEpochTo(julianEpochYearToT(2046.0), 0, delta);
    expect(delta.x).toBeCloseTo(10, 3);
    expect(catalog.positions[0]).toBeCloseTo(30, 3);
  });

  it('reports a zero delta when nothing is focused', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    catalog.velocities[0] = 1;
    const { frame } = makeFrame(catalog);

    const delta = new THREE.Vector3().set(9, 9, 9);
    frame.advanceEpochTo(julianEpochYearToT(2036.0), null, delta);
    expect(delta.toArray()).toEqual([0, 0, 0]);
  });

  it('re-derives the local buffer in the current frame, not the load frame', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    catalog.velocities[0] = 1;
    const { frame, origin } = makeFrame(catalog);
    origin.recenterTo(new THREE.Vector3(100, 0, 0));

    frame.advanceEpochTo(julianEpochYearToT(2036.0), null, new THREE.Vector3());
    frame.flushLocalPositions();

    expect(frame.localPositions[0]).toBeCloseTo(-80, 3);
  });
});

describe('StarFrame local-position rewrite coalescing', () => {
  it('rewrites once when only the epoch advanced', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    catalog.velocities[0] = 1;
    const { frame, writeCount } = makeFrame(catalog);

    frame.advanceEpochTo(julianEpochYearToT(2036.0), null, new THREE.Vector3());
    expect(writeCount()).toBe(0);
    frame.flushLocalPositions();
    expect(writeCount()).toBe(1);
    expect(frame.localPositions[0]).toBeCloseTo(20, 3);
  });

  it('rewrites once when an epoch advance and a recentre fire the same frame', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    catalog.velocities[0] = 1;
    const { frame, origin, writeCount } = makeFrame(catalog);

    frame.advanceEpochTo(julianEpochYearToT(2036.0), null, new THREE.Vector3());
    origin.recenterTo(new THREE.Vector3(20, 0, 0));
    frame.flushLocalPositions();

    expect(writeCount()).toBe(1);
    // Identical to the two-pass result: the recentre's rewrite already
    // read the freshly advanced absolute positions.
    expect(frame.localPositions[0]).toBeCloseTo(0, 6);
  });

  it('leaves the buffer alone on a frame with neither', () => {
    const catalog = makeCatalog([[0, 0, 0]]);
    const { frame, writeCount } = makeFrame(catalog);

    frame.advanceEpochTo(T_LOAD, null, new THREE.Vector3());
    frame.flushLocalPositions();
    frame.flushLocalPositions();

    expect(writeCount()).toBe(0);
  });
});

describe('StarFrame proximity queries', () => {
  it('walks only stars inside the camera window and stops early on request', () => {
    const catalog = makeCatalog([[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 50]]);
    const { frame, cameraPosition } = makeFrame(catalog);
    cameraPosition.set(0, 0, 1);

    const seen: number[] = [];
    frame.forEachStarNearCamera(1.5, (i) => { seen.push(i); return false; });
    expect(seen.sort()).toEqual([0, 1, 2]);

    const first: number[] = [];
    frame.forEachStarNearCamera(1.5, (i) => { first.push(i); return true; });
    expect(first).toHaveLength(1);
  });

  it('walks in the local frame after a recentre', () => {
    const catalog = makeCatalog([[100, 0, 0], [100, 0, 1], [0, 0, 0]]);
    const { frame, origin, cameraPosition } = makeFrame(catalog);
    origin.recenterTo(new THREE.Vector3(100, 0, 0));
    cameraPosition.set(0, 0, 0);

    const seen: number[] = [];
    frame.forEachStarNearCamera(2, (i) => { seen.push(i); return false; });
    expect(seen.sort()).toEqual([0, 1]);
  });

  it('gates the core mask on a star inside the largest-disc window', () => {
    // 1 Rsol at 1000 px viewport / 45° FOV resolves 5 px well inside 1e-6 pc.
    const catalog = makeCatalog([[0, 0, 0]]);
    const { frame, cameraPosition } = makeFrame(catalog);

    cameraPosition.set(0, 0, frame.discWindowPcFor(5) * 0.5);
    expect(frame.shouldEnableCoreMask()).toBe(true);

    cameraPosition.set(0, 0, frame.discWindowPcFor(5) * 2);
    expect(frame.shouldEnableCoreMask()).toBe(false);
  });

  it('scales the disc window with the live FOV / viewport uniforms', () => {
    const catalog = makeCatalog([[0, 0, 0]], [10]);
    const { frame, uniforms } = makeFrame(catalog);

    const before = frame.discWindowPcFor(5);
    uniforms.uViewport.value.y = 2000;
    expect(frame.discWindowPcFor(5)).toBeGreaterThan(before);
  });
});

describe('the physical-size window', () => {
  it('seeds past the model reach, so a solve before the first write takes the branch', () => {
    const { uniforms } = makeFrame(makeCatalog([[0, 0, 0]]));
    expect(uniforms.uPhysSizeWindowPc.value).toBe(1e30);
    expect(uniforms.uPhysSizeWindowPc.value).toBeGreaterThan(DEFAULT_FILTER.maxDistSol);
  });

  it('writes the distance at which the worst-case disc subtends exactly the bound', () => {
    const { frame, uniforms } = makeFrame(makeCatalog([[0, 0, 0]], [100]));
    frame.syncPhysSizeWindow();

    const bound = physSizeElisionBoundPx(
      uniforms.uSizeMin.value, uniforms.uDistNMin.value, uniforms.uDistNMax.value);
    const subtendedPx = 2 * Math.atan(frame.maxPhysicalRadiusPc / uniforms.uPhysSizeWindowPc.value)
      * (uniforms.uViewport.value.y / uniforms.uFovYRad.value);
    expect(subtendedPx).toBeCloseTo(bound, 9);
  });

  it('takes the pulsation peak, so a variable widens it past its static radius', () => {
    const pulsing = makeCatalog([[0, 0, 0]], [100]);
    pulsing.periodDays[0] = 300;
    pulsing.amplitudeMag[0] = 4;
    pulsing.pulsRho[0] = 1.4;

    const staticFrame = makeFrame(makeCatalog([[0, 0, 0]], [100])).frame;
    const pulsingFrame = makeFrame(pulsing).frame;

    expect(pulsingFrame.maxPhysicalRadiusPc)
      .toBeCloseTo(staticFrame.maxPhysicalRadiusPc * Math.sqrt(1.4), 12);
    expect(pulsingFrame.discWindowPcFor(0.02))
      .toBeGreaterThan(staticFrame.discWindowPcFor(0.02));
  });

  it('disables the elision across the whole model on a degenerate distN', () => {
    const { frame, uniforms } = makeFrame(makeCatalog([[0, 0, 0]], [100]));
    uniforms.uDistNMin.value = 0;
    frame.syncPhysSizeWindow();
    expect(uniforms.uPhysSizeWindowPc.value).toBeGreaterThan(DEFAULT_FILTER.maxDistSol);
  });
});
