// The parallax behind every record's distance: the smallest-error direct
// measurement, then the couriers, a bound sibling's and V/70A's estimate. See
// README.md.

import { gaiaRefusals, refusedPublicationCited, type RefusedPublication } from '../gaia-distrust';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';
import type { CalibratedGaiaRow } from '../gaia-calibration/calibrated-row-pure';
import { parallaxSignalToNoise } from '../../cited-parallax';
import type { CitedParallax, MeasuredParallax } from '../../cited-parallax';
import type { CascadeResult, CascadeRefusal } from '../../cascade-result';
import type { AnySourceRowRef } from '../../../util/sources/row-ref-pure';
import type { SiblingParallax } from './pair-member-parallax';
import type { GlieseRow } from '../../gliese-parse-pure';
import { DIST_VIA_VALUES, type DistVia } from '../../../../src/catalog-format/record/catalog-pure';

/** Below this the parallax is not distinguishable from zero, so its inverse is
 *  unbounded above and carries no distance at all — a different failure from
 *  imprecision, which is why this is the gate rather than the ~20% bound that
 *  governs how BIASED an inversion is (Bailer-Jones 2015,
 *  /data/papers/index.md#bailerjones2015). Rows between the two ship, counted as
 *  `distLowPrecisionParallax`.
 *
 *  Ungated, re-keying this tier off the spine's editorial `dist_src` puts 19
 *  rows past 1,000 pc and one at 25,000 pc off a parallax of S/N 0.11 — the
 *  catastrophic-inversion failure the SU Cru report names. None survives this
 *  gate. */
export const PARALLAX_SN_FLOOR = 1.0;

/** The ~20% fractional error beyond which inverting a parallax is measurably
 *  biased. Not a gate here — these rows have no second source, so refusing
 *  costs the record — but the population is pinned so it stays visible for a
 *  Gaia DR4 revisit. */
export const PARALLAX_LOW_PRECISION_SN = 5.0;

/** A curated record at the world origin (../../record/README.md#curated-records). */
export interface OriginPlacement {
  readonly absoluteVMagnitude: number;
}

export interface ParallaxSources {
  gaia: CalibratedGaiaRow | null;
  hip2: Hip2AstrometryRow | null;
  cns5: CitedParallax | null;
  gliese: GlieseRow | null;
  simbad: CitedParallax | null;
  /** The best anchor-grade parallax this record's own bound siblings measured
   *  — `lookupPairMemberParallax`. */
  pairMember: SiblingParallax | null;
  /** The record's curated placement (`../../record/curated-records.ts`). */
  curated: OriginPlacement | null;
}

/** The tiers `resolveParallax` answers on: every `DistVia` but the two override layers. */
export const PARALLAX_TIERS = DIST_VIA_VALUES.filter(
  (via): via is Exclude<DistVia, 'bailer_jones' | 'published' | 'lmc_kinematic'> => via !== 'bailer_jones' && via !== 'published' && via !== 'lmc_kinematic',
);
export type ParallaxTier = (typeof PARALLAX_TIERS)[number];

/** The first-hand trigonometric measurements, compared on their errors; a tie
 *  keeps this order (README.md#the-smallest-error-wins). */
const DIRECT_TIERS = ['gaia_dr3_inversion', 'hip2_parallax', 'gliese_plx'] as const satisfies readonly ParallaxTier[];
type DirectTier = (typeof DIRECT_TIERS)[number];

interface DirectCandidate {
  readonly via: DirectTier;
  readonly value: MeasuredParallax;
  readonly ref: AnySourceRowRef;
}

/** An unstated error cannot win on it, so it loses to any stated one. */
function smallestError(candidates: readonly DirectCandidate[]): DirectCandidate | null {
  const error = (c: DirectCandidate): number => c.value.errMas ?? Infinity;
  return candidates.reduce<DirectCandidate | null>((best, c) => (best === null || error(c) < error(best) ? c : best), null);
}

/** A tier's parallax the floor or a skip rule refused. On a `none` result the
 *  refusals are what distinguish a row nothing measured from one whose only
 *  measurement this build will not stand behind — the residual policy
 *  (/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) counts the
 *  two apart — and `mas` is what companion promotion matches a pair row's
 *  stated distance against (`../../companions/identity/README.md#refused-parallax-refusal`). */
export type ParallaxRefusal =
  CascadeRefusal<ParallaxTier, 'below_sn_floor' | 'larger_error' | RefusedPublication> & { readonly mas: number };

/** `mas` always > 0. The curated exit carries no parallax: its record sits at
 *  the origin. */
export type ParallaxResolution = CascadeResult<
  Record<Exclude<ParallaxTier, 'curated'>, MeasuredParallax> & { curated: OriginPlacement },
  ParallaxRefusal
>;

/** The parallax is real but its fractional error exceeds
 *  `PARALLAX_LOW_PRECISION_SN`, so the inverted distance is biased. */
export function isLowPrecisionParallax(parallax: MeasuredParallax): boolean {
  const sn = parallaxSignalToNoise(parallax.mas, parallax.errMas);
  return sn !== null && sn < PARALLAX_LOW_PRECISION_SN;
}

function usable(plx: number | null): plx is number {
  return plx !== null && plx > 0;
}

/** Whether `PARALLAX_SN_FLOOR` refuses this parallax — the single statement of
 *  the rule, shared with the sibling index so the two cannot drift.
 *
 *  **An unstated error bar gets the benefit of the doubt.** The floor refuses a
 *  parallax measured to be indistinguishable from zero, which is a claim about
 *  a published error rather than about its absence; refusing on a missing one
 *  would discard a value on no evidence. No row of any index this cascade reads
 *  states a parallax without an error today, so the rule is a contract for the
 *  next re-pull rather than a live branch. */
export function belowParallaxSnFloor(plx: number, err: number | null): boolean {
  const sn = parallaxSignalToNoise(plx, err);
  return sn !== null && sn < PARALLAX_SN_FLOOR;
}

/** The smallest-error direct measurement, else the tiers below in order:
 *  README.md#the-cascade. The S/N floor gates every tier but Gaia, whose
 *  low-S/N case Bailer-Jones handles; a courier may not re-serve a publication
 *  refused above it. */
export function resolveParallax(
  { gaia, hip2, cns5, gliese, simbad, pairMember, curated }: ParallaxSources,
): ParallaxResolution {
  const refusals: ParallaxRefusal[] = [];
  const refused = new Set<RefusedPublication>(gaiaRefusals(gaia));
  const hit = (
    via: Exclude<ParallaxTier, 'curated'>, value: MeasuredParallax, ref: AnySourceRowRef,
  ): ParallaxResolution => ({ via, value, evidence: [ref], refusals });

  const courier = (
    via: 'cns5_plx' | 'simbad_plx', p: CitedParallax | null,
  ): ParallaxResolution | null => {
    if (p === null || !usable(p.mas)) return null;
    const publication = refusedPublicationCited(p.bibcode, refused);
    if (publication === null && !belowParallaxSnFloor(p.mas, p.errMas)) return hit(via, p, p.ref);
    refusals.push({ tier: via, reason: publication ?? 'below_sn_floor', mas: p.mas, ref: p.ref });
    return null;
  };

  const aboveFloor = (via: ParallaxTier, p: MeasuredParallax, ref: AnySourceRowRef): boolean => {
    if (!belowParallaxSnFloor(p.mas, p.errMas)) return true;
    refusals.push({ tier: via, reason: 'below_sn_floor', mas: p.mas, ref });
    return false;
  };

  const v70a = (trigonometric: boolean): MeasuredParallax | null => {
    const p = gliese?.parallax ?? null;
    return p !== null && p.trigonometric === trigonometric && usable(p.mas) ? { mas: p.mas, errMas: p.errMas } : null;
  };

  const candidate = (via: DirectTier, value: MeasuredParallax, ref: AnySourceRowRef): DirectCandidate | null => (
    via === 'gaia_dr3_inversion' || aboveFloor(via, value, ref) ? { via, value, ref } : null
  );
  const trigonometric = v70a(true);
  const byTier: Record<DirectTier, DirectCandidate | null> = {
    gaia_dr3_inversion: gaia !== null && usable(gaia.parallaxMas)
      ? candidate('gaia_dr3_inversion', { mas: gaia.parallaxMas, errMas: gaia.parallaxErrorMas }, gaia.ref) : null,
    hip2_parallax: hip2 !== null && usable(hip2.plxMas)
      ? candidate('hip2_parallax', { mas: hip2.plxMas, errMas: hip2.plxErrorMas }, hip2.ref) : null,
    gliese_plx: gliese !== null && trigonometric !== null ? candidate('gliese_plx', trigonometric, gliese.ref) : null,
  };
  if (hip2 !== null && usable(hip2.plxMas) && byTier.hip2_parallax === null) refused.add('hipparcos2');
  const measuredElsewhere = byTier.gaia_dr3_inversion !== null || byTier.hip2_parallax !== null;
  const direct = DIRECT_TIERS.flatMap((tier) => byTier[tier] ?? []);

  if (!measuredElsewhere) {
    const fromCns5 = courier('cns5_plx', cns5);
    if (fromCns5 !== null) return fromCns5;
  }

  const best = smallestError(direct);
  if (best !== null) {
    for (const c of direct.slice(0, direct.indexOf(best))) {
      refusals.push({ tier: c.via, reason: 'larger_error', mas: c.value.mas, ref: c.ref });
    }
    return hit(best.via, best.value, best.ref);
  }

  const fromSimbad = courier('simbad_plx', simbad);
  if (fromSimbad !== null) return fromSimbad;

  // A bound pair's components share a distance to a part in a million, so a
  // sibling's clean fit places this record where nothing measured on the record
  // itself survived — the claim system distance coherence already ships
  // catalogue-wide, reaching one tier further down. Below the second-order
  // indices because it lends a neighbour's measurement rather than serving this
  // star's own.
  if (pairMember !== null) return hit('pair_member_parallax', pairMember, pairMember.ref);

  // V/70A's photometric and spectroscopic parallaxes: a distance from colour and
  // spectral type, which is circular for a build that then derives the record's
  // own absolute magnitude from it. The bottom tier because it is the only one
  // that is not a parallax measurement of anything — even a bound sibling's fit
  // outranks it, being a measurement of a star at this distance. Above `none`
  // only because the alternative is no record: xi UMa (Gl 423 A/B, V 4.33/4.80)
  // is what sits here, its Gaia rows position-only, HIP 55203 absent from HIP2,
  // and its CNS5 and SIMBAD parallaxes both withdrawn DR2 fits.
  const photometric = v70a(false);
  if (gliese !== null && photometric !== null && aboveFloor('gliese_photometric_plx', photometric, gliese.ref)) {
    return hit('gliese_photometric_plx', photometric, gliese.ref);
  }

  if (curated !== null) return { via: 'curated', value: curated, evidence: [], refusals };

  return { via: 'none', refusals };
}

/** The shared order over a star's own direct measurements alone, for a test on two measured depths: V/70A's estimate is none. */
export function resolveOwnParallax(
  { gaia, hip2, gliese }: Pick<ParallaxSources, 'gaia' | 'hip2' | 'gliese'>,
): { readonly via: ParallaxTier; readonly value: MeasuredParallax } | null {
  const res = resolveParallax({ gaia, hip2, gliese, cns5: null, simbad: null, pairMember: null, curated: null });
  return res.via === 'none' || res.via === 'curated' || res.via === 'gliese_photometric_plx' ? null : res;
}
