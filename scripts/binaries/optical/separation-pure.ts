// Two parallaxes and a ρ as a 3D separation, held to the widest a bound pair can be. See README.md#what-each-witness-decides.

import { AU_PER_PC } from '../../../src/astro-core/astronomy-constants';
import { comparedParallaxes } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { Parallax } from '../astrometry/system-anchors-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import type { PairEvidence } from './evidence-pure';
import { excusedByNssOnly, sideParallax } from './parallax-sides-pure';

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
  primary: ResolvedComponent, secondary: ResolvedComponent, systemParallax: Parallax | null,
  rhoArcsec: number | null, indices: IdentifierIndices,
): boolean {
  for (const [c, other] of [[primary, secondary], [secondary, primary]] as const) {
    const side = sideParallax(c, indices);
    if (side.kind !== 'measured') continue;
    const otherSide = sideParallax(other, indices);
    if (otherSide.kind === 'distrusted') continue;
    const otherMeasured = otherSide.kind === 'measured' ? otherSide.parallax : systemParallax;
    if (otherMeasured === null) continue;
    const [own, otherPar] = comparedParallaxes(side.parallax, side.gaia, otherMeasured, otherSide.kind === 'measured' ? otherSide.gaia : null);
    if (own.parallaxErrorMas === null || own.parallaxErrorMas <= 0.0) continue;
    if (own.parallaxMas / own.parallaxErrorMas < SEPARATION_POE_MIN) continue;
    if (otherPar.parallaxMas <= 0.0) continue;
    if (separationExceedsLimit(own, otherPar, rhoArcsec)) return true;
  }
  return false;
}

export function separationTestimony({ pair, systemParallax, indices }: PairEvidence): 'optical' | 'silent' {
  return pairBeyondSeparationLimit(pair.primary, pair.secondary, systemParallax, pair.pair.rhoLast, indices) ? 'optical' : 'silent';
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

/** The two sides' own trusted parallaxes. Null unless both sides measure a positive parallax with an error, off fits no NSS solution excuses. */
export function ownParallaxGap({ pair: { primary, secondary }, indices }: PairEvidence): ParallaxGap | null {
  const p = sideParallax(primary, indices);
  const s = sideParallax(secondary, indices);
  if (p.kind !== 'measured' || s.kind !== 'measured' || excusedByNssOnly(p) || excusedByNssOnly(s)) return null;
  return parallaxGap(comparedParallaxes(p.parallax, p.gaia, s.parallax, s.gaia));
}

/** README.md#the-decisive-gap */
export function decisivelyApart({ primary, secondary, sigma }: ParallaxGap, rhoArcsec: number | null): boolean {
  return sigma >= DECISIVE_GAP_SIGMA && separationExceedsLimit(primary, secondary, rhoArcsec);
}

export function parallaxGapTestimony(e: PairEvidence): 'optical' | 'silent' {
  const gap = ownParallaxGap(e);
  return gap !== null && decisivelyApart(gap, e.pair.pair.rhoLast) ? 'optical' : 'silent';
}
