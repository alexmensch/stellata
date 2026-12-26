// A parallax with its error, how far apart two are, and the one a routed component measured. See README.md.

import type { ComponentAstrometry } from './routes-pure';

export interface Parallax {
  readonly parallaxMas: number;
  /** Null where the catalogue states none (some HIP2 rows). */
  readonly parallaxErrorMas: number | null;
}

/** Null for an unresolved side and for a non-positive parallax, which maps to no distance. */
export function measuredParallax(a: ComponentAstrometry): Parallax | null {
  if (a.astrometryVia === 'unresolved' || a.parallaxMas === null || a.parallaxMas <= 0) return null;
  return { parallaxMas: a.parallaxMas, parallaxErrorMas: a.parallaxErrorMas };
}

/** How many σ of their combined error two parallaxes differ by; null where either states no error. */
export function parallaxGapSigma(a: Parallax, b: Parallax): number | null {
  if (a.parallaxErrorMas === null || b.parallaxErrorMas === null) return null;
  return Math.abs(a.parallaxMas - b.parallaxMas) / Math.hypot(a.parallaxErrorMas, b.parallaxErrorMas);
}
