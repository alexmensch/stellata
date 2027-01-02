import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EclipsePhotometryField } from './eclipse-photometry';
import { DIM_FLOOR } from './eclipse-photometry-pure';
import { FLAG_NO_LIGHT } from '../../../catalog-format/record/catalog-pure';
import {
  type BinariesData,
  type BinaryRelation,
} from '../binaries-loader';
import {
  FLAG_HAS_ORBIT,
  FLAG_HAS_INCLINATION,
  NO_PARENT,
} from '../../../catalog-format/binaries/binaries-format';
import { J2000_JD, AU_PC, R_SUN_PC } from '../../../astro-core/astronomy-constants';
import { cutoffAt } from '../../hdr/exposure/draw-cutoff-fixture';

/** Sim-time t (Unix seconds) for a Julian date — inverse of tToJdUt. */
const tForJd = (jd: number) => (jd - 2440587.5) * 86400;

interface FixtureSpec {
  /** Pair orbital elements (edge-on defaults; override per test). */
  rel?: Partial<BinaryRelation>;
  /** Absolute positions for [primary, secondary, control]. */
  positions: Float32Array;
  flags?: Uint8Array;
}

/** 3 stars (primary, secondary, control), one has_orbit pair.
 *  Primary absmag 2 / 10 R☉; secondary absmag 5 / 5 R☉. */
function makeFixture(spec: FixtureSpec) {
  const absoluteMags = new Float32Array([2.0, 5.0, 6.0]);
  const physicalRadiusSolar = new Float32Array([10, 5, 1]);
  const absolutePositions = spec.positions;
  const localPositions = new Float32Array(spec.positions);
  const eclipseDimBuffer = new Float32Array(3).fill(1);
  const iEclipseDimAttr = new THREE.InstancedBufferAttribute(eclipseDimBuffer, 1);

  const rel: BinaryRelation = {
    primaryIdx: 0,
    secondaryIdx: 1,
    flags: FLAG_HAS_ORBIT | FLAG_HAS_INCLINATION,
    parentRelation: NO_PARENT,
    pDays: 10,
    tJd: J2000_JD,
    e: 0,
    aAU: 1,
    iRad: Math.PI / 2,
    omegaRad: 0,
    OmegaRad: 0,
    q: 0.4,
    sepArcsec: 1,
    paDeg: 0,
    sepPaEpochJd: J2000_JD,
    ...spec.rel,
  };
  const binaries: BinariesData = {
    version: 1,
    relations: [rel],
    primaryIdxToRelations: new Map([[0, [0]]]),
    secondaryIdxToRelations: new Map([[1, [0]]]),
  };

  return {
    binaries,
    absolutePositions,
    localPositions,
    absoluteMags,
    flags: spec.flags ?? new Uint8Array(3),
    physicalRadiusSolar,
    eclipseDimBuffer,
    iEclipseDimAttr,
  };
}

/** Edge-on pair at (10,0,0) pc: i=π/2, ω=Ω=0, e=0 puts the orbit in the
 *  north(z) × radial(x) plane, which contains the Sol line of sight.
 *  Conjunctions from the origin land at T ± P/4: at T+P/4 the secondary
 *  is behind the primary (receding radial), at T+3P/4 in front. The
 *  secondary is baked at the pair's T-epoch offset (+a north) so the
 *  rendered offset equals R(t) exactly. */
function edgeOnFixture(flags?: Uint8Array) {
  const aPc = 1 * AU_PC;
  return makeFixture({
    flags,
    positions: new Float32Array([
      10, 0, 0,
      10, 0, Math.fround(aPc),
      100, 0, 0,
    ]),
  });
}

const CAM = new THREE.Vector3(0, 0, 0);

describe('EclipsePhotometryField construction', () => {
  it('caches one entry per has_orbit relation', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    expect(field.cachedRelations).toHaveLength(1);
  });

  it('derives a view-direction prefilter tighter than "always evaluate"', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const rc = field.cachedRelations[0];
    expect(rc.normal).not.toBeNull();
    expect(rc.sinLimit).toBeLessThan(1);
    expect(rc.sinLimit).toBeGreaterThan(0);
  });

  it('bounds the plane prefilter by the physical disc sum over periapsis', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const physicalDiscSum = (10 + 5) * R_SUN_PC;
    const minSep = 1 * AU_PC;
    expect(field.cachedRelations[0].sinLimit).toBeCloseTo(
      physicalDiscSum / minSep,
      10,
    );
  });
});

describe('EclipsePhotometryField with a no-light member', () => {
  it.each([
    ['primary', Uint8Array.from([FLAG_NO_LIGHT, 0, 0])],
    ['secondary', Uint8Array.from([0, FLAG_NO_LIGHT, 0])],
  ])('caches no pair whose %s has no light', (_, flags) => {
    expect(new EclipsePhotometryField(edgeOnFixture(flags)).cachedRelations).toHaveLength(0);
  });
});

describe('EclipsePhotometryField.update — conjunction geometry', () => {
  it('dims the secondary at superior conjunction (secondary behind)', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    // Secondary (5 R☉) fully covered by the primary's larger disc —
    // totality writes exactly 0 (the shader collapses the glow quad).
    expect(fx.eclipseDimBuffer[1]).toBe(0);
    expect(fx.eclipseDimBuffer[0]).toBe(1);
  });

  it('dims the primary at inferior conjunction (secondary in front) — the two minima differ', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 7.5), CAM, cutoffAt(6), 0);
    // Smaller front disc on the larger back disc: annular, dim =
    // 1 − (alpha_sec / alpha_pri)² = 1 − (5/10)² = 0.75.
    expect(fx.eclipseDimBuffer[0]).toBeCloseTo(0.75, 3);
    expect(fx.eclipseDimBuffer[1]).toBe(1);
  });

  it('no dim away from conjunction', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD), CAM, cutoffAt(6), 0);
    expect(fx.eclipseDimBuffer[0]).toBe(1);
    expect(fx.eclipseDimBuffer[1]).toBe(1);
  });

  it('no dim when viewing down the orbit normal, at any phase', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const camOnNormal = new THREE.Vector3(10, 5, 0);
    for (let k = 0; k < 8; k++) {
      field.update(tForJd(J2000_JD + (10 * k) / 8), camOnNormal, cutoffAt(6), k * 16);
      expect(fx.eclipseDimBuffer[0]).toBe(1);
      expect(fx.eclipseDimBuffer[1]).toBe(1);
    }
  });
});

describe('EclipsePhotometryField.cadenceReport', () => {
  it('rates a dip in visible steps at the width the dimmed star is drawn', () => {
    const field = new EclipsePhotometryField(edgeOnFixture());
    field.update(tForJd(J2000_JD), CAM, cutoffAt(6), 0);
    field.update(tForJd(J2000_JD + 7.5), CAM, cutoffAt(6), 16);
    const wide = field.cadenceReport(10, () => 40);
    expect(wide.observedBrightnessSteps).toBeCloseTo(25, 1);
    expect(wide.brightnessStepsPerSimS).toBeCloseTo(2.5, 2);
    expect(field.cadenceReport(10, (idx) => (idx === 0 ? 10 : 40)).observedBrightnessSteps).toBeCloseTo(6.25, 1);
    expect(field.cadenceReport(10, () => null).observedBrightnessSteps).toBe(0);
  });
});

describe('EclipsePhotometryField.update — float32 position immunity', () => {
  it('never reports an eclipse for a face-on pair baked collocated at 25 pc', () => {
    // The user-visible regression: a pair whose float32 catalog
    // positions are identical (separation below the 0.6 AU float32
    // quantum at 25 pc). Deriving geometry from buffer positions reads
    // θ = 0 → spurious full eclipse, flickering with grid alignment.
    // The orbital offset says the true geometry (face-on from the
    // origin, 0.08 AU separation, ~3 R☉ discs) never overlaps.
    const c = Math.fround(25 / Math.sqrt(3));
    const fx = makeFixture({
      positions: new Float32Array([c, c, c, c, c, c, 100, 0, 0]),
      rel: {
        aAU: 0.08,
        pDays: 3.96,
        iRad: 0,
      },
    });
    fx.physicalRadiusSolar.set([2.8, 2.6, 1]);
    const field = new EclipsePhotometryField(fx);
    // Full period: the rendered offset is baseDiffPc + ΔR = R(t), an
    // 0.08 AU face-on circle in the sky-tangent plane at every phase —
    // never displaced through the primary, so no phase overlaps the
    // discs. (Pre-fix a zeroed collocated baseline let the offset dip
    // toward zero near k = 0; that displaced-centre bug is gone.)
    for (let k = 0; k <= 31; k++) {
      const jd = J2000_JD + (3.96 * k) / 32;
      const jitter = new THREE.Vector3(1e-5 * Math.sin(k), 1e-5 * Math.cos(k), 0);
      field.update(tForJd(jd), jitter, cutoffAt(6), k * 16);
      expect(fx.eclipseDimBuffer[0]).toBe(1);
      expect(fx.eclipseDimBuffer[1]).toBe(1);
    }
  });
});

describe('EclipsePhotometryField.update — anti-strobe smoothing', () => {
  it('first frame snaps, later frames blend toward the target', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    expect(fx.eclipseDimBuffer[1]).toBe(0);
    // Occlusion ends; 16 ms later the dim has only partially recovered.
    field.update(tForJd(J2000_JD), CAM, cutoffAt(6), 16);
    expect(fx.eclipseDimBuffer[1]).toBeGreaterThan(DIM_FLOOR);
    expect(fx.eclipseDimBuffer[1]).toBeLessThan(0.5);
  });

  it('a cleared occlusion decays to exactly 1 and leaves the active set', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    for (let n = 1; n <= 200; n++) {
      field.update(tForJd(J2000_JD), CAM, cutoffAt(6), n * 16);
    }
    expect(fx.eclipseDimBuffer[1]).toBe(1);
    // Settled: no further writes → the attribute stops re-uploading.
    const version = fx.iEclipseDimAttr.version;
    field.update(tForJd(J2000_JD), CAM, cutoffAt(6), 201 * 16);
    expect(fx.iEclipseDimAttr.version).toBe(version);
  });
});

describe('EclipsePhotometryField.update — attribute upload gating', () => {
  it('does not flag needsUpdate on frames with nothing to write', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const version = fx.iEclipseDimAttr.version;
    field.update(tForJd(J2000_JD), CAM, cutoffAt(6), 0);
    expect(fx.iEclipseDimAttr.version).toBe(version);
  });

  it('flags needsUpdate when a dim is written', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const version = fx.iEclipseDimAttr.version;
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    expect(fx.iEclipseDimAttr.version).toBeGreaterThan(version);
  });

  it('the first writing flush uploads in full — the shell\'s re-attach fill reaches untracked stars', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const version = fx.iEclipseDimAttr.version;
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    expect(fx.iEclipseDimAttr.updateRanges).toHaveLength(0);
    // Strictly greater, not merely empty: an empty range list is also what
    // no upload at all looks like.
    expect(fx.iEclipseDimAttr.version).toBe(version + 1);
  });

  it('re-uploads a dimmed slot as a bounded range, never the whole buffer', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    // Stand in for the renderer's upload, which consumes the range list.
    fx.iEclipseDimAttr.clearUpdateRanges();
    field.update(tForJd(J2000_JD), CAM, cutoffAt(6), 16);
    // Slot 1 is the back component; slot 0 is never dimmed and the control
    // star at slot 2 is untracked, so no range can reach it.
    expect(fx.iEclipseDimAttr.updateRanges).toEqual([{ start: 1, count: 1 }]);
  });

  it('keeps uploading the decay tail after the overlap ends', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    // Geometric overlap is over from here; the slot blends back toward 1
    // for several frames, and each of them has to reach the GPU or the
    // star freezes mid-decay.
    for (let n = 1; n <= 3; n++) {
      fx.iEclipseDimAttr.clearUpdateRanges();
      field.update(tForJd(J2000_JD), CAM, cutoffAt(6), n * 16);
      expect(fx.iEclipseDimAttr.updateRanges).toEqual([{ start: 1, count: 1 }]);
      expect(fx.eclipseDimBuffer[1]).toBeLessThan(1);
    }
  });

  it('dispose re-arms the full upload', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    fx.iEclipseDimAttr.clearUpdateRanges();
    field.dispose();
    const version = fx.iEclipseDimAttr.version;
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    expect(fx.iEclipseDimAttr.updateRanges).toHaveLength(0);
    expect(fx.iEclipseDimAttr.version).toBe(version + 1);
  });
});

describe('EclipsePhotometryField.debugRows', () => {
  it('reports the plane gate with the failing dot product', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const camOnNormal = new THREE.Vector3(10, 5, 0);
    const rows = field.debugRows(tForJd(J2000_JD + 2.5), camOnNormal, cutoffAt(6), 0);
    expect(rows).toHaveLength(1);
    expect(rows[0].gate).toBe('plane');
    expect(rows[0].planeDot!).toBeGreaterThan(rows[0].sinLimit);
    expect(rows[0].result).toBeNull();
  });

  it('reports clear geometry with the rendered separation at conjunction', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    const rows = field.debugRows(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    expect(rows).toHaveLength(1);
    expect(rows[0].gate).toBe('clear');
    expect(rows[0].result!.dim).toBeLessThan(1);
    expect(rows[0].result!.front).toBe('primary');
    expect(rows[0].relPc).toBeCloseTo(AU_PC, 9);
    expect(rows[0].discSumPc).toBeGreaterThan(0);
  });

  it('filters by star index and writes nothing to the dim buffer', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    expect(field.debugRows(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 2)).toHaveLength(0);
    field.debugRows(tForJd(J2000_JD + 2.5), CAM, cutoffAt(6), 0);
    expect(fx.eclipseDimBuffer[1]).toBe(1);
  });
});

describe('EclipsePhotometryField.update — visibility prefilter', () => {
  it('skips relations whose primary is below the magnitude limit', () => {
    const fx = edgeOnFixture();
    const field = new EclipsePhotometryField(fx);
    // appMag for primary at d=10pc with absmag=2 equals 2 (5·log10(10/10)=0).
    // A draw cutoff of 0 → prefilter rejects (0 < 2).
    field.update(tForJd(J2000_JD + 2.5), CAM, cutoffAt(0), 0);
    expect(fx.eclipseDimBuffer[1]).toBe(1);
  });
});
