// A proper motion for a row whose direction tier carries none: Tycho-2 by TYC
// → CNS5 by GJ → V/70A by GJ → bibcoded SIMBAD, with the Gaia-bibcode skip rule. See
// README.md.

import { gaiaRefusals, refusedPublicationCited } from '../gaia-distrust';
import type { DirectionSolution } from '../direction-cascade';
import type { VelocityVia } from '../velocity';
import type { GaiaAstrometryRow } from '../../sources/gaia-astrometry-source';
import type { Tycho2Row } from '../../tycho2-parse';
import type { CitedProperMotion } from '../../cited-proper-motion';
import type { GlieseProperMotion } from '../../gliese-astrometry-pure';
import type { ProperMotion } from '../../../../src/astro-core/equatorial-basis';
import type { CarryingMotion } from '../../measured-position/measured-position-pure';
import { tycho2Motion } from '../../measured-position/source-positions-pure';
import type { CascadeResult, CascadeRefusal, UniformValues } from '../../cascade-result';

export const PM_RESCUE_VIA_VALUES = [
  'tycho2',
  'cns5',
  'gliese',
  'simbad',
  'none',
] as const;

export type PmRescueVia = (typeof PM_RESCUE_VIA_VALUES)[number];

/** The catalogue each rescue route credits in `velocityVia`, which pins PM
 *  provenance across the whole catalogue rather than this cohort. `none` lands
 *  on the same zero fall-through the direction tiers use. */
export const VELOCITY_VIA_BY_PM_RESCUE: Record<PmRescueVia, VelocityVia> = {
  tycho2: 'tycho2_pm',
  cns5: 'cns5_pm',
  gliese: 'gliese_pm',
  simbad: 'simbad_pm',
  none: 'zero',
};

/** The record's own designation-joined candidates, already resolved by the
 *  callers that need them for the direction and V cascades. Tycho-2 arrives as
 *  its whole row because it publishes no per-value citation and needs none.
 *  `gaia` is the record's own Gaia row, which decides the skip rule. */
export interface PmRescueSources {
  tycho2: Tycho2Row | null;
  cns5: CitedProperMotion | null;
  /** V/70A's, off a row measuring the record's own star (`lookupGlieseOwnRow`). */
  gliese: GlieseProperMotion | null;
  simbad: CitedProperMotion | null;
  gaia: GaiaAstrometryRow | null;
}

/** A courier's PM the Gaia-bibcode skip rule rejected. */
export type PmRescueRefusal = CascadeRefusal<'cns5' | 'simbad', 'gaia_release'>;

/** mas/yr, μ_α* cos δ-applied. */
export type PmRescueResolution = CascadeResult<
  UniformValues<PmRescueVia, CarryingMotion>,
  PmRescueRefusal
>;

/** The rescue's routing partition, pinned as `pmRescue*`: each tier, and the
 *  residual split by whether a skip rule refused something — "refused" and
 *  "absent" are counted apart, as the residual policy requires. */
export const PM_RESCUE_OUTCOMES = [
  'tycho2',
  'cns5',
  'gliese',
  'simbad',
  'gaia_bibcode_skipped',
  'none',
] as const;

export type PmRescueOutcome = (typeof PM_RESCUE_OUTCOMES)[number];

export function pmRescueOutcome(res: PmRescueResolution): PmRescueOutcome {
  if (res.via !== 'none') return res.via;
  return res.refusals.length > 0 ? 'gaia_bibcode_skipped' : 'none';
}

/** The catalogue a resolved proper motion came from; `zero` where none states one. */
export function properMotionVia({ velVia }: Pick<DirectionSolution, 'velVia'>, rescue: PmRescueResolution | null): VelocityVia {
  return rescue === null ? velVia : VELOCITY_VIA_BY_PM_RESCUE[rescue.via];
}

const withoutErrors = ({ pmRaMasyr, pmDecMasyr }: ProperMotion): CarryingMotion => ({ pmRaMasyr, pmDecMasyr, pmRaErrorMasyr: null, pmDecErrorMasyr: null });

/** See README.md#what-reaches-it-and-where-it-goes. */
export function resolvePmRescue(
  { tycho2, cns5, gliese, simbad, gaia }: PmRescueSources,
): PmRescueResolution {
  const refusals: PmRescueRefusal[] = [];
  const fromTycho2 = tycho2 === null ? null : tycho2Motion(tycho2);
  if (tycho2 !== null && fromTycho2 !== null) return { via: 'tycho2', value: fromTycho2, evidence: [tycho2.ref], refusals };
  const refused = gaiaRefusals(gaia);
  const courier = (via: 'cns5' | 'simbad', cited: CitedProperMotion | null): PmRescueResolution | null => {
    if (cited === null) return null;
    const publication = refusedPublicationCited(cited.bibcode, refused);
    if (publication !== null) {
      refusals.push({ tier: via, reason: publication, ref: cited.ref });
      return null;
    }
    return { via, value: withoutErrors(cited), evidence: [cited.ref], refusals };
  };
  const fromCns5 = courier('cns5', cns5);
  if (fromCns5 !== null) return fromCns5;
  if (gliese !== null) {
    return {
      via: 'gliese', value: withoutErrors(gliese), evidence: [gliese.ref], refusals,
    };
  }
  return courier('simbad', simbad) ?? { via: 'none', refusals };
}
