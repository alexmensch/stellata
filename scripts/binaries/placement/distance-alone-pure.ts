// The distance one star's own parallax gives it: the one the catalogue gives a record of that star. See README.md#parallax-to-distance.

import { refineDistance, type BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import type { Parallax } from '../astrometry/parallax-pure';
import type { MeasuredAstrometry } from '../astrometry/routes-pure';

export const DISTANCE_ROUTES = ['inversion', 'bailer_jones', 'lmc_kinematic'] as const;

export interface PlacedDistance {
  readonly distPc: number;
  readonly via: (typeof DISTANCE_ROUTES)[number];
  /** The posterior it is read off; null on any other route. */
  readonly posterior: AnySourceRowRef | null;
}

export const inverted = ({ parallaxMas }: Parallax): PlacedDistance => ({ distPc: 1000.0 / parallaxMas, via: 'inversion', posterior: null });

/** The Gaia source whose parallax Stage 3 chose; null where it chose another catalogue's. */
export function chosenGaiaSource({ parallaxVia, parallaxFrom }: MeasuredAstrometry): string | null {
  return parallaxVia === 'gaia_dr3_inversion' && parallaxFrom?.kind === 'one' ? String(parallaxFrom.row) : null;
}

/** `gaiaSourceId` is the source that measured `parallax`; null for any other catalogue's. */
export function distanceAlone(star: MeasuredAstrometry, parallax: Parallax, gaiaSourceId: string | null, bailerJones: BailerJonesIndex): PlacedDistance {
  const { distPc, bailerJones: step, lmc } = refineDistance({
    gaiaSourceId, parallax: { mas: parallax.parallaxMas, errMas: parallax.parallaxErrorMas },
    raDeg: star.raDeg, decDeg: star.decDeg, pmRaMasyr: star.pmraMasyr, pmDecMasyr: star.pmdecMasyr,
  }, bailerJones);
  if (lmc === 'snap') return { distPc, via: 'lmc_kinematic', posterior: null };
  if (step.kind === 'absent') {
    throw new Error(`system placement: Gaia ${gaiaSourceId} measures a parallax and has no Bailer-Jones posterior on file. Re-run \`pnpm run refresh:bailer-jones\`.`);
  }
  return step.kind === 'override' ? { distPc, via: 'bailer_jones', posterior: step.ref } : inverted(parallax);
}
