// One star's measured space motion: its proper motion, its radial velocity and
// the velocity they give at a distance. See README.md#space-motion-velocity.

import { lookupCns5Astrometry } from '../classic-ids/classic-ids-parse';
import { glieseProperMotion } from '../gliese-astrometry-pure';
import { lookupGlieseOwnRow, type GlieseIndex } from '../gliese-parse-pure';
import type { CitedProperMotion } from '../cited-proper-motion';
import { isGaiaCatalogueBibcode } from './gaia-distrust';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import type { SimbadRecordKeys } from '../simbad/simbad-namespace-ladder-pure';
import { lookupSimbadValues, type SimbadValueIndex, type SimbadValueRow } from '../simbad/simbad-values-parse';
import { resolveDirection, type DirectionLookups, type DirectionSolution } from './direction-cascade';
import { properMotionVia, resolvePmRescue, type PmRescueResolution } from './pm-rescue/pm-rescue';
import {
  radialTermExceedsCeiling, resolveRadialVelocity, type RadialVelocityResolution,
} from './radial-velocity/radial-velocity';
import type { CarryingMotion, MeasuredPosition } from '../measured-position/measured-position-pure';
import { NO_MOTION, speedBand, velocityPcPerYr, type SpeedBand, type StarMotion, type VelocityVia } from './velocity';
import type { GaiaAstrometryRow } from '../sources/gaia-astrometry-source';

export interface ProperMotionSources {
  readonly directions: DirectionLookups;
  readonly gliese: GlieseIndex;
  /** Sources whose Gaia fit is curated out: a motion citing any Gaia release is refused for them too. */
  readonly excludedGaiaFits: ReadonlySet<string>;
}

declare const settledHere: unique symbol;

/** The one motion a star is matched, placed and shipped on. Only
 *  `resolveProperMotion` makes one: README.md#one-motion-per-star. */
export interface ResolvedProperMotion {
  readonly [settledHere]: true;
  /** Null where the direction tier states a motion of its own. */
  readonly rescue: PmRescueResolution | null;
  /** Null where no catalogue states one. */
  readonly motion: CarryingMotion | null;
}

const settled = (rescue: PmRescueResolution | null, motion: CarryingMotion | null) => ({ rescue, motion }) as ResolvedProperMotion;

/** A curated record's solution, taken whole: no catalogue is asked for another motion. */
export const motionAsCurated = ({ position }: DirectionSolution): ResolvedProperMotion => settled(null, position.motion);

/** A star's position, wherever measured, on the motion it ships with. */
export function positionOnMotion(position: MeasuredPosition, { motion }: ResolvedProperMotion): MeasuredPosition {
  return { ...position, motion };
}

export function resolveProperMotion(
  direction: DirectionSolution, { sourceId, tyc, gl }: Pick<SimbadRecordKeys, 'sourceId' | 'tyc' | 'gl'>, gaia: GaiaAstrometryRow | null,
  simbad: SimbadValueRow | null, { directions, gliese, excludedGaiaFits }: ProperMotionSources,
): ResolvedProperMotion {
  if (direction.position.motion !== null) return settled(null, direction.position.motion);
  const gaiaFitExcluded = sourceId !== null && excludedGaiaFits.has(sourceId);
  const cited = (pm: CitedProperMotion | null | undefined): CitedProperMotion | null =>
    (pm === null || pm === undefined || (gaiaFitExcluded && isGaiaCatalogueBibcode(pm.bibcode)) ? null : pm);
  const rescue = resolvePmRescue({
    tycho2: tyc === null ? null : directions.tycho2.get(tyc) ?? null,
    cns5: cited(lookupCns5Astrometry(directions.cns5, gl)?.pm),
    gliese: glieseProperMotion(lookupGlieseOwnRow(gliese, gl)),
    simbad: cited(simbad?.astrometry?.pm),
    gaia,
  });
  return settled(rescue, rescue.via === 'none' ? null : rescue.value);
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
  { position }: DirectionSolution, { motion: pm }: ResolvedProperMotion, rv: KeptRadialVelocity, distPc: number,
): SpaceMotion {
  const { x, y, z } = velocityPcPerYr(position.raDeg, position.decDeg, pm?.pmRaMasyr ?? null, pm?.pmDecMasyr ?? null, distPc, rv.kmS);
  const speedPcYr = Math.hypot(x, y, z);
  const band = speedBand(speedPcYr);
  if (band === 'clamped') return { motion: NO_MOTION, speedPcYr, band };
  return { motion: { kind: pm === null ? 'unmeasured' : 'measured', x, y, z }, speedPcYr, band };
}

export interface StarSources extends ProperMotionSources {
  readonly simbadValues: SimbadValueIndex;
}

/** A star's direction and the motion it ships on, off its own identifiers; null where no tier places it. */
export function resolveStar(keys: SimbadRecordKeys, closestCompanionArcsec: number | null, { simbadValues, ...sources }: StarSources) {
  const simbad = lookupSimbadValues(simbadValues, keys);
  const direction = resolveDirection({ ...keys, simbad: simbad?.astrometry ?? null, curated: null, closestCompanionArcsec }, sources.directions);
  if (direction.via === 'none') return null;
  const gaia = keys.sourceId === null ? null : sources.directions.gaiaAstrometry.get(keys.sourceId) ?? null;
  return { direction, gaia, simbad, pm: resolveProperMotion(direction.value, keys, gaia, simbad, sources) };
}

export interface OwnMotionSources extends StarSources {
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

export function ownMotionFrom({ closestCompanionArcsec, ...sources }: OwnMotionSources): OwnMotion {
  return (keys, distPc) => {
    const star = resolveStar(keys, keys.sourceId === null ? null : closestCompanionArcsec.get(keys.sourceId) ?? null, sources);
    if (star === null) return null;
    const { direction, gaia, simbad, pm } = star;
    const rv = keptRadialVelocity(gaia, simbad);
    const pmEvidence = pm.rescue === null ? direction.evidence : pm.rescue.via === 'none' ? [] : pm.rescue.evidence;
    const rvEvidence = rv.kmS === null || rv.resolution.via === 'none' ? [] : rv.resolution.evidence;
    const { motion } = spaceMotion(direction.value, pm, rv, distPc);
    if (motion.kind === 'unmeasured') return null;
    return { motion, via: properMotionVia(direction.value, pm.rescue), evidence: [...pmEvidence, ...rvEvidence] };
  };
}
