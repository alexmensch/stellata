// Rule 4: each component sits within its stated separation of its own pair's anchor, in 3D. See README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor.

import { angleBetweenRad } from '../../../../src/astro-core/angles';
import { ARCSEC_TO_RAD, AU_PER_PC, DEG_TO_RAD } from '../../../../src/astro-core/astronomy-constants';
import type { Vec3 } from '../../../../src/astro-core/binary-orbit-pure';
import { dot, equatorialTangentBasisAt, polarToTangent } from '../../../../src/astro-core/equatorial-basis';
import { julianYearOfJd } from '../../../../src/astro-core/precession';
import type { DecodedBinaryRecord } from '../../../../src/catalog-format/binaries/binaries-format';
import { keplerRelationParams, relationBaselineOffsetPc, type KeplerRelationParams } from '../../../../src/catalog-format/binaries/kepler-relation';
import { CATALOG_SCENE_EPOCH } from '../../../../src/catalog-format/record/catalog-pure';
import { RADIAL_SEPARATION_SIGMA } from '../../../binaries/optical/separation-pure';
import { WDS_SUMM_RHO_STEP_ARCSEC, WDS_SUMM_THETA_STEP_DEG } from '../../../wds/wds-pure';
import { pairKey, type Violation } from './violations-pure';

/** A record as `catalog.bin` draws it: pc at `CATALOG_SCENE_EPOCH`, velocity pc/yr. */
export interface PlacedRecord {
  readonly sid: number;
  readonly x: number; readonly y: number; readonly z: number;
  readonly vx: number; readonly vy: number; readonly vz: number;
}

/** A `multiples.tsv` pair whose two ends are drawn, with its WDS ρ, θ and epoch.
 *  A null epoch is a synthesized ρ = 0 (unresolved), a claim with no epoch,
 *  judged where `catalog.bin` draws the pair. */
export interface WdsPair {
  readonly systemId: string;
  readonly primary: number;
  readonly secondary: number;
  readonly sepArcsec: number;
  readonly paDeg: number | null;
  readonly epochJd: number | null;
}

/** A `binaries.bin` relation and the WDS pair it was built from. */
export interface OrbitPair {
  readonly relation: DecodedBinaryRecord;
  readonly systemId: string;
}

export interface SeparationInputs {
  readonly records: readonly PlacedRecord[];
  readonly relations: readonly OrbitPair[];
  readonly wdsPairs: readonly WdsPair[];
  /** Every record's own parallax-derived distance error, by SID; null for a record with no parallax. */
  readonly ownSigmaPc: ReadonlyMap<number, number | null>;
}

export const SEPARATION_REASONS = {
  orbitOffset: 'orbit.offset',
  orbitCollocated: 'orbit.collocated',
  orbitDistance: 'orbit.distance',
  orbitWds: 'orbit.wds',
  wdsSky: 'wds.sky',
  wdsDepth: 'wds.depth',
  wdsDepthUnmeasured: 'wds.depth-unmeasured',
} as const;

/** A row's subject is the WDS pair whose ρ or orbit it is measured against;
 *  `miss` is how far the drawn offset is from the stated one. */
export const SEPARATION_COLUMNS = ['unit', 'miss', 'allowance'] as const;

function float32Ulp(magnitude: number): number {
  return magnitude === 0 ? 0 : 2 ** (Math.floor(Math.log2(magnitude)) - 23);
}

/** The most two float32-stored positions' difference can be off by: an ulp per axis. */
export function offsetResolutionPc(a: Vec3, b: Vec3): number {
  const m = Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(a.z), Math.abs(b.x), Math.abs(b.y), Math.abs(b.z));
  return Math.sqrt(3) * float32Ulp(m);
}

/** d·(sec θ − 1): how far apart in distance two placements of one sky offset θ
 *  at distance d can sit, on the sphere and on the tangent plane, as the
 *  promotion and coherence passes each place a companion. Written through
 *  sin²(θ/2) so it does not cancel at arcsecond θ. */
export function placementSpreadPc(distancePc: number, thetaRad: number): number {
  const half = Math.sin(thetaRad / 2);
  return (distancePc * 2 * half * half) / Math.cos(thetaRad);
}

const at = (r: PlacedRecord, dtYr: number): Vec3 => ({ x: r.x + r.vx * dtYr, y: r.y + r.vy * dtYr, z: r.z + r.vz * dtYr });
const norm = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const sig = (n: number): string => n.toPrecision(3);

/** How far on the sky an orbit's offset at the WDS epoch lies from the WDS ρ and θ, and the most
 *  their printed steps allow; null where WDS dates no place, or the orbit's direction is a convention (Tier 2). */
function orbitWdsMiss(orbit: KeplerRelationParams, from: Vec3, w: WdsPair): { miss: number; allowance: number } | null {
  if (orbit.tier === 2 || w.epochJd === null || (w.paDeg === null && w.sepArcsec !== 0)) return null;
  const at = equatorialTangentBasisAt(from.x, from.y, from.z);
  if (at === null) return null;
  const stated = relationBaselineOffsetPc({ sepPaEpochJd: w.epochJd }, orbit, from);
  const wds = polarToTangent(w.sepArcsec, w.paDeg ?? 0);
  const arcsec = (pc: number): number => pc / at.rPc / ARCSEC_TO_RAD;
  return {
    miss: Math.hypot(arcsec(dot(stated, at.basis.east)) - wds.eastArcsec, arcsec(dot(stated, at.basis.north)) - wds.northArcsec),
    allowance: Math.hypot(WDS_SUMM_RHO_STEP_ARCSEC / 2, w.sepArcsec * (WDS_SUMM_THETA_STEP_DEG / 2) * DEG_TO_RAD),
  };
}

/** Orbit pairs against R at their sep+PA epoch, and R itself against the pair's WDS measure; every other WDS pair whose
 *  secondary is a record of its own against its ρ on the sky and its
 *  members' distance errors in depth. */
export function separationViolations(inputs: SeparationInputs): Violation[] {
  const { records } = inputs;
  const record = (idx: number): PlacedRecord => {
    const r = records[idx];
    if (r === undefined) throw new Error(`separation: record ${idx} is outside catalog.bin's ${records.length}`);
    return r;
  };
  const ownSigma = (r: PlacedRecord): number | null => {
    const sigma = inputs.ownSigmaPc.get(r.sid);
    if (sigma === undefined) throw new Error(`separation: SID ${r.sid} has no own distance error`);
    return sigma;
  };
  const out: Violation[] = [];
  const row = (p: PlacedRecord, s: PlacedRecord, reason: string, subject: string, unit: string, miss: number, allowance: number) =>
    out.push({ key: pairKey(p.sid, s.sid), subject, reason, values: [unit, sig(miss), sig(allowance)] });

  const orbitPairs = new Map<string, KeplerRelationParams>();
  for (const { relation: r, systemId } of inputs.relations) {
    const params = keplerRelationParams(r);
    if (params === null) continue;
    const p = record(r.primaryIdx);
    const s = record(r.secondaryIdx);
    const baked = minus(s, p);
    const stated = relationBaselineOffsetPc(r, params, p);
    orbitPairs.set(`${r.primaryIdx},${r.secondaryIdx}`, params);
    const allowanceAu = offsetResolutionPc(p, s) * AU_PER_PC;
    const collocated = norm(baked) === 0;
    const missAu = (params.tier === 2 && !collocated
      ? Math.abs(norm(baked) - norm(stated))
      : norm(minus(baked, stated))) * AU_PER_PC;
    if (missAu <= allowanceAu) continue;
    const reason = collocated ? SEPARATION_REASONS.orbitCollocated
      : params.tier === 2 ? SEPARATION_REASONS.orbitDistance : SEPARATION_REASONS.orbitOffset;
    row(p, s, reason, systemId, 'au', missAu, allowanceAu);
  }

  for (const w of inputs.wdsPairs) {
    if (w.primary === w.secondary) continue;
    const pr = record(w.primary);
    const sr = record(w.secondary);
    const orbit = orbitPairs.get(`${w.primary},${w.secondary}`);
    if (orbit !== undefined) {
      const against = orbitWdsMiss(orbit, pr, w);
      if (against !== null && against.miss > against.allowance) {
        row(pr, sr, SEPARATION_REASONS.orbitWds, w.systemId, 'arcsec', against.miss, against.allowance);
      }
      continue;
    }
    const dt = w.epochJd === null ? 0 : julianYearOfJd(w.epochJd) - CATALOG_SCENE_EPOCH;
    const p = at(pr, dt);
    const s = at(sr, dt);
    const resolutionPc = offsetResolutionPc(p, s);
    const distancePc = norm(p);
    const thetaRad = angleBetweenRad(p.x, p.y, p.z, s.x, s.y, s.z);
    const skyArcsec = thetaRad / ARCSEC_TO_RAD;
    const skyAllowance = WDS_SUMM_RHO_STEP_ARCSEC / 2 + resolutionPc / distancePc / ARCSEC_TO_RAD;
    const skyMiss = Math.abs(skyArcsec - w.sepArcsec);
    if (skyMiss > skyAllowance) row(pr, sr, SEPARATION_REASONS.wdsSky, w.systemId, 'arcsec', skyMiss, skyAllowance);

    const depthPc = Math.abs(norm(s) - distancePc);
    const sigmaS = ownSigma(sr);
    const measured = sigmaS !== null;
    const depthAllowancePc = resolutionPc + placementSpreadPc(distancePc, thetaRad)
      + (measured ? RADIAL_SEPARATION_SIGMA * Math.hypot(sigmaS, ownSigma(pr) ?? 0) : 0);
    if (depthPc > depthAllowancePc) {
      const reason = measured ? SEPARATION_REASONS.wdsDepth : SEPARATION_REASONS.wdsDepthUnmeasured;
      row(pr, sr, reason, w.systemId, 'au', depthPc * AU_PER_PC, depthAllowancePc * AU_PER_PC);
    }
  }
  return out;
}
