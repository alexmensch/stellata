// The distance one star's own parallax gives it: the one the catalogue gives a record of that star. See README.md#parallax-to-distance.

import { refineDistance, winningLayer, type BailerJonesIndex, type DistanceLayer } from '../../catalog/distance/refinement/distance-overrides-pure';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import type { Parallax } from '../astrometry/parallax-pure';
import type { MeasuredAstrometry } from '../astrometry/routes-pure';

export interface PlacedDistance {
  readonly distPc: number;
  readonly via: DistanceLayer;
  /** The posterior or published distance it is read off; null on any other route. */
  readonly posterior: AnySourceRowRef | null;
}

export const inverted = ({ parallaxMas }: Parallax): PlacedDistance => ({ distPc: 1000.0 / parallaxMas, via: 'inversion', posterior: null });

/** The Gaia source whose parallax Stage 3 chose; null where it chose another catalogue's. */
export function chosenGaiaSource({ parallaxVia, parallaxFrom }: MeasuredAstrometry): string | null {
  return parallaxVia === 'gaia_dr3_inversion' && parallaxFrom?.kind === 'one' ? String(parallaxFrom.row) : null;
}

/** `gaiaSourceId` is the source that measured `parallax`; null for any other catalogue's. */
export function distanceAlone(star: MeasuredAstrometry, parallax: Parallax, gaiaSourceId: string | null, bailerJones: BailerJonesIndex): PlacedDistance {
  const refined = refineDistance({
    gaiaSourceId, parallax: { mas: parallax.parallaxMas, errMas: parallax.parallaxErrorMas },
    raDeg: star.position.raDeg, decDeg: star.position.decDeg,
    pmRaMasyr: star.position.motion?.pmRaMasyr ?? null, pmDecMasyr: star.position.motion?.pmDecMasyr ?? null,
  }, bailerJones);
  const { distPc, bailerJones: step } = refined;
  const via = winningLayer(refined);
  if (via === 'inversion' && step.kind === 'absent') {
    throw new Error(`system placement: Gaia ${gaiaSourceId} measures a parallax and has no Bailer-Jones posterior on file. Re-run \`pnpm run refresh:bailer-jones\`.`);
  }
  return { distPc, via, posterior: step.kind === 'override' && (via === 'bailer_jones' || via === 'published') ? step.ref : null };
}
