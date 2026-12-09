import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeEmptyCatalog } from '../../loaders/catalog-mock';
import type { Catalog } from '../../loaders/catalog-loader';
import { FLAG_NO_LIGHT } from '../../../catalog-format/record/catalog-pure';
import { type BinariesData } from '../../binaries/binaries-loader';
import { FLAG_HAS_ORBIT } from '../../../catalog-format/binaries/binaries-format';
import { makeRelation } from '../../binaries/binary-relation-fixture';
import type { BinaryOrbitPathLayer } from '../../binaries/orbit-paths/binary-orbit-path-layer';
import type { RenderedSizeComponents } from '../../camera/controls/star-physics';
import type { MemberSphere } from '../../local-depth/bracket/slice-pure';
import { OccluderSet } from '../../occlusion/occluder-set';
import { MIN_PHYSICAL_RADIUS_R_SUN, R_SUN_PC } from '../../../astro-core/astronomy-constants';
import { LateCell } from '../../util/late/late';
import { MIRROR_CAPACITY, type StarMirror } from './star-mirror-slots';
import { StarLocalCluster } from './star-local-cluster';
import { RESOLVED_DISC_MIN_PX } from './star-local-cluster-pure';

const STAR_COUNT = 12;

interface FakeMirror extends StarMirror {
  members: readonly number[];
  syncs: number;
}

function makeMirror(): FakeMirror {
  const group = new THREE.Group();
  return {
    group,
    members: [],
    syncs: 0,
    setMembers(members) { this.members = [...members]; },
    // Both real mirrors hide the group when the sync filled no slot.
    sync() { this.syncs += 1; group.visible = this.members.length > 0; },
    dispose() {},
  };
}


function makeBinaries(relations = [makeRelation({ primaryIdx: 4, secondaryIdx: 5, flags: FLAG_HAS_ORBIT })]): BinariesData {
  const primary = new Map<number, number[]>();
  const secondary = new Map<number, number[]>();
  relations.forEach((r, i) => {
    primary.set(r.primaryIdx, [...(primary.get(r.primaryIdx) ?? []), i]);
    secondary.set(r.secondaryIdx, [...(secondary.get(r.secondaryIdx) ?? []), i]);
  });
  return {
    version: 1,
    relations,
    primaryIdxToRelations: primary,
    secondaryIdxToRelations: secondary,
  } as BinariesData;
}

interface Fixture {
  cluster: StarLocalCluster;
  catalog: Catalog;
  binaries: LateCell<BinariesData>;
  mirror: FakeMirror;
  uniform: { value: Int32Array };
  occluders: OccluderSet;
  camera: THREE.PerspectiveCamera;
  /** Stars the scan window walk yields, in order. */
  nearStars: number[];
  /** Per-star rendered size components the deps report. */
  sizes: Map<number, RenderedSizeComponents>;
  /** Per-star live pulsation radius factor the deps report. */
  radiusFactors: Map<number, number>;
  hiddenStarIdx: { value: number };
  pathsVisible: { value: boolean };
  pathSpheres: MemberSphere[];
  frame: {
    monochrome: boolean;
    focalIdx: number | null;
    thresholdMag: number;
  };
}

function makeFixture(): Fixture {
  const mirror = makeMirror();
  const uniform = { value: new Int32Array(MIRROR_CAPACITY).fill(-1) };
  const nearStars: number[] = [];
  const sizes = new Map<number, RenderedSizeComponents>();
  const pathsVisible = { value: false };
  const pathSpheres: MemberSphere[] = [];
  const pathLayer = {
    group: new THREE.Group(),
    anyOrbitRingVisible: () => pathsVisible.value,
    collectSpheres: (_c: THREE.PerspectiveCamera, out: MemberSphere[]) => {
      for (const s of pathSpheres) out.push(s);
    },
  } as unknown as BinaryOrbitPathLayer;
  const occluders = new OccluderSet();
  const radiusFactors = new Map<number, number>();
  const hiddenStarIdx = { value: -1 };
  const binaries = new LateCell<BinariesData>();
  const catalog = makeEmptyCatalog(STAR_COUNT);
  const cluster = new StarLocalCluster(mirror, pathLayer, uniform, {
    catalog,
    binaries,
    localPositions: () => new Float32Array(STAR_COUNT * 3),
    renderedSizeComponents: (idx, out) => {
      const c = sizes.get(idx) ?? { appMag: 99, appSizePx: 0, physSizePx: 0 };
      out.appMag = c.appMag;
      out.appSizePx = c.appSizePx;
      out.physSizePx = c.physSizePx;
      return out;
    },
    forEachStarNearCamera: (_d, cb) => {
      for (const idx of nearStars) if (cb(idx)) return;
    },
    scanWindowPc: () => 1,
    occluders,
    livePulsationRadiusFactor: (idx) => radiusFactors.get(idx) ?? 1,
    hiddenStarIdx: () => hiddenStarIdx.value,
  });
  return {
    cluster,
    catalog,
    binaries,
    mirror,
    uniform,
    occluders,
    camera: new THREE.PerspectiveCamera(),
    nearStars,
    sizes,
    radiusFactors,
    hiddenStarIdx,
    pathsVisible,
    pathSpheres,
    frame: { monochrome: false, focalIdx: null, thresholdMag: 6.5 },
  };
}

/** The radius every fixture star publishes at factor 1, by the same
 *  expression the cluster uses — the mock's radius against the floor. */
function starRadiusPc(): number {
  const { physicalRadius } = makeEmptyCatalog(1);
  return Math.max(physicalRadius[0], MIN_PHYSICAL_RADIUS_R_SUN) * R_SUN_PC;
}

function members(fx: Fixture): number[] {
  return Array.from(fx.uniform.value).filter((v) => v >= 0);
}

function resolvedDisc(fx: Fixture, idx: number): void {
  fx.sizes.set(idx, {
    appMag: 0,
    appSizePx: 4,
    physSizePx: RESOLVED_DISC_MIN_PX * 4,
    physSizePxUncapped: RESOLVED_DISC_MIN_PX * 4,
  });
}

describe('StarLocalCluster membership', () => {
  let fx: Fixture;
  beforeEach(() => { fx = makeFixture(); });

  it('is inactive with no host, no chain, and no resolved discs', () => {
    fx.nearStars.push(1, 2);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([]);
    const spheres: MemberSphere[] = [];
    fx.cluster.collectSpheres(fx.camera, spheres);
    expect(spheres).toEqual([]);
  });

  it('mirrors the active planet-system host unconditionally', () => {
    fx.cluster.setHostMember(7);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([7]);
    const spheres: MemberSphere[] = [];
    fx.cluster.collectSpheres(fx.camera, spheres);
    expect(spheres).toHaveLength(1);
  });

  it('mirrors a resolved-disc star found by the scan', () => {
    fx.nearStars.push(3);
    resolvedDisc(fx, 3);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([3]);
  });

  it('skips scan stars past the magnitude limit or glow-sized', () => {
    fx.nearStars.push(3, 4);
    // slider-hidden
    fx.sizes.set(3, { appMag: 20, appSizePx: 4, physSizePx: 40, physSizePxUncapped: 40 });
    // glow pass
    fx.sizes.set(4, { appMag: 0, appSizePx: 40, physSizePx: 4, physSizePxUncapped: 4 });
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([]);
  });

  it('mirrors the whole focal Kepler chain once its paths draw', () => {
    fx.binaries.land(makeBinaries());
    fx.frame.focalIdx = 4;
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([]);

    fx.pathsVisible.value = true;
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([4, 5]);
  });

  it('never mirrors a no-light star, from any trigger', () => {
    fx.catalog.flags[5] = FLAG_NO_LIGHT;
    fx.catalog.flags[7] = FLAG_NO_LIGHT;
    fx.binaries.land(makeBinaries());
    fx.frame.focalIdx = 4;
    fx.pathsVisible.value = true;
    fx.cluster.setHostMember(7);
    fx.nearStars.push(5);
    resolvedDisc(fx, 5);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([4]);
  });

  it('picks the chain up on the first frame after the table lands', () => {
    fx.pathsVisible.value = true;
    fx.frame.focalIdx = 4;
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([]);

    fx.binaries.land(makeBinaries());
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([4, 5]);
  });

  it('mirrors the whole chain when any one member resolves as a disc', () => {
    fx.binaries.land(makeBinaries());
    fx.frame.focalIdx = 5;
    resolvedDisc(fx, 4);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([4, 5]);
  });

  it('deduplicates a star reported by several triggers', () => {
    fx.cluster.setHostMember(4);
    fx.binaries.land(makeBinaries());
    fx.frame.focalIdx = 4;
    fx.nearStars.push(4, 5);
    resolvedDisc(fx, 4);
    resolvedDisc(fx, 5);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([4, 5]);
  });

  it('caps membership at MIRROR_CAPACITY', () => {
    for (let i = 0; i < STAR_COUNT; i++) {
      fx.nearStars.push(i);
      resolvedDisc(fx, i);
    }
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toHaveLength(MIRROR_CAPACITY);
  });

  it('deactivates everything in chart mode', () => {
    fx.cluster.setHostMember(7);
    fx.nearStars.push(3);
    resolvedDisc(fx, 3);
    fx.frame.monochrome = true;
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([]);
    expect(fx.mirror.group.visible).toBe(false);
  });

  it('clears stale members and uniform slots on the next update', () => {
    fx.cluster.setHostMember(7);
    fx.cluster.update(fx.camera, fx.frame);
    fx.cluster.setHostMember(null);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([]);
    expect(Array.from(fx.uniform.value)).toEqual(
      Array.from({ length: MIRROR_CAPACITY }, () => -1),
    );
  });

  it('replays path-layer extent spheres into the bracket', () => {
    fx.cluster.setHostMember(7);
    fx.pathSpheres.push({ distPc: 2, radiusPc: 1 });
    fx.cluster.update(fx.camera, fx.frame);
    const spheres: MemberSphere[] = [];
    fx.cluster.collectSpheres(fx.camera, spheres);
    expect(spheres).toHaveLength(2);
    expect(spheres[1]).toEqual({ distPc: 2, radiusPc: 1 });
  });
});

describe('StarLocalCluster occluder publish', () => {
  let fx: Fixture;
  beforeEach(() => { fx = makeFixture(); });

  it('publishes one occluder per member disc', () => {
    fx.cluster.setHostMember(7);
    resolvedDisc(fx, 2);
    fx.nearStars.push(2);
    fx.cluster.update(fx.camera, fx.frame);
    expect(members(fx)).toEqual([7, 2]);
    expect(fx.occluders.count).toBe(2);
  });

  it('publishes nothing in chart mode', () => {
    fx.cluster.setHostMember(7);
    fx.frame.monochrome = true;
    fx.cluster.update(fx.camera, fx.frame);
    expect(fx.occluders.count).toBe(0);
  });

  it('keeps the orbit-path extent spheres out of the occluder set', () => {
    // A path ellipse spans a whole orbit; as an occluder it would blank
    // every label inside that radius.
    fx.cluster.setHostMember(7);
    fx.pathSpheres.push({ distPc: 2, radiusPc: 1 });
    fx.cluster.update(fx.camera, fx.frame);
    expect(fx.occluders.count).toBe(1);
  });

  it('skips the observe-anchor star, which is drawn nowhere', () => {
    fx.cluster.setHostMember(7);
    resolvedDisc(fx, 2);
    fx.nearStars.push(2);
    fx.hiddenStarIdx.value = 7;
    fx.cluster.update(fx.camera, fx.frame);
    // Still a pass member — it is the mirror's hide that removes it, not
    // membership — but it takes no label off screen.
    expect(members(fx)).toEqual([7, 2]);
    expect(fx.occluders.count).toBe(1);
  });

  it('masks at the disc drawn this frame, not the pulsation peak', () => {
    // Every fixture star sits at the origin, the camera 1000 radii out on
    // +x, the anchor as far again beyond it. The cone has doubled in width
    // by then, so a 3-radius offset clears the catalogue-size disc and is
    // masked once the star swells 2×.
    const R = starRadiusPc();
    const camPos = new THREE.Vector3(1000 * R, 0, 0);
    const anchor = new THREE.Vector3(-1000 * R, 3 * R, 0);

    fx.cluster.setHostMember(7);
    fx.cluster.update(fx.camera, fx.frame);
    expect(fx.occluders.hides(anchor, camPos)).toBe(false);

    fx.occluders.beginFrame();
    fx.radiusFactors.set(7, 2);
    fx.cluster.update(fx.camera, fx.frame);
    expect(fx.occluders.hides(anchor, camPos)).toBe(true);
  });
});
