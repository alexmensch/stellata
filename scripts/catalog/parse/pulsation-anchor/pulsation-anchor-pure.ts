// Which observed time of maximum a Cepheid or RR Lyrae star's phase is held to, and the phase that gives it at J2000. See README.md.

import { DAYS_PER_JULIAN_YEAR, J2000_JD } from '../../../../src/astro-core/astronomy-constants';
import { VAR_TYPE_CEPHEID, VAR_TYPE_RR_LYRAE } from '../../../../src/catalog-format/record/catalog-pure';
import { quantile } from '../../../util/quantile-pure';
import { attach, type Sorted } from '../../record/record-phase';
import type { GaiaPulsator } from './gaia-pulsators-source';
import type { NamedStar, PhaseFields, VariableFields } from '../stars-parse';

export type AnchorSource = 'gaia' | 'gcvs';

export interface ObservedMaximum {
  readonly jd: number;
  readonly from: AnchorSource;
}

export type PulsationAnchorCounts = {
  /** Cepheid and RR Lyrae records by where their time of maximum comes from; `none` have a period and no such time. */
  pulsationAnchors: Record<AnchorSource | 'none', number>;
  cepheidGcvsMiss: GcvsMiss;
  rrLyraeGcvsMiss: GcvsMiss;
};

/** How far GCVS's epoch, carried at the shipped period, falls from the maximum Gaia observed, in cycles (README.md#how-far-the-phase-can-be-trusted). */
type GcvsMiss = Record<'stars' | 'medianYears' | 'medianCycles'
  | 'recentStars' | 'recentMedianYears' | 'recentMedianCycles' | 'recentOverTenth' | 'recentOverQuarter', number>;

/** The gaps, in years, that stand for carrying Gaia's own maxima to the present day. */
const RECENT_GAP_YEARS = { min: 5, max: 17 };

type AnchorInputs = Pick<NamedStar, 'gaiaSourceId'> & VariableFields;

/** Whether the class repeats steadily enough to carry a phase over decades (README.md#which-stars). */
export const holdsPhase = (varType: number): boolean => varType === VAR_TYPE_CEPHEID || varType === VAR_TYPE_RR_LYRAE;

/** The cycle fraction at J2000, 0 being maximum light. */
export function phaseAtJ2000(maximumJd: number, periodDays: number): number {
  const cycles = (J2000_JD - maximumJd) / periodDays;
  return cycles - Math.floor(cycles);
}

interface Miss {
  readonly years: number;
  readonly cycles: number;
}

function missOf(gcvsJd: number, gaiaJd: number, periodDays: number): Miss {
  const cycles = (gaiaJd - gcvsJd) / periodDays;
  return { years: (gaiaJd - gcvsJd) / DAYS_PER_JULIAN_YEAR, cycles: Math.abs(cycles - Math.round(cycles)) };
}

const medianOf = (misses: readonly Miss[], of: keyof Miss): number => Number(quantile(misses.map((m) => m[of]), 0.5).toFixed(3));

function gcvsMiss(misses: readonly Miss[]): GcvsMiss {
  const recent = misses.filter(({ years }) => years >= RECENT_GAP_YEARS.min && years <= RECENT_GAP_YEARS.max);
  return {
    stars: misses.length,
    medianYears: medianOf(misses, 'years'),
    medianCycles: medianOf(misses, 'cycles'),
    recentStars: recent.length,
    recentMedianYears: medianOf(recent, 'years'),
    recentMedianCycles: medianOf(recent, 'cycles'),
    recentOverTenth: recent.filter(({ cycles }) => cycles > 0.1).length,
    recentOverQuarter: recent.filter(({ cycles }) => cycles > 0.25).length,
  };
}

export function anchorPulsations<S extends AnchorInputs>(
  records: Sorted<S>,
  gaiaPulsators: readonly ReadonlyMap<string, Pick<GaiaPulsator, 'maximumJd'>>[],
): { records: Sorted<S & PhaseFields>; counts: PulsationAnchorCounts } {
  const pulsationAnchors = { gaia: 0, gcvs: 0, none: 0 };
  const cepheids: Miss[] = [];
  const rrLyrae: Miss[] = [];
  const observed = (s: S): ObservedMaximum | null => {
    const gaia = gaiaPulsators.map((table) => (s.gaiaSourceId === null ? null : table.get(s.gaiaSourceId)?.maximumJd ?? null))
      .find((jd) => jd !== null);
    if (gaia !== undefined) return { jd: gaia, from: 'gaia' };
    return s.gcvsEpochJd === null ? null : { jd: s.gcvsEpochJd, from: 'gcvs' };
  };
  const anchored = attach(records, (s): PhaseFields => {
    if (!(s.periodDays > 0 && holdsPhase(s.varType))) return { maximum: null };
    const maximum = observed(s);
    pulsationAnchors[maximum?.from ?? 'none']++;
    if (maximum?.from === 'gaia' && s.gcvsEpochJd !== null) {
      (s.varType === VAR_TYPE_CEPHEID ? cepheids : rrLyrae).push(missOf(s.gcvsEpochJd, maximum.jd, s.periodDays));
    }
    return { maximum };
  });
  return { records: anchored, counts: { pulsationAnchors, cepheidGcvsMiss: gcvsMiss(cepheids), rrLyraeGcvsMiss: gcvsMiss(rrLyrae) } };
}
