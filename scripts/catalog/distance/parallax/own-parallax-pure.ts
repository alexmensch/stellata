// A record's own parallax as a distance with its error, whichever chain set the distance it ships. See README.md#a-records-own-parallax.

import { comparedParallaxes, type CalibratedGaiaRow, type FootedParallax } from '../gaia-calibration/calibrated-row-pure';
import { resolveOwnParallax } from './parallax-cascade';
import { lookupGlieseOwnRow, type GlieseIndex } from '../../gliese-parse-pure';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';

export interface ParallaxSources {
  readonly gaiaAstrometry: ReadonlyMap<string, CalibratedGaiaRow>;
  readonly hip2: ReadonlyMap<number, Hip2AstrometryRow>;
  readonly gliese: GlieseIndex;
}

/** `sigmaPc` is 0 for a parallax published with no error. */
export interface ParallaxDistance {
  readonly distPc: number;
  readonly sigmaPc: number;
}

type ParallaxOwner = { readonly gaiaSourceId: string | null; readonly hip: number | null; readonly gl: string | null };

/** A positive parallax beside its Gaia row, null when another catalogue measured it. */
interface OwnParallax {
  readonly parallax: FootedParallax;
  readonly gaia: CalibratedGaiaRow | null;
}

function ownParallax(star: ParallaxOwner, sources: ParallaxSources): OwnParallax | null {
  const gaia = star.gaiaSourceId !== null ? sources.gaiaAstrometry.get(star.gaiaSourceId) ?? null : null;
  const own = resolveOwnParallax({
    gaia,
    hip2: star.hip !== null ? sources.hip2.get(star.hip) ?? null : null,
    gliese: lookupGlieseOwnRow(sources.gliese, star.gl),
  });
  if (own === null) return null;
  const { mas: parallaxMas, errMas: parallaxErrorMas } = own.value;
  return { parallax: { parallaxMas, parallaxErrorMas }, gaia: own.via === 'gaia_dr3_inversion' ? gaia : null };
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
