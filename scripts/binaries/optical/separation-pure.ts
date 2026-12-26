// Two parallaxes and a ρ as a 3D separation, held to the widest a bound pair can be. See README.md#what-each-witness-decides.

import { AU_PER_PC } from '../../../src/astro-core/astronomy-constants';
import { parallaxGapSigma, type Parallax } from '../astrometry/parallax-pure';
import type { ComponentAstrometry } from '../astrometry/routes-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { starMeasurements } from '../placement/star-measurements-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import type { PairEvidence } from './evidence-pure';
import { compared, excusedByNssOnly, sideParallax, type MeasuredSide } from './parallax-sides-pure';

/** The Galactic tidal-disruption limit for field binaries. */
export const SEPARATION_LIMIT_PC = 1.0;
/** A parallax depth gap counts toward 3D separation only past this many σ of the combined error. */
export const RADIAL_SEPARATION_SIGMA = 3.0;
/** The separation gate fires only off an own parallax at least this well measured. */
export const SEPARATION_POE_MIN = 5.0;

/** A gap this many σ of the combined error decides alone. */
export const DECISIVE_GAP_SIGMA = 10.0;

/** 3D separation in AU of two positive parallaxes ρ apart on the sky; the depth gap counts only when significant. */
export function separationAu(ref: Parallax, other: Parallax, rhoArcsec: number | null): number {
  const dRefPc = 1000.0 / ref.parallaxMas;
  const projectedAu = (rhoArcsec ?? 0.0) * dRefPc;
  const sigmaCombined = Math.hypot(ref.parallaxErrorMas ?? 0.0, other.parallaxErrorMas ?? 0.0);
  let radialAu = 0.0;
  if (Math.abs(ref.parallaxMas - other.parallaxMas) > RADIAL_SEPARATION_SIGMA * sigmaCombined) {
    const dOtherPc = 1000.0 / other.parallaxMas;
    radialAu = Math.abs(dOtherPc - dRefPc) * AU_PER_PC;
  }
  return Math.hypot(projectedAu, radialAu);
}

export function separationExceedsLimit(ref: Parallax, other: Parallax, rhoArcsec: number | null): boolean {
  return separationAu(ref, other, rhoArcsec) > SEPARATION_LIMIT_PC * AU_PER_PC;
}

export function pairBeyondSeparationLimit(
  primary: ResolvedComponent, secondary: ResolvedComponent, lentParallax: Parallax | null,
  rhoArcsec: number | null, indices: IdentifierIndices,
): boolean {
  for (const [c, other] of [[primary, secondary], [secondary, primary]] as const) {
    const side = sideParallax(c, indices);
    if (side.kind !== 'measured') continue;
    const otherSide = sideParallax(other, indices);
    if (otherSide.kind === 'distrusted') continue;
    const otherMeasured = otherSide.kind === 'measured' ? otherSide.parallax : lentParallax;
    if (otherMeasured === null) continue;
    const [own, otherPar] = compared(side.parallax, side.gaia, otherMeasured, otherSide.kind === 'measured' ? otherSide.gaia : null);
    if (own.parallaxErrorMas === null || own.parallaxErrorMas <= 0.0) continue;
    if (own.parallaxMas / own.parallaxErrorMas < SEPARATION_POE_MIN) continue;
    if (otherPar.parallaxMas <= 0.0) continue;
    if (separationExceedsLimit(own, otherPar, rhoArcsec)) return true;
  }
  return false;
}

export function separationTestimony({ pair, lent, indices }: PairEvidence): 'optical' | 'silent' {
  return pairBeyondSeparationLimit(pair.primary, pair.secondary, lent?.basis === 'sound' ? lent.parallax : null, pair.pair.rhoLast, indices) ? 'optical' : 'silent';
}

/** Two sides' own parallaxes on common footing, and how many σ of their combined error they differ by. */
export interface OwnParallaxGap {
  readonly primary: Parallax;
  readonly secondary: Parallax;
  readonly sigma: number;
}

type OwnParallax = Omit<MeasuredSide, 'kind'>;

/** Null unless both parallaxes are positive and state an error. */
function gapBetween(p: OwnParallax, s: OwnParallax): OwnParallaxGap | null {
  const [primary, secondary] = compared(p.parallax, p.gaia, s.parallax, s.gaia);
  const sigma = parallaxGapSigma(primary, secondary);
  return sigma === null || primary.parallaxMas <= 0.0 || secondary.parallaxMas <= 0.0 ? null : { primary, secondary, sigma };
}

/** The gap between trusted parallaxes: null where a side has none, or one only an NSS solution excuses. */
export function ownParallaxGap({ pair: { primary, secondary }, indices }: PairEvidence): OwnParallaxGap | null {
  const p = sideParallax(primary, indices);
  const s = sideParallax(secondary, indices);
  if (p.kind !== 'measured' || s.kind !== 'measured' || excusedByNssOnly(p) || excusedByNssOnly(s)) return null;
  return gapBetween(p, s);
}

function decisive(gap: OwnParallaxGap | null, rhoArcsec: number | null): 'optical' | 'silent' {
  return gap !== null && gap.sigma >= DECISIVE_GAP_SIGMA && separationExceedsLimit(gap.primary, gap.secondary, rhoArcsec) ? 'optical' : 'silent';
}

/** README.md#the-decisive-gap */
export function parallaxGapTestimony(e: PairEvidence): 'optical' | 'silent' {
  return decisive(ownParallaxGap(e), e.pair.pair.rhoLast);
}

type HeldParallax = OwnParallax & { readonly sound: boolean };

/** What Stage 3 measured of a side, a distrusted fit's or a borrowed parallax included. */
function measuredSide(c: ResolvedComponent, a: ComponentAstrometry, indices: IdentifierIndices): HeldParallax | null {
  const best = a.astrometryVia === 'unresolved' ? null : starMeasurements(c, a, indices).best;
  return best === null ? null : { parallax: best.value, gaia: best.gaia, sound: best.standing === 'sound' };
}

/** The gap between the parallaxes the system placement reads; a side with none is at the distance lent to it, where that or the other side's is unsound. */
export function placedParallaxGap({ pair: { primary, secondary }, astrometry, lent, indices }: PairEvidence): OwnParallaxGap | null {
  const p = measuredSide(primary, astrometry.primary, indices);
  const s = measuredSide(secondary, astrometry.secondary, indices);
  if (p !== null && s !== null) return gapBetween(p, s);
  const own = p ?? s;
  if (own === null || lent === null || (own.sound && lent.basis === 'sound')) return null;
  return gapBetween(own, { parallax: lent.parallax, gaia: null });
}

/** README.md#a-disturbed-gap */
export function disturbedGapTestimony(e: PairEvidence): 'optical' | 'silent' {
  return decisive(placedParallaxGap(e), e.pair.pair.rhoLast);
}
