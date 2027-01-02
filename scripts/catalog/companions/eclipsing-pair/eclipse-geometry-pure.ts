// Whether an orbit of known tilt brings its two stars in line as seen from Sol. See README.md#the-geometry-check.

import { AU_PC, R_SUN_PC } from '../../../../src/astro-core/astronomy-constants';
import type { OrbitalElements } from '../../../../src/astro-core/binary-orbit-pure';

const SAMPLES = 8192;
const AU_PER_R_SUN = R_SUN_PC / AU_PC;

/** The closest the two stars come on the sky, over one orbit, in solar radii. */
export function closestOnSkyRSun({ a, e, i, omega }: Pick<OrbitalElements, 'a' | 'e' | 'i' | 'omega'>): number {
  let closest = Infinity;
  for (let k = 0; k < SAMPLES; k++) {
    const nu = (k / SAMPLES) * 2 * Math.PI;
    const r = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
    closest = Math.min(closest, r * Math.sqrt(1 - (Math.sin(nu + omega) * Math.sin(i)) ** 2));
  }
  return closest / AU_PER_R_SUN;
}

export type EclipseGeometry = 'eclipses' | 'misses' | 'misses unless the companion is large';

/** `companionRSun` null where its size is not measured. */
export function eclipseGeometry(
  elements: Parameters<typeof closestOnSkyRSun>[0], starRSun: number, companionRSun: number | null,
): EclipseGeometry {
  if (closestOnSkyRSun(elements) < starRSun + (companionRSun ?? 0)) return 'eclipses';
  return companionRSun === null ? 'misses unless the companion is large' : 'misses';
}
