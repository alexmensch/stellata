// A record's own parallax as a distance with its error, whichever chain set the distance it ships. See README.md#a-records-own-parallax.

import { comparedParallaxes, type CalibratedGaiaRow, type FootedParallax } from '../gaia-calibration/calibrated-row-pure';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';

export interface ParallaxSources {
  readonly gaiaAstrometry: ReadonlyMap<string, CalibratedGaiaRow>;
  readonly hip2: ReadonlyMap<number, Hip2AstrometryRow>;
}

/** `sigmaPc` is 0 for a parallax published with no error. */
export interface ParallaxDistance {
  readonly distPc: number;
  readonly sigmaPc: number;
}

type ParallaxOwner = { readonly gaiaSourceId: string | null; readonly hip: number | null };

/** A positive parallax beside its Gaia row, null when HIP2 measured it. */
interface OwnParallax {
  readonly parallax: FootedParallax;
  readonly gaia: CalibratedGaiaRow | null;
}

function positive(parallaxMas: number | null, parallaxErrorMas: number | null): FootedParallax | null {
  return parallaxMas !== null && parallaxMas > 0 ? { parallaxMas, parallaxErrorMas } : null;
}

function ownParallax(star: ParallaxOwner, sources: ParallaxSources): OwnParallax | null {
  const g = star.gaiaSourceId !== null ? sources.gaiaAstrometry.get(star.gaiaSourceId) : undefined;
  const fromGaia = g !== undefined ? positive(g.parallaxMas, g.parallaxErrorMas) : null;
  if (g !== undefined && fromGaia !== null) return { parallax: fromGaia, gaia: g };
  const h = star.hip !== null ? sources.hip2.get(star.hip) : undefined;
  const fromHip2 = h !== undefined ? positive(h.plxMas, h.plxErrorMas) : null;
  return fromHip2 !== null ? { parallax: fromHip2, gaia: null } : null;
}

function distanceOf({ parallaxMas, parallaxErrorMas }: FootedParallax): ParallaxDistance {
  return {
    distPc: 1000 / parallaxMas,
    sigmaPc: parallaxErrorMas !== null ? (1000 * parallaxErrorMas) / (parallaxMas * parallaxMas) : 0,
  };
}

/** See README.md#a-records-own-parallax. */
export function ownParallaxDistance(star: ParallaxOwner, sources: ParallaxSources): ParallaxDistance | null {
  const own = ownParallax(star, sources);
  return own !== null ? distanceOf(own.parallax) : null;
}

/** Null for a side with no parallax, or one the common footing leaves at or below zero. See README.md#a-records-own-parallax. */
export function comparedParallaxDistances(
  a: ParallaxOwner, b: ParallaxOwner, sources: ParallaxSources,
): readonly [ParallaxDistance | null, ParallaxDistance | null] {
  const ownA = ownParallax(a, sources);
  const ownB = ownParallax(b, sources);
  if (ownA === null || ownB === null) {
    return [ownA && distanceOf(ownA.parallax), ownB && distanceOf(ownB.parallax)];
  }
  const [footedA, footedB] = comparedParallaxes(ownA.parallax, ownA.gaia, ownB.parallax, ownB.gaia);
  return [
    footedA.parallaxMas > 0 ? distanceOf(footedA) : null,
    footedB.parallaxMas > 0 ? distanceOf(footedB) : null,
  ];
}

/** Each record's own distance error, in record order; null where it has no parallax. */
export function ownDistanceErrors(
  records: readonly ParallaxOwner[], sources: ParallaxSources,
): (number | null)[] {
  return records.map((r) => ownParallaxDistance(r, sources)?.sigmaPc ?? null);
}
