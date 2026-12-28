// The WDS first and last measures against the primary's proper motion: did the companion move with it, or stay on the sky. See README.md#long-baseline-motion.

import { DEG_TO_RAD } from '../../../src/astro-core/astronomy-constants';
import { polarToTangent, type SkyPosition, type StatedProperMotion, type TangentOffset } from '../../../src/astro-core/equatorial-basis';
import { jdOfJulianYear, positionAngleToJ2000, precessionRotationFromJ2000 } from '../../../src/astro-core/precession';
import { wdsIdPosition, type WdsPair } from '../../wds/wds-pure';
import { onCommonFooting, type CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { ComponentAstrometry } from '../astrometry/routes-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import { boundSpeedLimitKmS, properMotionMasyr } from './escape-velocity-pure';
import type { Answer, PairEvidence, Testimony } from './evidence-pure';
import { distanceParallaxMas, gaiaFor, trustedGaiaFor } from './parallax-sides-pure';
import { decisivelyApart, parallaxGap } from './separation-pure';

export const MOTION_BASELINE_MIN_YR = 20.0;
export const MOTION_PM_MIN_MASYR = 20.0;
/** The assumed error of a difference of two WDS separations. */
export const RHO_DIFFERENCE_ERROR_ARCSEC = 0.3;
/** The error of a difference of two position angles printed to the whole degree: each spreads evenly over 1°, a σ of 1°/√12. */
export const THETA_DIFFERENCE_ERROR_RAD = DEG_TO_RAD / Math.sqrt(6);
export const MOTION_LIMIT_SIGMA = 3.0;
/** The side a pair falls on must fit at least this many times better than the other. */
export const MOTION_PREFERENCE = 2.0;
/** The same where an orbit could hide a fixed star's drift: the pair must all but stand still. */
export const STILLNESS_PREFERENCE = 10.0;
/** WDS's "dubious double": its companion may not be there at all. */
export const DUBIOUS_DOUBLE_CODE = 'X';
/** Two Gaia motions this fraction of the primary's apart, or more, are two stars' own. */
export const GAIA_PM_DIFFERENCE_FRACTION = 0.2;
/** Two Gaia parallaxes this fraction of the larger apart, or more, are two distances even where a hidden companion disturbs one. */
export const GAIA_PARALLAX_DIFFERENCE_FRACTION = 0.2;
/** The same where either motion is not a trusted Gaia one: WDS's print, often a Tycho-2 value of a few mas/yr's error, or the primary's from elsewhere. */
export const ROUGH_PM_DIFFERENCE_FRACTION = 0.5;
export const CPM_SLIP_MIN_ARCSEC = 10.0;
export const CPM_DRIFT_REJECT_FRACTION = 0.5;
export const CPM_DRIFT_KEEP_FLOOR_ARCSEC = 2.0;

interface PrimaryMotion {
  readonly pm: StatedProperMotion;
  /** The primary's own, or the system anchor's where it has none. */
  readonly of: 'primary' | 'system';
}

function primaryMotion({ astrometry: { primary }, systemPm }: PairEvidence): PrimaryMotion | null {
  if (primary.astrometryVia === 'unresolved' || (primary.pmraMasyr === null && primary.pmdecMasyr === null)) {
    return systemPm === null ? null : { pm: systemPm, of: 'system' };
  }
  const { pmraMasyr, pmdecMasyr } = primary;
  return pmraMasyr === null || pmdecMasyr === null ? null : { pm: { pmraMasyr, pmdecMasyr }, of: 'primary' };
}

/** A WDS measure as an offset from J2000's north. */
function offsetAt(position: SkyPosition, year: number, rhoArcsec: number, thetaDeg: number): TangentOffset {
  return polarToTangent(rhoArcsec, positionAngleToJ2000(precessionRotationFromJ2000(jdOfJulianYear(year)), position, thetaDeg));
}

export interface BaselineDrift {
  readonly baselineYr: number;
  /** How far the companion's offset moved. */
  readonly driftArcsec: number;
  /** How far a star fixed on the sky would have moved: the primary's motion over the baseline. */
  readonly slipArcsec: number;
  /** How far the companion's offset moved from where a star fixed on the sky would now be. */
  readonly residualArcsec: number;
  /** What the two measures' errors alone could make of any of these, each θ's growing with the separation. */
  readonly limitArcsec: number;
}

/** Null without two dated measures and a proper motion. */
export function baselineDrift(pair: WdsPair, pm: StatedProperMotion | null): BaselineDrift | null {
  const { dateFirst, dateLast, rhoFirst, rhoLast, thetaFirst, thetaLast } = pair;
  const position = pair.precise ?? wdsIdPosition(pair.wdsId);
  if (
    dateFirst === null || dateLast === null || rhoFirst === null || rhoLast === null
    || thetaFirst === null || thetaLast === null || pm === null || position === null
  ) return null;
  const baselineYr = dateLast - dateFirst;
  if (baselineYr <= 0) return null;
  const first = offsetAt(position, dateFirst, rhoFirst, thetaFirst);
  const last = offsetAt(position, dateLast, rhoLast, thetaLast);
  const east = last.eastArcsec - first.eastArcsec;
  const north = last.northArcsec - first.northArcsec;
  const slipEast = (pm.pmraMasyr / 1000.0) * baselineYr;
  const slipNorth = (pm.pmdecMasyr / 1000.0) * baselineYr;
  return {
    baselineYr,
    driftArcsec: Math.hypot(east, north),
    slipArcsec: Math.hypot(slipEast, slipNorth),
    residualArcsec: Math.hypot(east + slipEast, north + slipNorth),
    limitArcsec: MOTION_LIMIT_SIGMA * Math.hypot(RHO_DIFFERENCE_ERROR_ARCSEC, THETA_DIFFERENCE_ERROR_RAD * Math.max(rhoFirst, rhoLast)),
  };
}

/** How far a bound companion could have moved around its primary; `unknown` where nothing states the pair's distance or separation. */
export type OrbitalAllowance = { readonly kind: 'known'; readonly arcsec: number } | { readonly kind: 'unknown' };

export function orbitalAllowance(e: PairEvidence, baselineYr: number): OrbitalAllowance {
  const plxMas = distanceParallaxMas(e);
  const speedKmS = plxMas === null ? null : boundSpeedLimitKmS(e.totalMassMsun, e.pair.pair.rhoLast, plxMas);
  if (plxMas === null || speedKmS === null) return { kind: 'unknown' };
  return { kind: 'known', arcsec: (properMotionMasyr(speedKmS, 1000.0 / plxMas) / 1000.0) * baselineYr };
}

/** README.md#long-baseline-motion */
export function weighDrift({ driftArcsec, residualArcsec, limitArcsec }: BaselineDrift, allowance: OrbitalAllowance): Testimony {
  const reach = limitArcsec + (allowance.kind === 'known' ? allowance.arcsec : 0.0);
  const preference = residualArcsec > reach ? MOTION_PREFERENCE : STILLNESS_PREFERENCE;
  if (driftArcsec <= reach && residualArcsec > limitArcsec && driftArcsec <= residualArcsec / preference) return 'physical';
  if (allowance.kind === 'known' && residualArcsec <= limitArcsec && driftArcsec > reach && residualArcsec <= driftArcsec / MOTION_PREFERENCE) return 'optical';
  return 'silent';
}

const stated = ({ pmraMasyr, pmdecMasyr }: CalibratedGaiaRow): StatedProperMotion | null => (
  pmraMasyr === null || pmdecMasyr === null ? null : { pmraMasyr, pmdecMasyr }
);

function compareMotions(p: StatedProperMotion, s: StatedProperMotion, differenceFraction: number): Answer {
  const apart = Math.hypot(p.pmraMasyr - s.pmraMasyr, p.pmdecMasyr - s.pmdecMasyr);
  return apart < differenceFraction * Math.hypot(p.pmraMasyr, p.pmdecMasyr) ? 'physical' : 'optical';
}

function trustedGaiaMotion(c: ResolvedComponent, indices: IdentifierIndices): StatedProperMotion | null {
  const row = trustedGaiaFor(c, indices);
  return row === null ? null : stated(row);
}

/** README.md#two-gaia-fits-that-disagree-twice: flagged fits included. */
function gaiaShowsTwoStars({ pair: { pair, primary, secondary }, indices }: PairEvidence): boolean {
  const p = gaiaFor(primary, indices);
  const s = gaiaFor(secondary, indices);
  const footed = p === null || s === null ? null : onCommonFooting(p, s);
  const gap = footed === null ? null : parallaxGap(footed);
  if (p === null || s === null || gap === null || !decisivelyApart(gap, pair.rhoLast)) return false;
  const [a, b] = [gap.primary.parallaxMas, gap.secondary.parallaxMas];
  if (Math.abs(a - b) < GAIA_PARALLAX_DIFFERENCE_FRACTION * Math.max(a, b)) return false;
  const [pPm, sPm] = [stated(p), stated(s)];
  return pPm !== null && sPm !== null && compareMotions(pPm, sPm, GAIA_PM_DIFFERENCE_FRACTION) === 'optical';
}

/** What the two stars' own motions say, the secondary's read from a trusted Gaia fit, else as WDS prints it; `silent` with neither. */
function ownMotions({ pair: { pair, primary, secondary }, indices }: PairEvidence, primaryPm: StatedProperMotion): Testimony {
  const p = trustedGaiaMotion(primary, indices);
  const s = secondary.gaia?.value === primary.gaia?.value ? null : trustedGaiaMotion(secondary, indices);
  if (p !== null && s !== null) return compareMotions(p, s, GAIA_PM_DIFFERENCE_FRACTION);
  const secondaryPm = s ?? pair.secondaryPm;
  return secondaryPm === null ? 'silent' : compareMotions(primaryPm, secondaryPm, ROUGH_PM_DIFFERENCE_FRACTION);
}

/** Coded dubious, with no Gaia source of its own to show it exists. */
function companionInDoubt({ pair: { pair, primary, secondary } }: PairEvidence): boolean {
  const seen = secondary.gaia !== null && secondary.gaia.value !== primary.gaia?.value;
  return !seen && pair.notes.toUpperCase().includes(DUBIOUS_DOUBLE_CODE);
}

export function motionTestimony(e: PairEvidence): Testimony {
  const { pair } = e.pair;
  const motion = primaryMotion(e);
  if (motion === null || Math.hypot(motion.pm.pmraMasyr, motion.pm.pmdecMasyr) < MOTION_PM_MIN_MASYR) return 'silent';
  const drift = baselineDrift(pair, motion.pm);
  if (drift === null || drift.baselineYr < MOTION_BASELINE_MIN_YR) return 'silent';
  const weighed = weighDrift(drift, orbitalAllowance(e, drift.baselineYr));
  if (weighed === 'physical' && (motion.of === 'system' || companionInDoubt(e) || gaiaShowsTwoStars(e))) return 'silent';
  const own = ownMotions(e, motion.pm);
  return own === 'silent' || own === weighed ? weighed : 'silent';
}

/** A side with no independent parallax: one nothing measures, or one that binds no source or HIP and so borrows its place. */
function borrowsItsPlace(c: ResolvedComponent, a: ComponentAstrometry): boolean {
  return a.astrometryVia === 'unresolved' || a.astrometryVia === 'athyg_position' || (c.gaia === null && c.hip === null);
}

export function movedApart(drift: BaselineDrift | null): Testimony {
  if (drift === null || drift.slipArcsec < CPM_SLIP_MIN_ARCSEC) return 'silent';
  if (drift.driftArcsec >= CPM_DRIFT_REJECT_FRACTION * drift.slipArcsec) return 'optical';
  return drift.driftArcsec <= CPM_DRIFT_KEEP_FLOOR_ARCSEC ? 'physical' : 'silent';
}

export function movedApartTestimony(e: PairEvidence): Testimony {
  return borrowsItsPlace(e.pair.secondary, e.astrometry.secondary) ? movedApart(baselineDrift(e.pair.pair, primaryMotion(e)?.pm ?? null)) : 'silent';
}
