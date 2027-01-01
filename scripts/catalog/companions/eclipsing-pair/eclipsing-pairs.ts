// The sorted records' eclipse verdicts, off the resolved pairs, the MSC and Gaia's orbits. See README.md.

import { hasRenderableOrbit, type PairEnd } from '../../../../src/catalog-format/binaries/binaries-format';
import { VAR_TYPE_ECLIPSING, hasMeasuredVariability } from '../../../../src/catalog-format/record/catalog-pure';
import { NSS_SOLUTION_TYPES, parseNssOrbits } from '../../../binaries/load/gaia-pure';
import type { MscSystemRow } from '../../../binaries/load/msc-pure';
import type { MultiplesRecordFields } from '../../../binaries/multiples-record-pure';
import { addTo, pushTo } from '../../../util/map-buckets-pure';
import type { RowKeyed } from '../../../util/sources/row-ref-pure';
import type { ColumnTable } from '../../../util/tsv/table-pure';
import type { EclipsingPairs } from '../record-index/pair-ends-pure';
import { distinctEnds, type ResolvedPair } from '../record-index/pair-resolution-pure';
import {
  eclipseVerdicts, type DrawnOrbit, type EclipseVerdict, type EclipsingStar, type ListedPair,
} from './eclipsing-pair-pure';

/** /data/msc/README.md#observing-codes */
const MSC_ECLIPSING: ReadonlySet<string> = new Set(['e', 'E']);

/** Each WDS system's MSC pairs that state a period. */
export function listedPairs(systems: readonly MscSystemRow[]): ReadonlyMap<string, readonly ListedPair[]> {
  const out = new Map<string, ListedPair[]>();
  for (const { wdsId, periodDays, obsType } of systems) {
    if (periodDays === null) continue;
    const pair = { periodDays, eclipsing: obsType.split(',').some((code) => MSC_ECLIPSING.has(code.trim())) };
    pushTo(out, wdsId, pair);
  }
  return out;
}

export interface NssTable {
  readonly table: ColumnTable;
  readonly from: RowKeyed<string, 'group'>;
}

/** Every pair drawn on an orbit, in input order. */
export function drawnOrbits(
  pairs: readonly ResolvedPair[],
  rows: readonly Pick<MultiplesRecordFields, 'systemId' | 'orbitRole' | 'orbitVia'>[],
  nss: NssTable,
): DrawnOrbit[] {
  const onGaiaOrbit = new Set(rows.flatMap((r) => (r.orbitRole === 'primary' && r.orbitVia === 'gaia_nss' ? [r.systemId] : [])));
  const gaiaSourceOf = (pair: ResolvedPair['pair']) => (onGaiaOrbit.has(pair.systemId) ? pair.primaryGaia : null);
  const sources = new Set(pairs.flatMap(({ pair }) => gaiaSourceOf(pair) ?? []));
  const orbits = parseNssOrbits(nss.table, nss.from, sources);
  const gaiaEclipsing = (pair: ResolvedPair['pair']): boolean => {
    const source = gaiaSourceOf(pair);
    const type = source === null ? undefined : orbits.get(source)?.solutionType;
    return type !== undefined && NSS_SOLUTION_TYPES.get(type)?.kind === 'eclipsing';
  };
  return pairs.flatMap(({ pair, rendered }): DrawnOrbit[] => {
    if (!distinctEnds(rendered) || !hasRenderableOrbit(pair.elements)) return [];
    return [{
      systemId: pair.systemId, wdsId: pair.wdsId, ends: [rendered.primary, rendered.secondary],
      periodDays: pair.elements.pDays, gaiaEclipsing: gaiaEclipsing(pair),
    }];
  });
}

/** The records whose card shows an eclipse period. */
export function eclipsingStars(
  records: readonly { readonly varType: number; readonly periodDays: number; readonly amplitudeMag: number }[],
): EclipsingStar[] {
  return records.flatMap((r, record) =>
    (r.varType === VAR_TYPE_ECLIPSING && hasMeasuredVariability(r) ? [{ record, periodDays: r.periodDays }] : []));
}

export type EclipsingCounts = {
  /** Eclipsing stars on a drawn orbit whose eclipsing companion an MSC flag, a Gaia orbit or the period names. */
  eclipsingNamedByMsc: number;
  eclipsingNamedByGaia: number;
  eclipsingNamedByPeriod: number;
  /** Those left unnamed because the MSC flags a pair of the system that is no drawn orbit of the star. */
  eclipsingFlaggedElsewhere: number;
  /** Those with no flag and no companion near the eclipse period. */
  eclipsingUnknown: number;
  /** Flagged stars the period alone answers otherwise (README.md#the-double-check). */
  eclipsingPeriodDisagrees: number;
};

/** README.md#the-double-check */
export function periodDisagreements(verdicts: readonly EclipseVerdict[]): EclipseVerdict[] {
  return verdicts.filter((v) => v.orbit !== v.byPeriod);
}

export function eclipsingCounts(verdicts: readonly EclipseVerdict[]): EclipsingCounts {
  const count = (test: (v: EclipseVerdict) => boolean): number => verdicts.filter(test).length;
  return {
    eclipsingNamedByMsc: count((v) => v.orbit !== null && v.settledBy === 'msc'),
    eclipsingNamedByGaia: count((v) => v.orbit !== null && v.settledBy === 'gaia'),
    eclipsingNamedByPeriod: count((v) => v.orbit !== null && v.settledBy === 'period'),
    eclipsingFlaggedElsewhere: count((v) => v.orbit === null && v.settledBy === 'msc'),
    eclipsingUnknown: count((v) => v.orbit === null && v.settledBy === 'period'),
    eclipsingPeriodDisagrees: periodDisagreements(verdicts).length,
  };
}

/** Each named orbit's pair, and which of its ends the verdict was for. */
export function eclipsingPairs(verdicts: readonly EclipseVerdict[]): EclipsingPairs {
  const out = new Map<string, Set<PairEnd>>();
  for (const { record, orbit } of verdicts) {
    if (orbit !== null) addTo(out, orbit.systemId, record === orbit.ends[0] ? 'primary' : 'secondary');
  }
  return out;
}

export function decideEclipsingPairs(
  stars: readonly EclipsingStar[], orbits: readonly DrawnOrbit[], listed: ReadonlyMap<string, readonly ListedPair[]>,
): { pairs: EclipsingPairs; verdicts: readonly EclipseVerdict[]; counts: EclipsingCounts } {
  const verdicts = eclipseVerdicts(stars, orbits, (wdsId) => listed.get(wdsId) ?? []);
  return {
    pairs: eclipsingPairs(verdicts),
    verdicts,
    counts: eclipsingCounts(verdicts),
  };
}
