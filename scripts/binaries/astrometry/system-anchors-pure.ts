// Each WDS system's first measured parallax and proper motion, read off Stage 3's astrometry. See README.md.

import type { StatedProperMotion } from '../../../src/astro-core/equatorial-basis';
import type { DecomposedPair, ResolvedComponent } from '../resolve/components-pure';
import type { ComponentAstrometry, MeasuredAstrometry, PairAstrometry } from './routes-pure';

/** Null for an unresolved side and for a non-positive parallax, which maps to no distance. */
export function positiveParallaxMas(a: ComponentAstrometry): number | null {
  return a.astrometryVia !== 'unresolved' && a.parallaxMas !== null && a.parallaxMas > 0 ? a.parallaxMas : null;
}

export interface Parallax {
  readonly parallaxMas: number;
  /** Null where the catalogue states none (some HIP2 rows). */
  readonly parallaxErrorMas: number | null;
}

/** README.md#system-anchors */
export function firstPerSystem<T>(
  pairs: readonly DecomposedPair[],
  astrometry: ReadonlyMap<DecomposedPair, PairAstrometry>,
  extract: (a: MeasuredAstrometry, c: ResolvedComponent) => T | null,
): ReadonlyMap<string, T> {
  const out = new Map<string, T>();
  for (const p of pairs) {
    const wdsId = p.pair.wdsId;
    if (out.has(wdsId)) continue;
    const { primary, secondary } = astrometry.get(p)!;
    for (const [a, c] of [[primary, p.primary], [secondary, p.secondary]] as const) {
      const value = a.astrometryVia === 'unresolved' ? null : extract(a, c);
      if (value !== null) {
        out.set(wdsId, value);
        break;
      }
    }
  }
  return out;
}

export function measuredParallax(a: MeasuredAstrometry): Parallax | null {
  const parallaxMas = positiveParallaxMas(a);
  return parallaxMas === null ? null : { parallaxMas, parallaxErrorMas: a.parallaxErrorMas };
}

/** `read` is each side's parallax as the caller weighs it: by default, the one Stage 3 measured. */
export function systemParallaxAnchors(
  pairs: readonly DecomposedPair[], astrometry: ReadonlyMap<DecomposedPair, PairAstrometry>,
  read: (a: MeasuredAstrometry, c: ResolvedComponent) => Parallax | null = measuredParallax,
): ReadonlyMap<string, Parallax> {
  return firstPerSystem(pairs, astrometry, read);
}

export function systemPmAnchors(
  pairs: readonly DecomposedPair[], astrometry: ReadonlyMap<DecomposedPair, PairAstrometry>,
): ReadonlyMap<string, StatedProperMotion> {
  return firstPerSystem(pairs, astrometry, (a) =>
    a.pmraMasyr === null || a.pmdecMasyr === null ? null : { pmraMasyr: a.pmraMasyr, pmdecMasyr: a.pmdecMasyr });
}
