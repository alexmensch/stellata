// A WDS pair's published visual orbit as an offset at a Julian year, and whether it reproduces the pair's last measure. See README.md#where-gaia-splits-a-pair.

import { jdOfJulianYear } from '../../../../src/astro-core/precession';
import { ORB6_VISUAL_GRADES, orb6OffsetAt, pickBestOrb6 } from '../../orbits/catalog-elements-pure';
import { measuredOffset, type MeasuredOffset, type Orb6Entry, type WdsPair } from '../../../wds/wds-pure';
import { offsetSense } from './system-geometry-pure';

export type OrbitOffset = (jyear: number) => MeasuredOffset | null;

/** The pair's best visual ORB6 orbit, null where it has none. */
export function visualOrbit(orb6: readonly Orb6Entry[]): OrbitOffset | null {
  const visual = orb6.filter((e) => ORB6_VISUAL_GRADES.has(e.grade));
  if (visual.length === 0) return null;
  const best = pickBestOrb6(visual);
  return (jyear) => orb6OffsetAt(best, jdOfJulianYear(jyear));
}

/** WDS prints a measure's year alone, and Gl 65 turns a quarter circle within one. */
const STEPS_PER_YEAR = 50;

/** The orbit's offset at `jyear`, null unless it runs along the row's last measure at some time in that measure's year: an orbit drawn from the other star (its node 180° out) does not. */
export function confirmedOrbitOffset(row: WdsPair, orb6: readonly Orb6Entry[], jyear: number): MeasuredOffset | null {
  const orbit = visualOrbit(orb6);
  const last = measuredOffset(row);
  if (orbit === null || last === null || row.dateLast === null) return null;
  const year = Math.trunc(row.dateLast);
  const agrees = Array.from({ length: STEPS_PER_YEAR }, (_, i) => orbit(year + i / STEPS_PER_YEAR))
    .some((o) => o !== null && offsetSense(last, o) === 'straight');
  return agrees ? orbit(jyear) : null;
}
