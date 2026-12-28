// Two parallaxes and a ρ as a 3D separation, held to the widest a bound pair can be. See README.md#what-each-witness-decides.

import { AU_PER_PC } from '../../../src/astro-core/astronomy-constants';
import { comparedParallaxes } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { Parallax } from '../astrometry/parallax-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ParallaxReading } from '../placement/star-measurements-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import type { PairEvidence } from './evidence-pure';
import { excusedByNssOnly, sideParallax, type MeasuredSide } from './parallax-sides-pure';

/** The Galactic tidal-disruption limit for field binaries. */
export const SEPARATION_LIMIT_PC = 1.0;
/** A parallax depth gap counts toward 3D separation only past this many σ of the combined error. */
export const RADIAL_SEPARATION_SIGMA = 3.0;
/** The separation gate fires only off an own parallax at least this well measured. */
export const SEPARATION_POE_MIN = 5.0;

/** A gap this many σ of the combined error decides alone. */
export const DECISIVE_GAP_SIGMA = 10.0;

/** How many σ of their combined error two parallaxes differ by, a missing error read as none. */
export function sigmaApart(a: Parallax, b: Parallax): number {
  const gap = Math.abs(a.parallaxMas - b.parallaxMas);
  return gap === 0.0 ? 0.0 : gap / Math.hypot(a.parallaxErrorMas ?? 0.0, b.parallaxErrorMas ?? 0.0);
}

/** 3D separation in AU of two positive parallaxes ρ apart on the sky; the depth gap counts only when significant. */
export function separationAu(ref: Parallax, other: Parallax, rhoArcsec: number | null): number {
  const dRefPc = 1000.0 / ref.parallaxMas;
  const projectedAu = (rhoArcsec ?? 0.0) * dRefPc;
  let radialAu = 0.0;
  if (sigmaApart(ref, other) > RADIAL_SEPARATION_SIGMA) {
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
    const [own, otherPar] = comparedParallaxes(side.parallax, side.gaia, otherMeasured, otherSide.kind === 'measured' ? otherSide.gaia : null);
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

/** Two parallaxes on common footing, and how many σ of their combined error they differ by. */
export interface ParallaxGap {
  readonly primary: Parallax;
  readonly secondary: Parallax;
  readonly sigma: number;
}

/** Null unless both are positive and state an error. */
export function parallaxGap([primary, secondary]: readonly [Parallax, Parallax]): ParallaxGap | null {
  if (primary.parallaxErrorMas === null || secondary.parallaxErrorMas === null || primary.parallaxMas <= 0.0 || secondary.parallaxMas <= 0.0) return null;
  return { primary, secondary, sigma: sigmaApart(primary, secondary) };
}

type OwnParallax = Omit<MeasuredSide, 'kind'>;

const gapBetween = (p: OwnParallax, s: OwnParallax): ParallaxGap | null => parallaxGap(comparedParallaxes(p.parallax, p.gaia, s.parallax, s.gaia));

/** The gap between trusted parallaxes: null where a side has none, or one only an NSS solution excuses. */
export function ownParallaxGap({ pair: { primary, secondary }, indices }: PairEvidence): ParallaxGap | null {
  const p = sideParallax(primary, indices);
  const s = sideParallax(secondary, indices);
  if (p.kind !== 'measured' || s.kind !== 'measured' || excusedByNssOnly(p) || excusedByNssOnly(s)) return null;
  return gapBetween(p, s);
}

/** README.md#the-decisive-gap */
export function decisivelyApart({ primary, secondary, sigma }: ParallaxGap, rhoArcsec: number | null): boolean {
  return sigma >= DECISIVE_GAP_SIGMA && separationExceedsLimit(primary, secondary, rhoArcsec);
}

function decisive(gap: ParallaxGap | null, rhoArcsec: number | null): 'optical' | 'silent' {
  return gap !== null && decisivelyApart(gap, rhoArcsec) ? 'optical' : 'silent';
}

export function parallaxGapTestimony(e: PairEvidence): 'optical' | 'silent' {
  return decisive(ownParallaxGap(e), e.pair.pair.rhoLast);
}

export interface PlacedParallaxGap extends ParallaxGap {
  /** Neither parallax is off a disturbed fit, borrowed, or lent on such alone. */
  readonly sound: boolean;
}

/** The gap between the parallaxes the system placement reads; a side with none is at the distance lent to it, where that or the other side's is unsound. */
export function placedParallaxGap({ readings: { primary, secondary }, lent }: PairEvidence): PlacedParallaxGap | null {
  const isSound = (r: ParallaxReading): boolean => r.standing === 'sound';
  const between = (p: OwnParallax, s: OwnParallax, sound: boolean): PlacedParallaxGap | null => {
    const gap = gapBetween(p, s);
    return gap === null ? null : { ...gap, sound };
  };
  const held = (r: ParallaxReading): OwnParallax => ({ parallax: r.value, gaia: r.gaia });
  if (primary !== null && secondary !== null) return between(held(primary), held(secondary), isSound(primary) && isSound(secondary));
  const own = primary ?? secondary;
  if (own === null || lent === null || (isSound(own) && lent.basis === 'sound')) return null;
  return between(held(own), { parallax: lent.parallax, gaia: null }, false);
}

/** README.md#a-disturbed-gap */
export function disturbedGapTestimony(e: PairEvidence): 'optical' | 'silent' {
  return decisive(placedParallaxGap(e), e.pair.pair.rhoLast);
}
