// A record's own parallax as a distance with its error, whichever chain set the distance it ships. See README.md#a-records-own-parallax.

import type { CalibratedGaiaRow } from '../gaia-calibration/calibrated-row-pure';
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

/** See README.md#a-records-own-parallax. */
export function ownParallaxDistance(star: ParallaxOwner, sources: ParallaxSources): ParallaxDistance | null {
  const own = resolveOwnParallax({
    gaia: star.gaiaSourceId !== null ? sources.gaiaAstrometry.get(star.gaiaSourceId) ?? null : null,
    hip2: star.hip !== null ? sources.hip2.get(star.hip) ?? null : null,
    gliese: lookupGlieseOwnRow(sources.gliese, star.gl),
  });
  if (own === null) return null;
  const { mas, errMas } = own.value;
  return { distPc: 1000 / mas, sigmaPc: errMas !== null ? (1000 * errMas) / (mas * mas) : 0 };
}

/** Each record's own distance error, in record order; null where it has no parallax. */
export function ownDistanceErrors(
  records: readonly ParallaxOwner[], sources: ParallaxSources,
): (number | null)[] {
  return records.map((r) => ownParallaxDistance(r, sources)?.sigmaPc ?? null);
}
