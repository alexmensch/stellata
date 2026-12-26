// A record's own parallax as a distance with its error, whichever chain set the distance it ships. See README.md#a-records-own-parallax.

import type { CalibratedGaiaRow } from '../gaia-calibration/calibrated-row-pure';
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

function invert(plxMas: number | null, errMas: number | null): ParallaxDistance | null {
  if (plxMas === null || !(plxMas > 0)) return null;
  return { distPc: 1000 / plxMas, sigmaPc: errMas !== null ? (1000 * errMas) / (plxMas * plxMas) : 0 };
}

/** The record's own calibrated Gaia DR3 parallax (quality-flagged or not: the error
 *  carries the quality), else its HIP2 one; null when it has neither. */
export function ownParallaxDistance(
  star: { readonly gaiaSourceId: string | null; readonly hip: number | null }, sources: ParallaxSources,
): ParallaxDistance | null {
  const g = star.gaiaSourceId !== null ? sources.gaiaAstrometry.get(star.gaiaSourceId) : undefined;
  const fromGaia = g !== undefined ? invert(g.parallaxMas, g.parallaxErrorMas) : null;
  if (fromGaia !== null) return fromGaia;
  const h = star.hip !== null ? sources.hip2.get(star.hip) : undefined;
  return h !== undefined ? invert(h.plxMas, h.plxErrorMas) : null;
}

/** Each record's own distance error, in record order; null where it has no parallax. */
export function ownDistanceErrors(
  records: readonly { readonly gaiaSourceId: string | null; readonly hip: number | null }[], sources: ParallaxSources,
): (number | null)[] {
  return records.map((r) => ownParallaxDistance(r, sources)?.sigmaPc ?? null);
}
