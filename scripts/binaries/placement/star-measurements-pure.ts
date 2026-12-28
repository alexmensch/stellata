// Every parallax and proper motion the catalogues state for one component's star. See README.md#what-counts-as-a-measurement.

import { gaia5pUnreliable } from '../../catalog/distance/gaia-distrust';
import { belowParallaxSnFloor } from '../../catalog/distance/parallax/parallax-cascade';
import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import type { CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { lookupGlieseOwnRow } from '../../catalog/gliese-parse-pure';
import { sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';
import type { StatedProperMotion, UnitVector } from '../../../src/astro-core/equatorial-basis';
import { measuredParallax, type Parallax } from '../astrometry/parallax-pure';
import { componentHip, designationsOf, sceneDirection, type MeasuredAstrometry } from '../astrometry/routes-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { valueOf, type ResolvedComponent } from '../resolve/components-pure';
import { gaiaFor } from '../optical/parallax-sides-pure';
import type { Reading, Standing } from './agreement-pure';
import { chosenGaiaSource, distanceAlone, type PlacedDistance } from './distance-alone-pure';

export interface ParallaxReading extends Reading<Parallax> {
  /** The Gaia row it is read off, for `comparedParallaxes`' common footing. */
  readonly gaia: CalibratedGaiaRow | null;
  /** One measurement read off two rows has one key. */
  readonly key: string;
  /** The distance its star gets on this parallax alone. */
  readonly alone: () => PlacedDistance;
}

export interface MotionReading extends Reading<StatedProperMotion> {
  readonly direction: UnitVector;
}

export interface StarMeasurements {
  /** The parallax Stage 3 chose for the star; null where it has none. */
  readonly best: ParallaxReading | null;
  /** `best` and the star's other direct ones. */
  readonly parallaxes: readonly ParallaxReading[];
  readonly motions: readonly MotionReading[];
  /** The motion Stage 3 chose, its error unstated. */
  readonly statedPm: StatedProperMotion | null;
  /** At the scene epoch. */
  readonly direction: UnitVector;
}

function statedMotion({ pmraMasyr, pmdecMasyr }: MeasuredAstrometry): StatedProperMotion | null {
  return pmraMasyr === null || pmdecMasyr === null ? null : { pmraMasyr, pmdecMasyr };
}

const fitStanding = (row: CalibratedGaiaRow): Standing => (gaia5pUnreliable(row) ? 'disturbed' : 'sound');

const motionError = (ra: number | null, dec: number | null): number | null => (ra === null || dec === null ? null : Math.hypot(ra, dec));

export function starMeasurements(c: ResolvedComponent, a: MeasuredAstrometry, indices: IdentifierIndices, bailerJones: BailerJonesIndex): StarMeasurements {
  const gaia = gaiaFor(c, indices);
  const hip = componentHip(c, indices);
  const hip2 = hip === null ? null : indices.hipToHip2.get(hip) ?? null;
  const v70a = lookupGlieseOwnRow(indices.values.gliese, designationsOf(valueOf(c.gaia), hip, indices.manifestDesignations).gl);
  const direction = sceneDirection(a);

  const parallaxes = new Map<string, ParallaxReading>();
  const add = (value: Parallax, ref: AnySourceRowRef, source: string | null, row: CalibratedGaiaRow | null, standing: Standing, printedInV70a = false): ParallaxReading => {
    const key = printedInV70a ? `v70a ${value.parallaxMas} ${value.parallaxErrorMas}` : sourceRowRefText(ref);
    const known = parallaxes.get(key);
    if (known !== undefined) return known;
    const reading = { value, error: value.parallaxErrorMas, standing, ref, gaia: row, key, alone: () => distanceAlone(a, value, source, bailerJones) };
    parallaxes.set(key, reading);
    return reading;
  };
  const chosen = measuredParallax(a);
  /** A place borrowed from another star's Gaia fit carries that star's source, not one the component binds. */
  const chosenSource = chosenGaiaSource(a);
  const chosenRow = chosenSource === null ? null : indices.srcToAstrometry.get(chosenSource) ?? null;
  const chosenStanding = a.identifiedBy === 'position_match' ? 'borrowed' : chosenRow === null ? 'sound' : fitStanding(chosenRow);
  const best = chosen === null ? null : add(chosen, a.parallaxFrom!, chosenSource, chosenRow, chosenStanding, a.parallaxVia === 'gliese_plx');
  const alsoMeasured = (mas: number | null, error: number | null, ref: AnySourceRowRef, row: CalibratedGaiaRow | null, printedInV70a = false): void => {
    if (best !== null && mas !== null && mas > 0 && !belowParallaxSnFloor(mas, error)) add({ parallaxMas: mas, parallaxErrorMas: error }, ref, row === null ? null : String(row.ref.row), row, row === null ? 'sound' : fitStanding(row), printedInV70a);
  };
  if (gaia !== null) alsoMeasured(gaia.parallaxMas, gaia.parallaxErrorMas, gaia.ref, gaia);
  if (hip2 !== null) alsoMeasured(hip2.plxMas, hip2.plxErrorMas, hip2.ref, null);
  if (v70a?.parallax?.trigonometric) alsoMeasured(v70a.parallax.mas, v70a.parallax.errMas, v70a.ref, null, true);

  const motions: MotionReading[] = [];
  if (gaia !== null && gaia.pmraMasyr !== null && gaia.pmdecMasyr !== null) {
    motions.push({
      value: { pmraMasyr: gaia.pmraMasyr, pmdecMasyr: gaia.pmdecMasyr }, error: motionError(gaia.pmraErrorMasyr, gaia.pmdecErrorMasyr),
      standing: fitStanding(gaia), ref: gaia.ref, direction,
    });
  }
  if (hip2 !== null && hip2.pmRaMasyr !== null && hip2.pmDeMasyr !== null) {
    motions.push({
      value: { pmraMasyr: hip2.pmRaMasyr, pmdecMasyr: hip2.pmDeMasyr }, error: motionError(hip2.pmRaErrorMasyr, hip2.pmDeErrorMasyr),
      standing: 'sound', ref: hip2.ref, direction,
    });
  }
  return { best, parallaxes: [...parallaxes.values()], motions, statedPm: statedMotion(a), direction };
}
