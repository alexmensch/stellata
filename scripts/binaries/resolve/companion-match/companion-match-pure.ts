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
import { groupBy } from '../../../util/map-buckets-pure';
import { WDS_PRECISE_COORD_EPOCH, chordSqForTolerance, predictSecondaryPosition, unitChordSq } from '../../sky-geometry-pure';
import { POSITION_TOLERANCE_ARCSEC } from '../identifier-position-pure';
import { starsAround, type StarGrid } from '../position-match-pure';
import { CHANCE_MAX, cataloguedShare, likeliestCandidate, likelihoodRatio, type Miss, type OffsetOrigin } from './companion-odds-pure';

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
  /** The star the position match found for the primary on this row, which need not be the one it holds: README.md#a-pair-on-one-star. */
  readonly matched: ManifestStar | null;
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

/** A companion whose star SIMBAD's WDS cross-IDs name, apart from its primary's: known without any position match. */
export function simbadIdentified({ primary, secondary: { gaia } }: DecomposedPair): boolean {
  return gaia !== null && gaia.via === 'simbad_xid' && gaia.origin.kind === 'own' && gaia.value !== primary.gaia?.value;
}

export interface CompanionCatalogue {
  readonly stars: readonly ManifestStar[];
  readonly grid: StarGrid;
  readonly magnitudeShare: (gMag: number) => number;
}

/** A pair whose companion has a place to look at, and what the catalogue holds around it. */
export interface CompanionEvidence {
  readonly pair: WdsPair;
  readonly primary: PrimaryStar | null;
  readonly place: UnitVector;
  readonly epoch: number;
  /** Every catalogue star around the place, the primary's among them. */
  readonly around: readonly number[];
  /** Every star around but the primary's, and each one's likelihood ratio. */
  readonly candidates: readonly number[];
  readonly ratios: readonly number[];
}

function isStarOf(primary: Pick<PrimaryStar, 'gaia' | 'hip'> | null, s: ManifestStar): boolean {
  return primary !== null && ((s.gaia !== null && s.gaia === primary.gaia) || (s.hip !== null && s.hip === primary.hip));
}

/** Null for a pair with no measured offset, or nothing to lay it off from. */
export function companionEvidence(pair: WdsPair, primary: PrimaryStar | null, { stars, grid, magnitudeShare }: CompanionCatalogue): CompanionEvidence | null {
  const offset = measuredOffset(pair);
  const frame = offsetFrame(pair, primary);
  if (offset === null || frame === null) return null;
  const at = predictSecondaryPosition(raDecFromUnitVector(frame.basis.u), offset);
  const place = unitVectorFromRaDec(at.raDeg, at.decDeg);
  const within = chordSqForTolerance(DENSITY_RADIUS_ARCSEC);
  const around = starsAround(at, grid).filter((i) => unitChordSq(stars[i].direction, place) <= within);
  const candidates = around.filter((i) => !isStarOf(primary, stars[i]));
  const ratios = candidates.map((i) => {
    const { position, gMag } = stars[i];
    return likelihoodRatio({
      rhoArcsec: offset.rhoArcsec, miss: missOf(position, offset, frame), from: frame.from, starDensity: candidates.length / DENSITY_AREA_SQ_ARCSEC,
      brightness: gMag === null || pair.magSec === null ? null : { difference: gMag - pair.magSec, catalogueShare: magnitudeShare(gMag) },
    });
  });
  return { pair, primary, place, epoch: frame.epoch, around, candidates, ratios };
}

const isClose = ({ rhoLast }: WdsPair): boolean => rhoLast! <= POSITION_TOLERANCE_ARCSEC;

/** The share in the catalogue per WDS magnitude, close pairs apart, over the companions it is asked for: README.md#the-share-in-the-catalogue */
export function cataloguedShares(evidence: readonly CompanionEvidence[]): (pair: WdsPair) => number {
  const binOf = (pair: WdsPair): string => `${isClose(pair) ? 'close' : 'wide'} ${pair.magSec === null ? '' : Math.floor(pair.magSec)}`;
  const shares = new Map([...groupBy(evidence, (e) => binOf(e.pair))].map(([bin, of]) => [bin, cataloguedShare(of.map((e) => e.ratios))]));
  return (pair) => {
    const share = shares.get(binOf(pair));
    if (share === undefined) throw new Error(`no catalogued share for ${pair.wdsId} ${pair.components}: it was not among the companions fitted`);
    return share;
  };
}

/** The companion's likeliest star and its chance: README.md#the-odds */
export function likeliestStar({ pair, candidates, ratios }: CompanionEvidence, share: number): { readonly star: number; readonly chance: number } | null {
  const best = likeliestCandidate(ratios, share, isComponentToken(pairComponentTokens(pair.components)![1]) ? 'single' : 'compound');
  return best === null ? null : { star: candidates[best.index], chance: best.chance };
}

const isBindable = (s: ManifestStar): boolean => s.gaia !== null || s.hip !== null;

/** README.md#a-pair-on-one-star */
function unsplitStar({ pair, primary, place, epoch, around }: CompanionEvidence, stars: readonly ManifestStar[]): number | null {
  if (!isClose(pair) || (primary !== null && primary.matched !== null && isStarOf(primary, primary.matched))) return null;
  const near = around.filter((i) => isBindable(stars[i]) && (primary === null || isStarOf(primary, stars[i])))
    .map((i) => ({ i, d: unitChordSq(directionAt(stars[i].position, epoch), place) }))
    .filter(({ d }) => d <= chordSqForTolerance(POSITION_TOLERANCE_ARCSEC));
  return near.length === 0 ? null : near.reduce((a, b) => (b.d < a.d ? b : a)).i;
}

/** The catalogue star the pair's companion is, else the one star an unsplit close pair sits on; null for neither, or for a star with nothing to bind. */
export function companionStar(evidence: CompanionEvidence, share: number, stars: readonly ManifestStar[]): number | null {
  const best = likeliestStar(evidence, share);
  return best !== null && best.chance < CHANCE_MAX && isBindable(stars[best.star]) ? best.star : unsplitStar(evidence, stars);
}
