// One star's measured space motion: its proper motion, its radial velocity and
// the velocity they give at a distance. See README.md#space-motion-velocity.

import { lookupCns5Astrometry } from '../classic-ids/classic-ids-parse';
import { glieseProperMotion } from '../gliese-astrometry-pure';
import { lookupGlieseOwnRow, type GlieseIndex } from '../gliese-parse-pure';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import type { SimbadRecordKeys } from '../simbad/simbad-namespace-ladder-pure';
import { lookupSimbadValues, type SimbadValueIndex, type SimbadValueRow } from '../simbad/simbad-values-parse';
import { resolveDirection, type DirectionLookups, type DirectionSolution } from './direction-cascade';
import { properMotionVia, resolvePmRescue, type PmRescueResolution } from './pm-rescue/pm-rescue';
import {
  radialTermExceedsCeiling, resolveRadialVelocity, type RadialVelocityResolution,
} from './radial-velocity/radial-velocity';
import { NO_MOTION, speedBand, velocityPcPerYr, type SpeedBand, type StarMotion, type VelocityVia } from './velocity';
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

export interface SpaceMotion {
  /** Unmeasured where no proper motion was stated or the sanity ceiling refused the speed. */
  readonly motion: StarMotion;
  /** Before any clamp. */
  readonly speedPcYr: number;
  readonly band: SpeedBand;
}

export function spaceMotion(
  { srcRaDeg, srcDecDeg }: DirectionSolution, { pmRaMasyr, pmDecMasyr }: ResolvedProperMotion, rv: KeptRadialVelocity, distPc: number,
): SpaceMotion {
  const { x, y, z } = velocityPcPerYr(srcRaDeg, srcDecDeg, pmRaMasyr, pmDecMasyr, distPc, rv.kmS);
  const speedPcYr = Math.hypot(x, y, z);
  const band = speedBand(speedPcYr);
  if (band === 'clamped') return { motion: NO_MOTION, speedPcYr, band };
  return { motion: { kind: pmRaMasyr === null || pmDecMasyr === null ? 'unmeasured' : 'measured', x, y, z }, speedPcYr, band };
}

export interface OwnMotionSources extends ProperMotionSources {
  readonly simbadValues: SimbadValueIndex;
  readonly closestCompanionArcsec: ReadonlyMap<string, number>;
}

/** A motion with the catalogue and rows it was read from. */
export interface CitedMotion {
  readonly motion: StarMotion;
  readonly via: VelocityVia;
  readonly evidence: readonly AnySourceRowRef[];
}

/** The motion a star's own identifiers measure at `distPc`; null where none of them does. */
export type OwnMotion = (keys: SimbadRecordKeys, distPc: number) => CitedMotion | null;

export function ownMotionFrom({ simbadValues, closestCompanionArcsec, ...sources }: OwnMotionSources): OwnMotion {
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
    const rv = keptRadialVelocity(gaia, simbad);
    const pmEvidence = pm.rescue === null ? direction.evidence : pm.rescue.via === 'none' ? [] : pm.rescue.evidence;
    const rvEvidence = rv.kmS === null || rv.resolution.via === 'none' ? [] : rv.resolution.evidence;
    const { motion } = spaceMotion(direction.value, pm, rv, distPc);
    if (motion.kind === 'unmeasured') return null;
    return { motion, via: properMotionVia(direction.value, pm.rescue), evidence: [...pmEvidence, ...rvEvidence] };
  };
}
