// Which binaries.bin records are Kepler-evaluable, and their offset at the stored epoch. See README.md.

import { J2000_JD } from '../../astro-core/astronomy-constants';
import { evaluateOrbitOffsetPc, type OrbitalElements, type Vec3 } from '../../astro-core/binary-orbit-pure';
import {
  FLAG_HAS_INCLINATION, FLAG_HAS_ORBIT, hasRenderableOrbit, type BinaryElements, type DecodedBinaryRecord, type RenderableOrbit,
} from './binaries-format';

type OrbitCells = RenderableOrbit<Pick<BinaryElements, 'pDays' | 'tJd' | 'e' | 'aAU' | 'omegaRad' | 'q' | 'iRad' | 'OmegaRad'>>;

const finiteOrZero = (v: number | null): number => (v !== null && Number.isFinite(v) ? v : 0);

/** An angle the source does not state reads 0, its reference direction being a convention then. */
export function relationToElements(r: OrbitCells): OrbitalElements {
  return {
    P: r.pDays,
    T: r.tJd,
    e: r.e,
    a: r.aAU,
    i: finiteOrZero(r.iRad),
    omega: finiteOrZero(r.omegaRad),
    Omega: finiteOrZero(r.OmegaRad),
    q: r.q,
  };
}

export interface KeplerRelationParams {
  tier: 1 | 2;
  elements: OrbitalElements;
}

/** Tier + elements, or null for a Tier-3 (no has_orbit) or malformed record
 *  whose ΔR(t) would go NaN. Every surface that reads a pair as an orbit goes
 *  through here, so none can claim an orbit the renderer refuses to animate. */
export function keplerRelationParams(r: DecodedBinaryRecord): KeplerRelationParams | null {
  if ((r.flags & FLAG_HAS_ORBIT) === 0) return null;
  if (
    !Number.isFinite(r.q) || !Number.isFinite(r.aAU)
    || !Number.isFinite(r.e) || !Number.isFinite(r.pDays)
    || !Number.isFinite(r.tJd) || !Number.isFinite(r.omegaRad)
  ) return null;
  const tier: 1 | 2 = (r.flags & FLAG_HAS_INCLINATION) !== 0 ? 1 : 2;
  return { tier, elements: relationToElements(r) };
}

/** `keplerRelationParams` for a pair not yet written: the tier and elements its record will read back as. */
export function pairKeplerParams(row: BinaryElements): KeplerRelationParams | null {
  if (!hasRenderableOrbit(row)) return null;
  return { tier: row.iRad === null ? 2 : 1, elements: relationToElements(row) };
}

/** R at the pair's sep+PA epoch (J2000 when it states none), as an ICRS pc
 *  offset of the secondary from the primary at `primaryXyzPc`. */
export function relationBaselineOffsetPc(
  r: Pick<BinaryElements, 'sepPaEpochJd'>,
  params: KeplerRelationParams,
  primaryXyzPc: Vec3,
): Vec3 {
  const baselineJd = r.sepPaEpochJd !== null && Number.isFinite(r.sepPaEpochJd) ? r.sepPaEpochJd : J2000_JD;
  return evaluateOrbitOffsetPc(params.elements, params.tier, baselineJd, primaryXyzPc);
}
