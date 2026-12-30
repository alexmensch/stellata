// The odds that a catalogue star near a WDS companion's place is that companion, against an unrelated star. See README.md#the-odds.

import { DEG_TO_RAD } from '../../../../src/astro-core/astronomy-constants';
import { WDS_SUMM_RHO_STEP_ARCSEC, WDS_SUMM_THETA_STEP_DEG } from '../../../wds/wds-pure';

/** Which of the two places a pair's offset is laid off from: the primary's own star at the date of the measure, or WDS's J2000 coordinate. */
export type OffsetOrigin = 'primary_star' | 'wds_coordinate';

/** A companion's scatter about its WDS place past the printed steps: a Cauchy half-width of `baseArcsec + perArcsec × ρ`. */
export interface MissScatter {
  readonly baseArcsec: number;
  readonly perArcsec: number;
}

/** Fitted over the companions SIMBAD identifies: README.md#the-fits. */
export const MISS_SCATTER: Readonly<Record<OffsetOrigin, MissScatter>> = {
  primary_star: { baseArcsec: 0.0097, perArcsec: 0.00049 },
  wds_coordinate: { baseArcsec: 0.1, perArcsec: 0.0025 },
};

export interface MagnitudeFit {
  readonly centre: number;
  readonly width: number;
}

/** Gaia G less WDS's companion magnitude, fitted over the same companions. */
export const MAGNITUDE_DIFFERENCE: MagnitudeFit = { centre: -0.17, width: 0.3 };

/** A star is the companion where everything else that could stand there is under this share as likely. */
export const CHANCE_MAX = 0.01;

/** Along the pair's separation and across it. */
export interface Miss {
  readonly alongArcsec: number;
  readonly acrossArcsec: number;
}

const cauchy = (x: number, halfWidth: number): number => 1 / (Math.PI * halfWidth * (1 + (x / halfWidth) ** 2));

/** The standard deviation of a value printed to a step. */
const printedDeviation = (step: number): number => step / Math.sqrt(12);

/** Per square arcsecond: how often a companion measured at ρ lies this far from its WDS place. */
export function missDensity(rhoArcsec: number, { alongArcsec, acrossArcsec }: Miss, { baseArcsec, perArcsec }: MissScatter): number {
  const scatter = baseArcsec + perArcsec * rhoArcsec;
  return cauchy(alongArcsec, Math.hypot(printedDeviation(WDS_SUMM_RHO_STEP_ARCSEC), scatter))
    * cauchy(acrossArcsec, Math.hypot(printedDeviation(WDS_SUMM_THETA_STEP_DEG) * DEG_TO_RAD * rhoArcsec, scatter));
}

/** Per magnitude, on Student's t with two degrees of freedom: the tail the differences have, lighter than the misses'. */
export function magnitudeDensity(difference: number, { centre, width }: MagnitudeFit): number {
  return 1 / (2 * Math.SQRT2 * width * (1 + ((difference - centre) / width) ** 2 / 2) ** 1.5);
}

export interface CandidateEvidence {
  readonly rhoArcsec: number;
  readonly miss: Miss;
  readonly from: OffsetOrigin;
  /** How often a companion of this magnitude is a catalogue star at all. */
  readonly cataloguedShare: number;
  /** Catalogue stars per square arcsecond around the place. */
  readonly starDensity: number;
  /** Null where the star has no G or WDS prints no companion magnitude: brightness then says nothing. */
  readonly brightness: {
    readonly difference: number;
    /** The share of catalogue stars per magnitude at this star's G. */
    readonly catalogueShare: number;
  } | null;
}

/** How many times likelier the star is to be the companion than an unrelated one. */
export function companionOdds({ rhoArcsec, miss, from, cataloguedShare, starDensity, brightness }: CandidateEvidence): number {
  const byPlace = cataloguedShare * missDensity(rhoArcsec, miss, MISS_SCATTER[from]) / starDensity;
  return brightness === null ? byPlace : byPlace * magnitudeDensity(brightness.difference, MAGNITUDE_DIFFERENCE) / brightness.catalogueShare;
}

/** An index into `odds`: README.md#the-odds */
export function decisiveCandidate(odds: readonly number[], companion: 'single' | 'compound'): number | null {
  if (odds.length === 0) return null;
  const best = odds.reduce((b, o, i) => (o > odds[b] ? i : b), 0);
  const rivals = companion === 'compound' ? 0 : odds.reduce((sum, o, i) => (i === best ? sum : sum + o), 0);
  return (1 + rivals) / odds[best] < CHANCE_MAX ? best : null;
}
