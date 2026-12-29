// Per-row sky-direction resolution for the catalog build: Gaia DR3 5p →
// HIP2 → Tycho-2 → CNS5 → SIMBAD, with proper-motion propagation to the
// J2016.0 scene epoch. See ./README.md#direction-resolution.

import { gaia5pUnreliable, gaiaHas5pSolution } from './gaia-distrust';
import { type VelocityVia } from './velocity';
import type { MeasuredPosition } from '../measured-position/measured-position-pure';
import {
  cns5Position, gaiaPosition, hip2Position, simbadPosition, tycho2Position, type Tycho2SolutionKind,
} from '../measured-position/source-positions-pure';
import type { SimbadRecordKeys } from '../simbad/simbad-namespace-ladder-pure';
import type { Tycho2Row } from '../tycho2-parse';
import type { AnySourceRowRef, GroupRowRef } from '../../util/sources/row-ref-pure';
import type { GaiaAstrometryRow } from '../sources/gaia-astrometry-source';
import type { CalibratedGaiaRow } from './gaia-calibration/calibrated-row-pure';
import type { Hip2AstrometryRow } from '../sources/hip2-source';
import {
  lookupCns5Astrometry,
  type Cns5Astrometry,
} from '../classic-ids/classic-ids-parse';
import type { SimbadAstrometry } from '../simbad/simbad-values-parse';
import type { CascadeResult, CascadeRefusal, UniformValues } from '../cascade-result';

export const HIP2_PM_DELTA_THRESHOLD_MASYR = 50.0;
/** HIP2's proper motion displaces a disagreeing Gaia one only on a star with a
 *  companion this close: README.md#the-close-companion-gate. */
export const HIP2_COMPANION_SEPARATION_ARCSEC = 5.0;

/** The reference datasets this cascade routes between. It is not their only
 *  reader — `gaiaAstrometry` also carries the photometry the V and ci cascades
 *  transform and the rv the radial term takes, and `tycho2` the BT/VT the V
 *  cascade reduces — so a column added for one cascade arrives for all of
 *  them, and the bundle is named for the cascade that ROUTES on it rather than
 *  for sole ownership. */
export interface DirectionSources {
  gaiaAstrometry: Map<string, CalibratedGaiaRow>;
  hip2: Map<number, Hip2AstrometryRow>;
  /** Every source with an NSS two-body orbit, to its row. */
  nss: ReadonlyMap<string, GroupRowRef<string>>;
  tycho2: Map<string, Tycho2Row>;
  cns5: Map<string, Cns5Astrometry>;
}

/** What `resolveDirection` reads of the sources: lookups only. */
export type DirectionLookups = {
  readonly [K in keyof DirectionSources]: DirectionSources[K] extends Map<infer Key, infer V> ? ReadonlyMap<Key, V> : DirectionSources[K];
};

/** One record's own designations, plus the SIMBAD row the namespace ladder
 *  already resolved for it. Extends `SimbadRecordKeys` rather than restating
 *  it: the cascade's three designation-joined tiers key on exactly the
 *  namespaces that ladder walks, so a namespace added there is one the
 *  cascade can reach without a second shape to keep in step. The resolved
 *  SIMBAD row rides along because `resolveRadialVelocity` takes its value the
 *  same way — one lookup per record serves both terms of the velocity. */
export interface DirectionInputs extends SimbadRecordKeys {
  simbad: SimbadAstrometry | null;
  /** The star's closest WDS companion; null where no pair row states a separation. */
  closestCompanionArcsec: number | null;
  /** The record's curated solution (`../record/curated-records.ts`). */
  curated: DirectionSolution | null;
}

export const DIRECTION_VIA_VALUES = [
  'gaia_5p',
  'gaia_2p',
  'gaia_nss_systemic',
  'hip2_saturated',
  'hip2_pm_discrepant',
  'tycho2',
  'cns5',
  'simbad',
  'curated',
] as const;

export type DirectionVia = (typeof DIRECTION_VIA_VALUES)[number];

/** The astrometric solution one tier selected, not advanced: only
 *  `resolveProperMotion` (space-motion.ts) knows the motion the star ends up on. */
export interface DirectionSolution {
  readonly position: MeasuredPosition;
  readonly velVia: VelocityVia;
}

/** A Gaia 5p solution passed over: its PM disagrees with HIP2's (orbit
 *  corruption), or the fit is 2p and HIP2 covers the star. */
export type DirectionRefusal = CascadeRefusal<'gaia_5p', 'pm_disagrees_with_hip2' | 'no_5p_solution'>;

/** `none` is a record no tier states a position for — a /docs/catalog-driver.md#61-record-parity park. */
export type DirectionResolution = CascadeResult<
  Omit<UniformValues<DirectionVia, DirectionSolution>, 'tycho2'>
    & { tycho2: DirectionSolution & { readonly tycho2Solution: Tycho2SolutionKind } },
  DirectionRefusal
>;

/** |Δμ| > 50 mas/yr on either axis between the Gaia 5p and HIP2 PMs — the
 *  catalogue's and the binaries' Stage 3 one gate. Missing PM on either side →
 *  no comparison possible → false. */
export function hip2PmDisagrees(
  gaia: Pick<GaiaAstrometryRow, 'pmraMasyr' | 'pmdecMasyr'>,
  hip2: Pick<Hip2AstrometryRow, 'pmRaMasyr' | 'pmDeMasyr'>,
): boolean {
  if (
    gaia.pmraMasyr === null || gaia.pmdecMasyr === null
    || hip2.pmRaMasyr === null || hip2.pmDeMasyr === null
  ) return false;
  return (
    Math.abs(gaia.pmraMasyr - hip2.pmRaMasyr) > HIP2_PM_DELTA_THRESHOLD_MASYR
    || Math.abs(gaia.pmdecMasyr - hip2.pmDeMasyr) > HIP2_PM_DELTA_THRESHOLD_MASYR
  );
}

/** `via` where the solution states a motion of its own, else `zero`. */
const solutionOf = (position: MeasuredPosition, via: VelocityVia): DirectionSolution =>
  ({ position, velVia: position.motion === null ? 'zero' : via });

/** Select the astrometric solution one spine row's sky direction comes from,
 *  through the trust cascade. Route semantics + priority order in ./README.md#direction-resolution.
 *
 *  The solution is NOT advanced here: `positionOnMotion` (space-motion.ts) does
 *  that on the motion `resolveProperMotion` settles on, which may be another catalogue's.
 *
 *  `none` only when no tier reaches the row at all. That is a record with no
 *  owned direction, which `/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers` makes a /docs/catalog-driver.md#6-parity--the-gate-on-any-membership-change
 *  membership event rather than a silent keep — the walk parks it as
 *  `no_position`. */
export function resolveDirection(
  { sourceId, hip, tyc, gl, simbad, closestCompanionArcsec, curated }: DirectionInputs,
  sources: DirectionLookups,
): DirectionResolution {
  const gaia = sourceId !== null
    ? sources.gaiaAstrometry.get(sourceId)
    : undefined;
  const hip2 = hip !== null ? sources.hip2.get(hip) : undefined;
  const refusals: DirectionRefusal[] = [];
  const hit = <V extends DirectionVia>(
    via: V, value: Extract<DirectionResolution, { via: V }>['value'], evidence: readonly AnySourceRowRef[],
  ): DirectionResolution => ({ via, value, evidence, refusals }) as DirectionResolution;

  const gaiaSolution = (g: GaiaAstrometryRow) => solutionOf(gaiaPosition(g), 'gaia_pm');
  const hip2Solution = (h: Hip2AstrometryRow) => solutionOf(hip2Position(h), 'hip2_pm');

  if (gaia !== undefined && gaiaHas5pSolution(gaia)) {
    const nss = sourceId !== null ? sources.nss.get(sourceId) : undefined;
    if (nss !== undefined && gaia5pUnreliable(gaia)) {
      return hit('gaia_nss_systemic', gaiaSolution(gaia), [gaia.ref, nss]);
    }
    const closePair = closestCompanionArcsec !== null && closestCompanionArcsec <= HIP2_COMPANION_SEPARATION_ARCSEC;
    if (closePair && hip2 !== undefined && hip2PmDisagrees(gaia, hip2)) {
      refusals.push({ tier: 'gaia_5p', reason: 'pm_disagrees_with_hip2', ref: gaia.ref });
      return hit('hip2_pm_discrepant', hip2Solution(hip2), [hip2.ref]);
    }
    return hit('gaia_5p', gaiaSolution(gaia), [gaia.ref]);
  }

  if (hip2 !== undefined) {
    if (gaia !== undefined) refusals.push({ tier: 'gaia_5p', reason: 'no_5p_solution', ref: gaia.ref });
    return hit('hip2_saturated', hip2Solution(hip2), [hip2.ref]);
  }

  // 2p (position-only) Gaia row with no HIP2 cover: keep the Gaia
  // positional anchor, unpropagated when PM is absent — mirrors
  // stage3's gaia_5p fall-through.
  if (gaia !== undefined) return hit('gaia_2p', gaiaSolution(gaia), [gaia.ref]);

  // Designation-joined tiers, for the rows Gaia and HIP2 both miss. Each
  // joins on the record's OWN identifier — a value join, never positional —
  // and each states its own epoch, so a tier supplying the position supplies
  // the proper motion that carries it forward wherever its solution has one.
  const tycho2 = tyc !== null ? sources.tycho2.get(tyc) : undefined;
  if (tycho2 !== undefined) {
    const { solution, position } = tycho2Position(tycho2);
    return hit('tycho2', { ...solutionOf(position, 'tycho2_pm'), tycho2Solution: solution }, [tycho2.ref]);
  }

  const cns5 = lookupCns5Astrometry(sources.cns5, gl);
  if (cns5 !== null) return hit('cns5', solutionOf(cns5Position(cns5), 'cns5_pm'), [cns5.ref]);

  if (simbad !== null) return hit('simbad', solutionOf(simbadPosition(simbad), 'simbad_pm'), [simbad.ref]);

  if (curated !== null) return hit('curated', curated, []);

  return { via: 'none', refusals };
}
