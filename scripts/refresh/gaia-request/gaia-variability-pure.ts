// The Gaia DR3 variability pull: which sources vary over the deep population, then each period table for the sources it holds. See README.md#variability.

import type { Check } from '../../util/emit-artifacts';
import { G_MAG_FLOOR } from '../magnitude/magnitude-pure';
import { cellReader, type Cell, type Column, type Format } from '../pull/columns-pure';
import { bandCheck, near, type RowBand, type SpotRow } from '../pull/gates-pure';
import type { PhasedPull, RequestPhase, WrittenTable } from '../pull/pull';
import { GAIA, GAIA_DR3_RELEASE } from '../pull/tap/tap-pure';
import { GAIA_VARIABILITY_OUTPUTS } from './gaia-request-outputs';
import { GAIA_REQUEST_BATCH } from './gaia-request-pure';

const SOURCE_ID = 'source_id';
const MAG: Format = { fixed: 6, float32: true };
/** The slowest frequencies are about 0.001 per day, so twelve decimals keep nine digits. */
const FREQUENCY: Format = { fixed: 12 };
const PERIOD: Format = { fixed: 8 };

const PERIOD_TABLES = ['eclipsing_binary', 'long_period_variable', 'ms_oscillator', 'rotation_modulation'] as const;
export type PeriodTable = (typeof PERIOD_TABLES)[number];
/** Pulled whole by refresh:gaia-pulsators; their sources still need the summary's magnitudes. */
const WHOLE_TABLES = ['cepheid', 'rrlyrae'] as const;

type VariTable = PeriodTable | (typeof WHOLE_TABLES)[number];
const flagOf = (table: VariTable) => `in_vari_${table}` as const;
const FLAGS = [...WHOLE_TABLES, ...PERIOD_TABLES].map(flagOf);

const SUMMARY_COLUMNS: readonly [Column, ...Column[]] = [
  { name: SOURCE_ID },
  ...['g_fov', 'bp', 'rp'].flatMap((band) => ['min', 'max'].map((end) => ({ name: `${end}_mag_${band}`, format: MAG }))),
  ...FLAGS.map((name): Column => ({ name, format: { flag: true } })),
];

const summaryPhase = (): RequestPhase => ({
  from: 'gaiadr3.vari_summary',
  where: FLAGS.map((flag) => `${flag} = 'true'`).join(' OR '),
  columns: SUMMARY_COLUMNS,
  scope: { kind: 'request', key: SOURCE_ID, batchSize: GAIA_REQUEST_BATCH, rowsPerId: 1 },
});

interface PeriodSpec {
  readonly column: Column;
  readonly band: RowBand;
  readonly spotRows: readonly [SpotRow, ...SpotRow[]];
}

const periodSpot = (value: string, column: string, pinned: number | null): SpotRow =>
  ({ key: SOURCE_ID, value, cells: { [column]: pinned === null ? null : near(pinned, 1e-8) } });

const PERIOD_SPECS: Readonly<Record<PeriodTable, PeriodSpec>> = {
  eclipsing_binary: {
    column: { name: 'frequency', format: FREQUENCY },
    band: { min: 5_900, max: 6_300 },
    spotRows: [periodSpot('1126344079477001344', 'frequency', 0.190830563846), periodSpot('3126838656528601344', 'frequency', 4.997905361615)],
  },
  long_period_variable: {
    column: { name: 'frequency', format: FREQUENCY },
    band: { min: 40_500, max: 42_500 },
    spotRows: [periodSpot('5443610673880147200', 'frequency', 0.000996029035), periodSpot('1000020398288501504', 'frequency', null)],
  },
  ms_oscillator: {
    column: { name: 'frequency1', format: FREQUENCY },
    band: { min: 7_100, max: 7_400 },
    spotRows: [periodSpot('1808904744629830144', 'frequency1', 0.100142597065), periodSpot('5120140194142281984', 'frequency1', 24.99221709566)],
  },
  rotation_modulation: {
    column: { name: 'best_rotation_period', format: PERIOD },
    band: { min: 1_100, max: 1_250 },
    spotRows: [periodSpot('2985736370827234688', 'best_rotation_period', 0.31760266), periodSpot('6432154021906797184', 'best_rotation_period', 48.55438329)],
  },
};

/** Each leg's own band: the magnitude leg's rows would hide a request leg that answered nothing. */
const MAGNITUDE_LEG: RowBand = { min: 55_000, max: 56_000 };
const REQUEST_LEG: RowBand = { min: 800, max: 1_200 };

type Range = readonly [brightest: number, faintest: number];
const summarySpot = (value: string, table: VariTable, g: Range, bp: Range, rp: Range): SpotRow => ({
  key: SOURCE_ID,
  value,
  cells: {
    min_mag_g_fov: near(g[0], 1e-5), max_mag_g_fov: near(g[1], 1e-5),
    min_mag_bp: near(bp[0], 1e-5), max_mag_bp: near(bp[1], 1e-5),
    min_mag_rp: near(rp[0], 1e-5), max_mag_rp: near(rp[1], 1e-5),
    ...Object.fromEntries(FLAGS.map((flag) => [flag, flag === flagOf(table) ? '1' : '0'])),
  },
});

const periodColumns = (table: PeriodTable): readonly [Column, ...Column[]] => [{ name: SOURCE_ID }, PERIOD_SPECS[table].column];

const periodPhase = (table: PeriodTable): RequestPhase => ({
  from: `gaiadr3.vari_${table}`,
  columns: periodColumns(table),
  scope: { kind: 'request', key: SOURCE_ID, batchSize: GAIA_REQUEST_BATCH, rowsPerId: 1 },
});

const BY_SOURCE = [{ column: SOURCE_ID, as: 'integer' }] as const;

export const SUMMARY_TABLE: WrittenTable = {
  columns: SUMMARY_COLUMNS, sortBy: BY_SOURCE, band: { min: MAGNITUDE_LEG.min + REQUEST_LEG.min, max: MAGNITUDE_LEG.max + REQUEST_LEG.max },
  spotRows: [
    summarySpot('1126344079477001344', 'eclipsing_binary', [8.404442, 10.064874], [8.841472, 8.866386], [7.759033, 7.773623]),
    summarySpot('6445351288172816000', 'rrlyrae', [11.847548, 12.841933], [11.830994, 13.134482], [11.630242, 12.389143]),
    summarySpot('6629467186007019648', 'cepheid', [11.435325, 12.524968], [11.498592, 13.073097], [10.640891, 11.816713]),
  ],
};

const periodTable = (table: PeriodTable): WrittenTable => ({
  columns: periodColumns(table), sortBy: BY_SOURCE, band: PERIOD_SPECS[table].band, spotRows: PERIOD_SPECS[table].spotRows,
});

const perPeriodTable = <T>(of: (table: PeriodTable) => T): Record<PeriodTable, T> =>
  Object.fromEntries(PERIOD_TABLES.map((table) => [table, of(table)])) as Record<PeriodTable, T>;

export const PERIOD_WRITTEN = perPeriodTable(periodTable);

/** A source the summary says a table holds and the table does not answer for is a row the archive dropped. */
const shortfallCheck = (table: PeriodTable, flagged: readonly string[], answered: ReadonlySet<string>): Check => {
  const missing = flagged.filter((id) => !answered.has(id));
  return missing.length === 0
    ? { kind: 'pass', report: `${table}: all ${flagged.length} flagged sources answered` }
    : { kind: 'fail', message: `${table}: ${missing.length} of ${flagged.length} sources vari_summary flags have no row, first ${missing[0]}` };
};

export interface VariabilityPopulation {
  /** The magnitude pull's sources, read only when the pull runs: `parameters` states the bound that selects them. */
  readonly magnitude: () => Promise<readonly string[]>;
  /** The catalogue's source_id request. */
  readonly request: readonly bigint[];
}

export function variabilityPull({ magnitude, request }: VariabilityPopulation): PhasedPull<'summary' | PeriodTable> {
  const bright = summaryPhase();
  const remainder = summaryPhase();
  const periods = perPeriodTable(periodPhase);
  const summaryCell = cellReader(SUMMARY_COLUMNS, 'summary');
  return {
    archive: GAIA,
    outputs: GAIA_VARIABILITY_OUTPUTS,
    release: GAIA_DR3_RELEASE,
    phases: { magnitude: bright, request: remainder, ...periods },
    parameters: { magnitudeFloor: G_MAG_FLOOR },
    incremental: { table: 'summary', request: remainder, idColumn: SOURCE_ID, selection: bright },
    tables: { summary: SUMMARY_TABLE, ...PERIOD_WRITTEN },
    async run(ask, log) {
      const selected = await magnitude();
      const inSelection = new Set(selected);
      const fromMagnitude = await ask(bright, selected);
      const fromRequest = await ask(remainder, request.map(String).filter((id) => !inSelection.has(id)));
      const summary = [...fromMagnitude, ...fromRequest];
      log(`  ${summary.length} sources in a table that gives a period`);
      const cells: readonly Cell[] = summary.map(summaryCell);
      const checks: Check[] = [bandCheck('summary magnitude leg', fromMagnitude.length, MAGNITUDE_LEG), bandCheck('summary request leg', fromRequest.length, REQUEST_LEG)];
      const rows = { summary } as Record<'summary' | PeriodTable, typeof summary>;
      for (const table of PERIOD_TABLES) {
        const flagged = cells.filter((cell) => cell(flagOf(table)) === '1').map((cell) => cell(SOURCE_ID) ?? '');
        rows[table] = await ask(periods[table], flagged);
        const cellOf = cellReader(periodColumns(table), table);
        checks.push(shortfallCheck(table, flagged, new Set(rows[table].map((row) => cellOf(row)(SOURCE_ID) ?? ''))));
      }
      return { rows, checks };
    },
  };
}
