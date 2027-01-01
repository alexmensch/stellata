// The V floor, the verdict it takes on a Gaia magnitude-pull row, and the
// union's dedupe. See README.md.

import type { ManifestRecord } from '../membership-manifest-tsv';
import type { Declared } from '../../../util/sources/source';
import { readTable, tableLineReader, type TableRow } from '../../../util/tsv/table-pure';
import { rielloVMagnitude } from '../../photometry/v-magnitude-pure';
import type { GaiaPhotometry } from '../../photometry/gaia-photometry/gaia-photometry-pure';
import type { CountBlock } from '../../../util/counts/count-stages-pure';
import { prefixed } from '../../../util/counts/tally-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import { gaiaPosition } from '../../measured-position/source-positions-pure';
import { nearAnyReading, type HipReadings, type NearSource } from '../positional-witness/positional-witness-pure';

/** Johnson V the term admits on; `null` is the primaries alone.
 *  README.md#the-floor-is-one-constant. */
export const MAGNITUDE_FLOOR_V: number | null = 11;

/** Raising MAGNITUDE_FLOOR_V past this needs a re-pull first —
 *  README.md#the-floor-is-one-constant. */
export const MAGNITUDE_PULL_G_BOUND = 11;

export const MAGNITUDE_PULL_HINT = 'run `pnpm run refresh:gaia-magnitude`.';

const MAGNITUDE_PULL_COLUMNS = [
  'source_id', 'ra', 'dec', 'pmra', 'pmra_error', 'pmdec', 'pmdec_error', 'ref_epoch', 'phot_g_mean_mag', 'phot_bp_mean_mag', 'phot_rp_mean_mag',
] as const;

type PullRow = TableRow<(typeof MAGNITUDE_PULL_COLUMNS)[number]>;

/** README.md#the-filter-is-the-shipped-cascades-own-top-tier. */
export const MAGNITUDE_VERDICTS = ['kept', 'above_floor', 'no_v'] as const;
export type MagnitudeVerdict = (typeof MAGNITUDE_VERDICTS)[number];

export function magnitudeVerdict(
  photometry: GaiaPhotometry | null,
  floorV: number,
): MagnitudeVerdict {
  if (photometry === null) return 'no_v';
  const v = rielloVMagnitude(photometry);
  if (v.kind === 'refused') return 'no_v';
  return v.value <= floorV ? 'kept' : 'above_floor';
}

export type MagnitudeTermCounts = Record<MagnitudeVerdict | 'rows', number>;

export interface MagnitudeTermSelection {
  /** Every `source_id` the floor keeps, insertion-ordered by the pull. */
  keptSourceIds: Set<string>;
  /** By HIP, the kept sources within a second of arc of its carried position:
   *  ../binding/README.md#the-position-witness. */
  keptNearHip: Map<number, NearSource[]>;
  /** Every pull row near a HIP, kept or not: what a HIP's position is weighed over
   *  (../positional-witness/README.md#the-star-a-hip-names). */
  nearHipSourceIds: Set<string>;
  counts: MagnitudeTermCounts;
}

/** The term's count block: absent while the floor is null, since no pull is read. */
type MagnitudeTermKey = `magnitudeTerm.${keyof MagnitudeTermCounts}`;

export function magnitudeTermBlock(selection: MagnitudeTermSelection | null): CountBlock<MagnitudeTermKey> {
  return selection === null ? { kind: 'absent' } : { kind: 'counted', counts: prefixed('magnitudeTerm.', selection.counts) };
}

export function magnitudeTermSummary(block: CountBlock<MagnitudeTermKey>): string {
  if (block.kind === 'absent') return 'magnitude term: off — membership is the primaries alone';
  const c = block.counts;
  return `magnitude term at V <= ${MAGNITUDE_FLOOR_V}: ${c['magnitudeTerm.rows']} pull rows — kept ${c['magnitudeTerm.kept']}, `
    + `above the floor ${c['magnitudeTerm.above_floor']}, no transformed V ${c['magnitudeTerm.no_v']}`;
}

function magnitudeTermFold(floorV: number, readings: HipReadings): {
  fold: (row: PullRow) => void;
  result: () => MagnitudeTermSelection;
} {
  if (!Number.isFinite(floorV)) {
    throw new Error(`magnitude floor must be finite, got ${floorV}`);
  }
  if (floorV > MAGNITUDE_PULL_G_BOUND) {
    throw new Error(
      `magnitude floor V <= ${floorV} exceeds the pull's G <= ${MAGNITUDE_PULL_G_BOUND} `
        + `bound, so the selection would be incomplete — re-pull deeper first: ${MAGNITUDE_PULL_HINT}`,
    );
  }
  const keptSourceIds = new Set<string>();
  const keptNearHip = new Map<number, NearSource[]>();
  const nearHipSourceIds = new Set<string>();
  const counts: MagnitudeTermCounts = { rows: 0, kept: 0, above_floor: 0, no_v: 0 };

  return {
    fold: (row) => {
      const sourceId = row.sourceId('source_id');
      if (sourceId === null) return;
      counts.rows++;
      const verdict = magnitudeVerdict(
        {
          gMag: row.float('phot_g_mean_mag'),
          bpMag: row.float('phot_bp_mean_mag'),
          rpMag: row.float('phot_rp_mean_mag'),
        },
        floorV,
      );
      counts[verdict]++;
      const source = gaiaPosition({
        raDeg: row.requiredFloat('ra'), decDeg: row.requiredFloat('dec'), refEpoch: row.requiredFloat('ref_epoch'),
        pmraMasyr: row.float('pmra'), pmdecMasyr: row.float('pmdec'),
        pmraErrorMasyr: row.float('pmra_error'), pmdecErrorMasyr: row.float('pmdec_error'),
      });
      if (nearAnyReading(readings, source)) nearHipSourceIds.add(sourceId);
      if (verdict !== 'kept') return;
      keptSourceIds.add(sourceId);
      const gMag = row.requiredFloat('phot_g_mean_mag');
      for (const { hip, separationArcsec } of readings.own(source)) {
        pushTo(keptNearHip, hip, { sourceId, gMag, separationArcsec });
      }
    },
    result: () => ({ keptSourceIds, keptNearHip, nearHipSourceIds, counts }),
  };
}

/** Line-fed, so the streaming reader over the ~200 MB pull folds rows
 *  exactly as the whole-text filter does. */
export function magnitudeTermAccumulator(floorV: number, readings: HipReadings, from: Declared): {
  line: (raw: string) => void;
  result: () => MagnitudeTermSelection;
} {
  const { fold, result } = magnitudeTermFold(floorV, readings);
  return { line: tableLineReader({ ...from, columns: MAGNITUDE_PULL_COLUMNS }, fold), result };
}

export function selectMagnitudeTerm(
  text: string,
  floorV: number,
  readings: HipReadings,
  from: Declared,
): MagnitudeTermSelection {
  const { fold, result } = magnitudeTermFold(floorV, readings);
  for (const row of readTable({ ...from, columns: MAGNITUDE_PULL_COLUMNS }, text)) fold(row);
  return result();
}

/** The source_id the record build's astrometry read keys on, for a manifest
 *  row the magnitude term contributed; null for any other row. */
export function magnitudeTermSourceId(
  row: Pick<ManifestRecord, 'term' | 'gaiaSourceId'>,
): string | null {
  return row.term === 'magnitude' ? row.gaiaSourceId : null;
}

export function magnitudeTermSourceIds(rows: Iterable<Pick<ManifestRecord, 'term' | 'gaiaSourceId'>>): Set<string> {
  const out = new Set<string>();
  for (const row of rows) {
    const sourceId = magnitudeTermSourceId(row);
    if (sourceId !== null) out.add(sourceId);
  }
  return out;
}

export function magnitudeTermNewcomers(
  keptSourceIds: ReadonlySet<string>,
  boundSourceIds: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const sourceId of keptSourceIds) {
    if (!boundSourceIds.has(sourceId)) out.push(sourceId);
  }
  return out;
}
