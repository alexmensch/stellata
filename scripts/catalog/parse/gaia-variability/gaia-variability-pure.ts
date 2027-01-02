// Gives a star Gaia DR3's period, swing and class where GCVS states none. See README.md.

import {
  VAR_TYPE_CEPHEID, VAR_TYPE_DSCT, VAR_TYPE_ECLIPSING, VAR_TYPE_OTHER, VAR_TYPE_RR_LYRAE, VAR_TYPE_SEMIREGULAR, hasMeasuredVariability,
} from '../../../../src/catalog-format/record/catalog-pure';
import { emptyTallyPartition } from '../../../util/counts/tally-pure';
import { rielloVMagnitude } from '../../photometry/v-magnitude-pure';
import { attach, type Sorted } from '../../record/record-phase';
import type { GcvsIndex, GcvsKeys } from '../gcvs/gcvs-index';
import type { VariableFields } from '../stars-parse';
import type { LightRange } from './gaia-variability-source';

/** The period tables, the first one holding a source deciding its period and class. */
export const GAIA_VARI_TABLES = ['cepheid', 'rrlyrae', 'eclipsing_binary', 'long_period_variable', 'ms_oscillator', 'rotation_modulation'] as const;
export type GaiaVariTable = (typeof GAIA_VARI_TABLES)[number];

const VAR_TYPE_OF: Readonly<Record<GaiaVariTable, number>> = {
  cepheid: VAR_TYPE_CEPHEID,
  rrlyrae: VAR_TYPE_RR_LYRAE,
  eclipsing_binary: VAR_TYPE_ECLIPSING,
  long_period_variable: VAR_TYPE_SEMIREGULAR,
  ms_oscillator: VAR_TYPE_DSCT,
  rotation_modulation: VAR_TYPE_OTHER,
};

export interface GaiaVariability {
  /** Each table's periods in days, by source. */
  readonly periods: Readonly<Record<GaiaVariTable, ReadonlyMap<string, number>>>;
  readonly ranges: ReadonlyMap<string, LightRange>;
}

/** Where a record's period, swing and class come from. */
export type VariabilityCatalogue = 'gcvs' | 'gaia';

export interface VariabilityOrigin {
  /** Null on a star that ships no variability. */
  variabilityFrom: VariabilityCatalogue | null;
}

export type GaiaVariabilityCounts = {
  /** Records given Gaia's period, by the table it comes from. */
  gaiaVariable: Record<GaiaVariTable, number>;
  /** Records whose swing Gaia's magnitudes do not give, so they ship none (README.md#the-swing). */
  gaiaVariableNoSwing: Record<GaiaVariTable, number>;
  /** Records Gaia gives a period that GCVS gives one too. */
  gaiaVariableGcvsKept: number;
  /** Dust-dimmed records Gaia gives a period: they ship steady. */
  gaiaVariableDustDimmed: number;
};

/** V at the star's faintest less V at its brightest, null where the relation refuses either end or they do not fade. */
export function vSwing({ brightest, faintest }: LightRange): number | null {
  const bright = rielloVMagnitude(brightest);
  const faint = rielloVMagnitude(faintest);
  if (bright.kind === 'refused' || faint.kind === 'refused') return null;
  const swing = faint.value - bright.value;
  return swing > 0 ? swing : null;
}

function periodOf({ periods }: GaiaVariability, sourceId: string): { table: GaiaVariTable; periodDays: number } | null {
  for (const table of GAIA_VARI_TABLES) {
    const periodDays = periods[table].get(sourceId);
    if (periodDays !== undefined) return { table, periodDays };
  }
  return null;
}

/** `pulled` holds every source the variability pull asked for that a record may bind. */
export function fillGaiaVariability<S extends GcvsKeys & VariableFields>(
  records: Sorted<S>, gaia: GaiaVariability, gcvs: Pick<GcvsIndex, 'dustDimmed'>, pulled: { has(sourceId: string): boolean },
): { records: Sorted<S & VariabilityOrigin>; counts: GaiaVariabilityCounts } {
  const counts: GaiaVariabilityCounts = {
    gaiaVariable: emptyTallyPartition(GAIA_VARI_TABLES),
    gaiaVariableNoSwing: emptyTallyPartition(GAIA_VARI_TABLES),
    gaiaVariableGcvsKept: 0,
    gaiaVariableDustDimmed: 0,
  };
  const unpulled: string[] = [];
  const filled = attach(records, (star): VariabilityOrigin & Partial<VariableFields> => {
    const byGcvs = hasMeasuredVariability(star);
    const own: VariabilityOrigin = { variabilityFrom: byGcvs ? 'gcvs' : null };
    if (star.gaiaSourceId === null) return own;
    if (!pulled.has(star.gaiaSourceId)) unpulled.push(star.gaiaSourceId);
    const found = periodOf(gaia, star.gaiaSourceId);
    if (found === null) return own;
    if (byGcvs) {
      counts.gaiaVariableGcvsKept++;
      return own;
    }
    if (gcvs.dustDimmed(star) !== null) {
      counts.gaiaVariableDustDimmed++;
      return own;
    }
    const { table, periodDays } = found;
    const range = gaia.ranges.get(star.gaiaSourceId);
    if (range === undefined) throw new Error(`Gaia source ${star.gaiaSourceId} has a ${table} period and no vari_summary row. Re-run \`pnpm run refresh:gaia-variability\`.`);
    const amplitudeMag = vSwing(range);
    if (amplitudeMag === null) {
      counts.gaiaVariableNoSwing[table]++;
      return own;
    }
    counts.gaiaVariable[table]++;
    return {
      variabilityFrom: 'gaia', periodDays, amplitudeMag, varType: VAR_TYPE_OF[table],
      pairComponent: star.pairComponent || table === 'eclipsing_binary',
    };
  });
  if (unpulled.length > 0) {
    throw new Error(`${unpulled.length} records bind a Gaia source the variability pull never asked for, first ${unpulled[0]}. Re-run \`pnpm run refresh:gaia-variability\`.`);
  }
  return { records: filled, counts };
}

const total = (tally: Readonly<Record<GaiaVariTable, number>>): number => Object.values(tally).reduce((a, b) => a + b, 0);

export function gaiaVariabilitySummary(c: GaiaVariabilityCounts): string {
  return `${total(c.gaiaVariable)} variables from Gaia DR3 (${GAIA_VARI_TABLES.map((t) => `${t}=${c.gaiaVariable[t]}`).join(', ')}); `
    + `${c.gaiaVariableGcvsKept} keep GCVS's period, ${total(c.gaiaVariableNoSwing)} have no swing, ${c.gaiaVariableDustDimmed} are dust-dimmed`;
}
