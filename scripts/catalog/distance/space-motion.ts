// One star's measured space motion: its proper motion, its radial velocity and
// the velocity they give at a distance. See README.md#space-motion-velocity.

import type { UnitVector } from '../../../src/astro-core/equatorial-basis';
import { lookupCns5Astrometry } from '../classic-ids/classic-ids-parse';
import { glieseProperMotion } from '../gliese-astrometry-pure';
import { lookupGlieseOwnRow, type GlieseIndex } from '../gliese-parse-pure';
import type { SimbadRecordKeys } from '../simbad/simbad-namespace-ladder-pure';
import { lookupSimbadValues, type SimbadValueIndex, type SimbadValueRow } from '../simbad/simbad-values-parse';
import { resolveDirection, type DirectionLookups, type DirectionSolution } from './direction-cascade';
import { resolvePmRescue, type PmRescueResolution } from './pm-rescue/pm-rescue';
import {
  radialTermExceedsCeiling, resolveRadialVelocity, type RadialVelocityResolution,
} from './radial-velocity/radial-velocity';
import { speedBand, velocityPcPerYr, type SpeedBand } from './velocity';
import type { GaiaAstrometryRow } from '../sources/gaia-astrometry-source';

export interface ProperMotionSources {
  readonly directions: DirectionLookups;
  readonly gliese: GlieseIndex;
}

/** `rescue` is null where the direction tier states a motion of its own. */
export interface ResolvedProperMotion {
  readonly rescue: PmRescueResolution | null;
  readonly pmRaMasyr: number | null;
  readonly pmDecMasyr: number | null;
}

export function resolveProperMotion(
  direction: DirectionSolution, { tyc, gl }: Pick<SimbadRecordKeys, 'tyc' | 'gl'>, gaia: GaiaAstrometryRow | null,
  simbad: SimbadValueRow | null, { directions, gliese }: ProperMotionSources,
): ResolvedProperMotion {
  if (direction.velVia !== 'zero') {
    return { rescue: null, pmRaMasyr: direction.srcPmraMasyr, pmDecMasyr: direction.srcPmdecMasyr };
  }
  const rescue = resolvePmRescue({
    tycho2: tyc === null ? null : directions.tycho2.get(tyc) ?? null,
    cns5: lookupCns5Astrometry(directions.cns5, gl)?.pm ?? null,
    gliese: glieseProperMotion(lookupGlieseOwnRow(gliese, gl)),
    simbad: simbad?.astrometry?.pm ?? null,
    gaia,
  });
  return { rescue, ...(rescue.via === 'none' ? { pmRaMasyr: null, pmDecMasyr: null } : rescue.value) };
}

/** `rejected`: a radial term past the sanity ceiling alone, dropped so the
 *  whole-vector clamp does not take the measured proper motion with it. */
export interface KeptRadialVelocity {
  readonly resolution: RadialVelocityResolution;
  readonly rejected: boolean;
  readonly kmS: number | null;
}

export function keptRadialVelocity(gaia: GaiaAstrometryRow | null, simbad: SimbadValueRow | null): KeptRadialVelocity {
  const resolution = resolveRadialVelocity({ gaia, simbad: simbad?.rv ?? null });
  const kmS = resolution.via === 'none' ? null : resolution.value.kmS;
  const rejected = radialTermExceedsCeiling(kmS);
  return { resolution, rejected, kmS: rejected ? null : kmS };
}

export interface SpaceVelocity {
  /** pc/yr; zero where the sanity ceiling clamped it. */
  readonly velocity: UnitVector;
  readonly speedPcYr: number;
  readonly band: SpeedBand;
}

export function spaceVelocity(
  { srcRaDeg, srcDecDeg }: DirectionSolution, { pmRaMasyr, pmDecMasyr }: ResolvedProperMotion, rv: KeptRadialVelocity, distPc: number,
): SpaceVelocity {
  const velocity = velocityPcPerYr(srcRaDeg, srcDecDeg, pmRaMasyr, pmDecMasyr, distPc, rv.kmS);
  const speedPcYr = Math.hypot(velocity.x, velocity.y, velocity.z);
  const band = speedBand(speedPcYr);
  return { velocity: band === 'clamped' ? { x: 0, y: 0, z: 0 } : velocity, speedPcYr, band };
}

export interface OwnVelocitySources extends ProperMotionSources {
  readonly simbadValues: SimbadValueIndex;
  readonly closestCompanionArcsec: ReadonlyMap<string, number>;
}

/** The velocity a star's own identifiers measure at `distPc`; null where no catalogue states a proper motion or the ceiling clamps it. */
export type OwnVelocity = (keys: SimbadRecordKeys, distPc: number) => UnitVector | null;

export function ownVelocityFrom({ simbadValues, closestCompanionArcsec, ...sources }: OwnVelocitySources): OwnVelocity {
  return (keys, distPc) => {
    const { sourceId } = keys;
    const simbad = lookupSimbadValues(simbadValues, keys);
    const direction = resolveDirection({
      ...keys, simbad: simbad?.astrometry ?? null, curated: null,
      closestCompanionArcsec: sourceId === null ? null : closestCompanionArcsec.get(sourceId) ?? null,
    }, sources.directions);
    if (direction.via === 'none') return null;
    const gaia = sourceId === null ? null : sources.directions.gaiaAstrometry.get(sourceId) ?? null;
    const pm = resolveProperMotion(direction.value, keys, gaia, simbad, sources);
    if (pm.pmRaMasyr === null || pm.pmDecMasyr === null) return null;
    const { velocity, band } = spaceVelocity(direction.value, pm, keptRadialVelocity(gaia, simbad), distPc);
    return band === 'clamped' ? null : velocity;
  };
}
