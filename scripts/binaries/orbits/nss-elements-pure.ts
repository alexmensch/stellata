// Gaia DR3 NSS two-body orbits as canonical orbital elements, and Gaia's astrometric-detectability regime. See README.md.

import { secondaryShare } from '../masses/mass-estimate-pure';
import { DAYS_PER_JULIAN_YEAR, DEG_TO_RAD } from '../../../src/astro-core/astronomy-constants';
import { jdOfJulianYear } from '../../../src/astro-core/precession';
import { GAIA_DR3_REF_EPOCH } from '../../catalog/measured-position/source-positions-pure';
import { NSS_SOLUTION_TYPES, type NssOrbitRow } from '../load/gaia-pure';
import { pyMod } from '../../../src/astro-core/angles';

/** NSS `t_periastron` counts days from here. */
export const GAIA_DR3_REF_EPOCH_JD = jdOfJulianYear(GAIA_DR3_REF_EPOCH);

export const NSS_PERIOD_THRESHOLD_DAYS = 3 * DAYS_PER_JULIAN_YEAR;
export const NSS_SEPARATION_THRESHOLD_MAS = 1000;

/** The relative orbit's a in AU: `measured`, converted on the pair's distance,
 *  or `withheld_overweight`, a conversion heavier than any plausible system
 *  (../orbits/README.md#the-shape-of-a-result). */
export type OrbitA =
  | { readonly kind: 'measured'; readonly au: number }
  | { readonly kind: 'withheld_overweight'; readonly au: number };

export function measuredA(au: number | null): OrbitA | null {
  return au === null ? null : { kind: 'measured', au };
}

/** The a a reader may draw or weigh with; null for none and for a withheld one. */
export function measuredAu(e: OrbitElements): number | null {
  return e.a?.kind === 'measured' ? e.a.au : null;
}

/** The days / JD / radians the runtime orbit reads; null where the solution
 *  does not constrain the element. */
export interface OrbitElements {
  readonly pDays: number | null;
  readonly tJd: number | null;
  readonly e: number | null;
  readonly a: OrbitA | null;
  readonly iRad: number | null;
  /** ω, the argument of periastron. */
  readonly periastronRad: number | null;
  /** Ω, the longitude of the ascending node. */
  readonly nodeRad: number | null;
  /** M₂ / (M₁ + M₂). */
  readonly q: number | null;
}

export interface Campbell {
  readonly aMas: number;
  readonly iRad: number;
  /** In [0, π): the Thiele-Innes algebra cannot tell the ascending node from the descending one. */
  readonly nodeRad: number;
  readonly periastronRad: number;
}

/** Heintz 1978 (/data/papers/index.md#heintz1978) / Halbwachs 2023
 *  (/data/papers/index.md#halbwachs2023) Appendix A; null for a degenerate quartet. */
export function thieleInnesToCampbell(A: number, B: number, F: number, G: number): Campbell | null {
  const u = (A * A + B * B + F * F + G * G) / 2;
  const v = A * G - B * F;
  const disc = u * u - v * v;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const aSq = u + root;
  if (aSq <= 0) return null;
  const cosISq = Math.max(0, Math.min(1, (u - root) / aSq));
  const cosI = v < 0 ? -Math.sqrt(cosISq) : Math.sqrt(cosISq);
  const sum = Math.atan2(B - F, A + G);
  const diff = Math.atan2(-B - F, A - G);
  let periastronRad = (sum + diff) / 2;
  let nodeRad = (sum - diff) / 2;
  if (nodeRad < 0) {
    nodeRad += Math.PI;
    periastronRad += Math.PI;
  }
  return { aMas: Math.sqrt(aSq), iRad: Math.acos(cosI), nodeRad, periastronRad: pyMod(periastronRad, 2 * Math.PI) };
}

function rowCampbell(row: NssOrbitRow): Campbell | null {
  const { aThieleInnes: A, bThieleInnes: B, fThieleInnes: F, gThieleInnes: G } = row;
  return A === null || B === null || F === null || G === null ? null : thieleInnesToCampbell(A, B, F, G);
}

const degToRad = (deg: number | null): number | null => (deg === null ? null : deg * DEG_TO_RAD);

/** README.md#conventions-the-outputs-rest-on */
export function nssToCanonicalElements(row: NssOrbitRow): OrbitElements | null {
  const kind = NSS_SOLUTION_TYPES.get(row.solutionType)?.kind;
  if (kind === undefined) return null;
  const angles = ((): Pick<OrbitElements, 'iRad' | 'periastronRad' | 'nodeRad'> => {
    switch (kind) {
      case 'thiele_innes': {
        const c = rowCampbell(row);
        return { iRad: c?.iRad ?? null, periastronRad: c?.periastronRad ?? null, nodeRad: c?.nodeRad ?? null };
      }
      case 'eclipsing':
        return { iRad: degToRad(row.inclination), periastronRad: degToRad(row.argPeriastron), nodeRad: null };
      case 'spectroscopic':
        return { iRad: null, periastronRad: degToRad(row.argPeriastron), nodeRad: null };
    }
  })();
  const { massRatio, velocities } = row;
  return {
    pDays: row.period,
    tJd: row.tPeriastron === null ? null : row.tPeriastron + GAIA_DR3_REF_EPOCH_JD,
    e: row.eccentricity,
    a: null,
    ...angles,
    q: massRatio !== null && massRatio > 0 ? secondaryShare(1, massRatio) : velocities && secondaryShare(velocities.k2Kms, velocities.k1Kms),
  };
}

/** Period under 3 yr, or a photocentre orbit under 1″; a row stating neither is outside. */
export function nssInRegime(row: NssOrbitRow): boolean {
  if (row.period !== null && row.period < NSS_PERIOD_THRESHOLD_DAYS) return true;
  if (NSS_SOLUTION_TYPES.get(row.solutionType)?.kind !== 'thiele_innes') return false;
  const c = rowCampbell(row);
  return c !== null && c.aMas < NSS_SEPARATION_THRESHOLD_MAS;
}
