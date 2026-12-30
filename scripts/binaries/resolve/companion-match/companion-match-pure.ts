// Each unbound companion's own catalogue star, by where WDS measured it, and when, and how bright. See README.md.

import {
  dot, equatorialTangentBasis, polarToTangent, raDecFromUnitVector, unitVectorFromRaDec, type TangentBasis, type UnitVector,
} from '../../../../src/astro-core/equatorial-basis';
import { ARCSEC_TO_RAD, DEG_TO_RAD } from '../../../../src/astro-core/astronomy-constants';
import { heldWhereMeasured, positionAt, type MeasuredPosition } from '../../../catalog/measured-position/measured-position-pure';
import { measuredOffset, type MeasuredOffset, type WdsPair } from '../../../wds/wds-pure';
import { isComponentToken, pairComponentTokens } from '../../component-tokens-pure';
import type { DecomposedPair } from '../components-pure';
import type { ManifestStar } from '../../load/manifest-stars-pure';
import { WDS_PRECISE_COORD_EPOCH, chordSqForTolerance, predictSecondaryPosition, unitChordSq } from '../../sky-geometry-pure';
import { POSITION_TOLERANCE_ARCSEC } from '../identifier-position-pure';
import { starsAround, type StarGrid } from '../position-match-pure';
import { companionOdds, decisiveCandidate, type Miss, type OffsetOrigin } from './companion-odds-pure';

/** Wide enough to hold a few catalogue stars almost anywhere, and any candidate's motion since J2000. */
export const DENSITY_RADIUS_ARCSEC = 600;

const DENSITY_AREA_SQ_ARCSEC = Math.PI * DENSITY_RADIUS_ARCSEC ** 2;

const MAGNITUDE_BIN = 0.5;

const magnitudeBin = (gMag: number): number => Math.floor(gMag / MAGNITUDE_BIN);

/** The catalogue's stars per magnitude at a G, as a share of those with one. */
export function catalogueMagnitudes(stars: readonly Pick<ManifestStar, 'gMag'>[]): (gMag: number) => number {
  const bins = new Map<number, number>();
  let measured = 0;
  for (const { gMag } of stars) {
    if (gMag === null) continue;
    bins.set(magnitudeBin(gMag), (bins.get(magnitudeBin(gMag)) ?? 0) + 1);
    measured++;
  }
  return (gMag) => (bins.get(magnitudeBin(gMag)) ?? 0) / measured / MAGNITUDE_BIN;
}

/** The star the pair's primary is, by whichever identifier it holds, and its position. */
export interface PrimaryStar {
  readonly gaia: string | null;
  readonly hip: number | null;
  readonly position: MeasuredPosition;
  /** Whether the position match found it on this row: README.md#a-pair-on-one-star. */
  readonly matchedHere: boolean;
}

/** Where a pair's offset is laid off from, and the epoch the stars are compared at. */
export interface OffsetFrame {
  readonly from: OffsetOrigin;
  readonly epoch: number;
  readonly basis: TangentBasis;
}

const directionAt = (position: MeasuredPosition, epoch: number): UnitVector => heldWhereMeasured(positionAt(position, epoch)).direction;

/** Null where neither the primary's star nor a WDS coordinate places the pair. */
export function offsetFrame(pair: WdsPair, primary: Pick<PrimaryStar, 'position'> | null): OffsetFrame | null {
  if (primary !== null && pair.dateLast !== null) {
    const { raDeg, decDeg } = raDecFromUnitVector(directionAt(primary.position, pair.dateLast));
    return { from: 'primary_star', epoch: pair.dateLast, basis: equatorialTangentBasis(raDeg, decDeg) };
  }
  if (pair.precise === null) return null;
  return { from: 'wds_coordinate', epoch: WDS_PRECISE_COORD_EPOCH, basis: equatorialTangentBasis(pair.precise.raDeg, pair.precise.decDeg) };
}

/** How far a star lies from the place the offset names, along the separation and across it. */
export function missOf(star: MeasuredPosition, { rhoArcsec, thetaDeg }: MeasuredOffset, { basis, epoch }: OffsetFrame): Miss {
  const v = directionAt(star, epoch);
  const depth = dot(v, basis.u) * ARCSEC_TO_RAD;
  const place = polarToTangent(rhoArcsec, thetaDeg);
  const east = dot(v, basis.east) / depth - place.eastArcsec;
  const north = dot(v, basis.north) / depth - place.northArcsec;
  const [sin, cos] = [Math.sin(thetaDeg * DEG_TO_RAD), Math.cos(thetaDeg * DEG_TO_RAD)];
  return { alongArcsec: east * sin + north * cos, acrossArcsec: east * cos - north * sin };
}

/** README.md#a-pair-on-one-star */
function nearestWithin(candidates: readonly number[], directionOf: (i: number) => UnitVector, place: UnitVector): number | null {
  const near = candidates.map((i) => ({ i, d: unitChordSq(directionOf(i), place) })).filter(({ d }) => d <= chordSqForTolerance(POSITION_TOLERANCE_ARCSEC));
  return near.length === 0 ? null : near.reduce((a, b) => (b.d < a.d ? b : a)).i;
}

/** A companion whose star SIMBAD's WDS cross-IDs name, apart from its primary's: known without any position match. */
export function simbadIdentified({ primary, secondary: { gaia } }: DecomposedPair): boolean {
  return gaia !== null && gaia.via === 'simbad_xid' && gaia.origin.kind === 'own' && gaia.value !== primary.gaia?.value;
}

/** How often a companion of WDS's magnitude is a catalogue star: over those SIMBAD identifies, per whole magnitude. README.md#the-share-in-the-catalogue */
export function cataloguedShares(pairs: readonly DecomposedPair[], stars: readonly Pick<ManifestStar, 'gaia'>[]): (magSec: number | null) => number {
  const catalogued = new Set(stars.map((s) => s.gaia));
  const bins = new Map<number | null, { held: number; all: number }>();
  const binOf = (magSec: number | null): number | null => (magSec === null ? null : Math.floor(magSec));
  for (const p of pairs) {
    if (!simbadIdentified(p)) continue;
    const bin = bins.get(binOf(p.pair.magSec)) ?? { held: 0, all: 0 };
    bins.set(binOf(p.pair.magSec), { held: bin.held + (catalogued.has(p.secondary.gaia!.value) ? 1 : 0), all: bin.all + 1 });
  }
  return (magSec) => {
    const { held, all } = bins.get(binOf(magSec)) ?? { held: 0, all: 0 };
    return (held + 1) / (all + 2);
  };
}

export interface CompanionCatalogue {
  readonly stars: readonly ManifestStar[];
  readonly grid: StarGrid;
  readonly magnitudeShare: (gMag: number) => number;
  readonly cataloguedShare: (magSec: number | null) => number;
}

/** The catalogue star the pair's companion is, else the one star an unsplit close pair sits on; null for neither. */
export function matchCompanion(pair: WdsPair, primary: PrimaryStar | null, { stars, grid, magnitudeShare, cataloguedShare }: CompanionCatalogue): number | null {
  const offset = measuredOffset(pair);
  const frame = offsetFrame(pair, primary);
  if (offset === null || frame === null) return null;
  const at = predictSecondaryPosition(raDecFromUnitVector(frame.basis.u), offset);
  const place = unitVectorFromRaDec(at.raDeg, at.decDeg);
  const within = chordSqForTolerance(DENSITY_RADIUS_ARCSEC);
  const bindable = (s: ManifestStar): boolean => s.gaia !== null || s.hip !== null;
  const around = starsAround(at, grid).filter((i) => bindable(stars[i]) && unitChordSq(stars[i].direction, place) <= within);
  const isPrimary = (s: ManifestStar): boolean =>
    primary !== null && ((s.gaia !== null && s.gaia === primary.gaia) || (s.hip !== null && s.hip === primary.hip));

  const others = around.filter((i) => !isPrimary(stars[i]));
  const odds = others.map((i) => {
    const { position, gMag } = stars[i];
    return companionOdds({
      rhoArcsec: offset.rhoArcsec, miss: missOf(position, offset, frame), from: frame.from,
      cataloguedShare: cataloguedShare(pair.magSec), starDensity: others.length / DENSITY_AREA_SQ_ARCSEC,
      brightness: gMag === null || pair.magSec === null ? null : { difference: gMag - pair.magSec, catalogueShare: magnitudeShare(gMag) },
    });
  });
  const decisive = decisiveCandidate(odds, isComponentToken(pairComponentTokens(pair.components)![1]) ? 'single' : 'compound');
  if (decisive !== null) return others[decisive];
  if (offset.rhoArcsec > POSITION_TOLERANCE_ARCSEC || primary?.matchedHere) return null;
  return nearestWithin(primary === null ? around : around.filter((i) => isPrimary(stars[i])), (i) => directionAt(stars[i].position, frame.epoch), place);
}
