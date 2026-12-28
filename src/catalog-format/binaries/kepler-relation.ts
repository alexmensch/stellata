// Which binaries.bin records are Kepler-evaluable, and their offset at the stored epoch. See README.md.

import { J2000_JD } from '../../astro-core/astronomy-constants';
import { evaluateOrbitOffsetPc, type OrbitalElements, type Vec3 } from '../../astro-core/binary-orbit-pure';
import { FLAG_HAS_INCLINATION, FLAG_HAS_ORBIT, type DecodedBinaryRecord } from './binaries-format';

export function relationToElements(r: DecodedBinaryRecord): OrbitalElements {
  return {
    P: r.pDays,
    T: r.tJd,
    e: r.e,
    a: r.aAU,
    i: Number.isFinite(r.iRad) ? r.iRad : 0,
    omega: Number.isFinite(r.omegaRad) ? r.omegaRad : 0,
    Omega: Number.isFinite(r.OmegaRad) ? r.OmegaRad : 0,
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

/** R at the record's sep+PA epoch (J2000 when it carries none), as an ICRS pc
 *  offset of the secondary from the primary at `primaryXyzPc`. */
export function relationBaselineOffsetPc(
  r: DecodedBinaryRecord,
  params: KeplerRelationParams,
  primaryXyzPc: Vec3,
): Vec3 {
  const baselineJd = Number.isFinite(r.sepPaEpochJd) ? r.sepPaEpochJd : J2000_JD;
  return evaluateOrbitOffsetPc(params.elements, params.tier, baselineJd, primaryXyzPc);
}
