// Which observed time of maximum a Cepheid or RR Lyrae star's phase is held to, and the phase that gives it at J2000. See README.md.

import { J2000_JD } from '../../../../src/astro-core/astronomy-constants';
import { VAR_TYPE_CEPHEID, VAR_TYPE_RR_LYRAE } from '../../../../src/catalog-format/record/catalog-pure';
import { attach, type Sorted } from '../../record/record-phase';
import type { NamedStar, PhaseFields, VariableFields } from '../stars-parse';

export type AnchorSource = 'gaia' | 'gcvs';

export interface ObservedMaximum {
  readonly jd: number;
  readonly from: AnchorSource;
}

export type PulsationAnchorCounts = {
  /** Cepheid and RR Lyrae records by where their time of maximum comes from; `none` have a period and no such time. */
  pulsationAnchors: Record<AnchorSource | 'none', number>;
};

type AnchorInputs = Pick<NamedStar, 'gaiaSourceId'> & VariableFields;

/** Whether the class repeats steadily enough to carry a phase over decades (README.md#which-stars). */
export const holdsPhase = (varType: number): boolean => varType === VAR_TYPE_CEPHEID || varType === VAR_TYPE_RR_LYRAE;

/** The cycle fraction at J2000, 0 being maximum light. */
export function phaseAtJ2000(maximumJd: number, periodDays: number): number {
  const cycles = (J2000_JD - maximumJd) / periodDays;
  return cycles - Math.floor(cycles);
}

export function anchorPulsations<S extends AnchorInputs>(
  records: Sorted<S>,
  gaiaMaxima: readonly ReadonlyMap<string, number>[],
): { records: Sorted<S & PhaseFields>; counts: PulsationAnchorCounts } {
  const pulsationAnchors = { gaia: 0, gcvs: 0, none: 0 };
  const observed = (s: S): ObservedMaximum | null => {
    const gaia = gaiaMaxima.map((maxima) => (s.gaiaSourceId === null ? undefined : maxima.get(s.gaiaSourceId)))
      .find((jd) => jd !== undefined);
    if (gaia !== undefined) return { jd: gaia, from: 'gaia' };
    return s.gcvsEpochJd === null ? null : { jd: s.gcvsEpochJd, from: 'gcvs' };
  };
  const anchored = attach(records, (s): PhaseFields => {
    if (!(s.periodDays > 0 && holdsPhase(s.varType))) return { maximum: null };
    const maximum = observed(s);
    pulsationAnchors[maximum?.from ?? 'none']++;
    return { maximum };
  });
  return { records: anchored, counts: { pulsationAnchors } };
}
