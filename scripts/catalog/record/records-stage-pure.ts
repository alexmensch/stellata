// The records stage's count block over the sorted records, and the variability fields each record writes. See README.md.

import { encodeAmpUnits, hasMeasuredVariability, isPairVariable, NO_PHASE, VAR_TYPE_NAMES, VAR_TYPES, type VarTypeName, type WireStarRecord } from '../../../src/catalog-format/record/catalog-pure';
import { emptyTallyPartition, percentOf } from '../../util/counts/tally-pure';
import { phaseAtJ2000 } from '../parse/pulsation-anchor/pulsation-anchor-pure';
import type { PhaseFields } from '../parse/stars-parse';
import type { Sorted } from './record-phase';

/** The records stage's count block. */
export type RecordsCounts = {
  /** Records written to catalog.bin after filtering and sort. */
  recordCount: number;
  /** Records the first transport chunk carries — what first paint draws
   *  (`/src/catalog-format/record/README.md#on-disk-transport-chunking`). */
  recordsInFirstChunk: number;
  /** Records carrying a source_id the committed Apsis / GSPC pull holds no row
   *  for. Pinned at the reviewed residual rather than zero: Gaia genuinely
   *  publishes no parameters for part of the catalogue, so what is gated is the
   *  shortfall MOVING (../../refresh/README.md#the-staleness-gate--pin-the-shortfall-never-the-numerator). */
  apsisSourcesUnpulled: number;
  gspcSourcesUnpulled: number;
  /** Stars written with a period and an amplitude — what the shader's
   *  "is variable" test passes. */
  variableCount: number;
  /** The variables that pulse: every one but the pair variables. */
  pulsatingCount: number;
  /** Distinct periods written, by variability class: an encoding that
   *  collapses periods onto each other moves these. */
  distinctPeriods: Record<VarTypeName, number>;
  /** Records emitted with a non-zero Gaia DR3 source_id at
   *  RECORD_LAYOUT.gaiaSourceId. The manifest carries one on all but its
   *  no-Gaia residual; a sharp drop here means the builder lost the
   *  plumbing, since nothing re-derives the binding. */
  gaiaSourceIdResolved: number;
  /** Catalog records whose `gaia_source_id` resolves to an ApsisRow —
   *  upper bound on per-record Apsis coverage. */
  apsisMatched: number;
  /** Records with a non-null Teff in either gspphot OR gspspec — the
   *  population the downstream Tier 2 colour-LUT re-routing can use as
   *  Apsis-direct Teff. */
  apsisTeffEither: number;
};

export interface RecordsStageRecord extends PhaseFields {
  readonly gaiaSourceId: string | null;
  readonly periodDays: number;
  readonly amplitudeMag: number;
  readonly varType: number;
}

interface ApsisTeff {
  readonly teffGspphot: number | null;
  readonly teffGspspec: number | null;
}

/** A record's variability as written: none unless GCVS gave it a period and an amplitude. The phase is formed from the period as stored. */
export function wireVariability(
  r: Pick<RecordsStageRecord, 'periodDays' | 'amplitudeMag' | 'maximum'>,
): Pick<WireStarRecord, 'ampUnits' | 'periodDays' | 'phaseAtJ2000'> {
  if (!hasMeasuredVariability(r)) return { ampUnits: 0, periodDays: 0, phaseAtJ2000: NO_PHASE };
  const periodDays = Math.fround(r.periodDays);
  return {
    ampUnits: encodeAmpUnits(r.amplitudeMag),
    periodDays,
    phaseAtJ2000: r.maximum === null ? NO_PHASE : phaseAtJ2000(r.maximum.jd, periodDays),
  };
}

export function recordsCounts(
  records: Sorted<RecordsStageRecord>,
  apsis: ReadonlyMap<string, ApsisTeff>,
  gspc: ReadonlyMap<string, unknown>,
  recordsInFirstChunk: number,
): RecordsCounts {
  const counts: RecordsCounts = {
    recordCount: records.length,
    recordsInFirstChunk,
    apsisSourcesUnpulled: 0,
    gspcSourcesUnpulled: 0,
    variableCount: 0,
    pulsatingCount: 0,
    distinctPeriods: emptyTallyPartition(VAR_TYPE_NAMES),
    gaiaSourceIdResolved: 0,
    apsisMatched: 0,
    apsisTeffEither: 0,
  };
  const periods = new Map<number, Set<number>>(VAR_TYPE_NAMES.map((name) => [VAR_TYPES[name], new Set()]));
  for (const r of records) {
    const { periodDays } = wireVariability(r);
    if (periodDays > 0) {
      counts.variableCount++;
      if (!isPairVariable(r.varType)) counts.pulsatingCount++;
      periods.get(r.varType)!.add(periodDays);
    }
    if (r.gaiaSourceId === null) continue;
    counts.gaiaSourceIdResolved++;
    const row = apsis.get(r.gaiaSourceId);
    if (row === undefined) counts.apsisSourcesUnpulled++;
    else {
      counts.apsisMatched++;
      if (row.teffGspphot !== null || row.teffGspspec !== null) counts.apsisTeffEither++;
    }
    if (!gspc.has(r.gaiaSourceId)) counts.gspcSourcesUnpulled++;
  }
  for (const name of VAR_TYPE_NAMES) counts.distinctPeriods[name] = periods.get(VAR_TYPES[name])!.size;
  return counts;
}

export function apsisCoverageSummary(c: RecordsCounts): string {
  return `Gaia DR3 Apsis: ${c.apsisMatched} / ${c.recordCount} records matched (${percentOf(c.apsisMatched, c.recordCount)}), `
    + `Teff (gspphot OR gspspec) on ${c.apsisTeffEither} (${percentOf(c.apsisTeffEither, c.recordCount)})`;
}
