// Shared per-relation orbital cache for the runtime binary fields
// (orbit perturbation + eclipse photometry). See
// /src/client/binaries/README.md#tier-mapping.

import {
  evaluateOrbitOffsetPc,
  orbitNormalSky,
  projectSkyToICRS,
  type OrbitalElements,
  type Vec3,
} from '../../astro-core/binary-orbit-pure';
import { innermostRelationOf } from './focal-chain';
import { GALACTIC_NORTH_POLE_ICRS } from '../../astro-core/galactic-coords';
import {
  type BinariesData,
  type BinaryRelation,
} from './binaries-loader';
import { NO_PARENT } from '../../catalog-format/binaries/binaries-format';
import { keplerRelationParams, relationBaselineOffsetPc } from '../../catalog-format/binaries/kepler-relation';

/** Per-relation cache populated once per attach. */
export interface OrbitRelationCache {
  /** Index back into `BinariesData.relations`. */
  relationIdx: number;
  /** Tier (1 or 2). Tier 3 records aren't cached; they never animate. */
  tier: 1 | 2;
  /** Orbital elements pulled from the relation, in the units the pure
   *  layer expects. */
  elements: OrbitalElements;
  /** R(baseline) as a float64 ICRS pc vector — the sole cached epoch
   *  geometry. The consumers add ΔR(t) to it, giving rendered rel = R(t)
   *  exactly. Baseline epoch = sepPaEpochJd (the epoch the stored catalog
   *  separation was measured at, NOT J2000), falling back to J2000 when
   *  the record carries none. See README.md#tier-mapping for why this
   *  replaces the float32 slot diff. */
  baseDiffPc: Vec3;
  /** a · (1 + e), AU — the screen-separation LOD's worst-case sub-pixel
   *  test. */
  peakSepAU: number;
}

/** The plane of the pair `starIdx` rides, with the pair it came from — null
 *  only when the star is in no pair, or its pair carries no orbital elements
 *  (README.md#which-pair-a-star-rides).
 *
 *  `systemXyzPc` is the pair's ICRS position, supplying the sky tangent
 *  basis a Tier-1 normal projects through; Tier 2 needs no vantage. */
export function starOrbitNormalIcrs(
  binaries: BinariesData,
  starIdx: number,
  systemXyzPc: Vec3,
): { normal: Vec3; relationIdx: number } | null {
  const relationIdx = innermostRelationOf(binaries, starIdx);
  if (relationIdx === NO_PARENT) return null;
  const params = keplerRelationParams(binaries.relations[relationIdx]);
  if (params === null) return null;
  if (params.tier === 2) {
    // `projectGalacticPlaneToICRS` rides the pair's in-plane (x, y) into the
    // galactic XY basis, so the normal of what it draws is galactic +Z — the
    // same vector, by construction of that basis. The fallback carries no
    // sense of its own: an inclination past 90° is exactly what is missing.
    const p = GALACTIC_NORTH_POLE_ICRS;
    return { normal: { x: p.x, y: p.y, z: p.z }, relationIdx };
  }
  const n = orbitNormalSky(params.elements);
  return {
    normal: projectSkyToICRS(systemXyzPc, n.north, n.east, n.radial),
    relationIdx,
  };
}

/** Both members' xyz triples fall inside a catalog-wide position buffer.
 *  Defensive against a binaries.bin / catalog.bin generation mismatch;
 *  shared by the cache builder and the orbit-path layer. */
export function relationIndicesInBounds(r: BinaryRelation, absLength: number): boolean {
  return r.primaryIdx * 3 + 2 < absLength && r.secondaryIdx * 3 + 2 < absLength;
}

/** Relations whose member indices fall outside `absolutePositions` are
 *  skipped — defensive against a binaries.bin / catalog.bin generation
 *  mismatch. */
export function buildOrbitRelationCaches(
  binaries: BinariesData,
  absolutePositions: Float32Array,
): OrbitRelationCache[] {
  const absLength = absolutePositions.length;
  const out: OrbitRelationCache[] = [];
  const relations = binaries.relations;
  for (let i = 0; i < relations.length; i++) {
    const r = relations[i];
    const params = keplerRelationParams(r);
    if (params === null) continue;
    if (!relationIndicesInBounds(r, absLength)) continue;
    const { tier, elements } = params;
    const pBase = r.primaryIdx * 3;
    // The primary's float32 catalog xyz is a tangent-basis anchor only (same
    // anchor the per-frame eval uses), so a float32 read here is fine; the
    // RELATIVE geometry rides entirely on the elements. Adding
    // ΔR(t) = R(t) − R(baseline) gives rendered rel = R(t) exactly for every
    // pair — the sub-resolution collocated case included, no special path.
    const baseDiffPc = relationBaselineOffsetPc(r, params, {
      x: absolutePositions[pBase],
      y: absolutePositions[pBase + 1],
      z: absolutePositions[pBase + 2],
    });
    out.push({
      relationIdx: i,
      tier,
      elements,
      baseDiffPc,
      peakSepAU: elements.a * (1 + elements.e),
    });
  }
  return out;
}

/** Ascending, deduplicated catalog indices of every star a cached
 *  relation writes — the only slots the per-frame walk can touch, and so
 *  the only ones its attribute re-upload has to cover. */
export function orbitMemberSlots(
  caches: readonly OrbitRelationCache[],
  binaries: BinariesData,
): Int32Array {
  const slots = new Set<number>();
  for (const rc of caches) {
    const r = binaries.relations[rc.relationIdx];
    slots.add(r.primaryIdx);
    slots.add(r.secondaryIdx);
  }
  return Int32Array.from(slots).sort();
}

/** Per-frame ΔR(t) = R(t) − R(baseline) in ICRS pc for a cached
 *  relation. `systemXyzPc` anchors the Tier-1 tangent basis (ignored
 *  for Tier 2) — the same anchor `baseDiffPc` was built with, so the
 *  R(baseline) terms cancel exactly. */
export function evaluateOrbitRelationDeltaPc(
  rc: OrbitRelationCache,
  tJd: number,
  systemXyzPc: Vec3,
): Vec3 {
  const rt = evaluateOrbitOffsetPc(rc.elements, rc.tier, tJd, systemXyzPc);
  return {
    x: rt.x - rc.baseDiffPc.x,
    y: rt.y - rc.baseDiffPc.y,
    z: rt.z - rc.baseDiffPc.z,
  };
}
