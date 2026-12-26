// El-Badry 2021's wide-binary candidates, cut to the pairs whose two sources build:binaries can bind: the record bands, the phased pull and its gates. See README.md.

import { compareCodeUnits } from '../../../src/astro-core/order-pure';
import type { DeclaredOutputs } from '../../util/emit-artifacts';
import { cellReader, type Row } from '../pull/columns-pure';
import { bandCheck, near, type RowBand } from '../pull/gates-pure';
import type { Phase, PhasedPull, WrittenTable } from '../pull/pull';
import { VIZIER } from '../pull/tap-pure';
import { DOUBLE, vizierColumn, vizierQuery, vizierRelease } from '../vizier/vizier-pure';

const CATALOG = { vizierId: 'J/MNRAS/506/2269/catalog' } as const;
/** Every record of the published catalogue, numbered 1 to this by VizieR (CfA mirror, 2026-12-26). */
export const CATALOG_ROWS = 1_817_594;
export const RECNO_BAND_ROWS = 50_000;
/** 9,090 kept on 2026-12-26. */
export const KEPT_BAND: RowBand = { min: 8_600, max: 9_600 };

export const WIDE_BINARIES_TABLE: WrittenTable = {
  columns: [
    vizierColumn('Source1', 'source_id_1'), vizierColumn('Source2', 'source_id_2'), vizierColumn('R', 'chance_alignment_ratio', DOUBLE),
  ],
  sortBy: [{ column: 'source_id_1', as: 'integer' }, { column: 'source_id_2', as: 'integer' }],
  band: KEPT_BAND,
  spotRows: [{
    key: 'source_id_1',
    value: '5076493465171096704',
    cells: { source_id_2: '5076493465169359744', chance_alignment_ratio: near(2.689553596809509e-8, 1e-16) },
  }],
};

export type RecnoBand = readonly [lo: number, hi: number];

/** Contiguous record-number bands over 1..`rows`, each scanned by one query. */
export function recnoBands(rows = CATALOG_ROWS, perQuery = RECNO_BAND_ROWS): RecnoBand[] {
  const bands: RecnoBand[] = [];
  for (let lo = 1; lo <= rows; lo += perQuery) bands.push([lo, Math.min(lo + perQuery - 1, rows)]);
  return bands;
}

export function bandPhase([min, max]: RecnoBand): Phase {
  const columns = WIDE_BINARIES_TABLE.columns as Parameters<typeof vizierQuery>[1];
  const { asu, ...query } = vizierQuery(CATALOG.vizierId, columns, { column: 'recno', min, max });
  return { ...query, scope: { kind: 'whole-table', maxRows: RECNO_BAND_ROWS, asu } };
}

export interface WideBinariesInputs {
  readonly bindable: ReadonlySet<string>;
  /** The files `bindable` is read off. */
  readonly requestFrom: readonly string[];
}

export function wideBinariesPull(outputs: DeclaredOutputs<'pairs'>, { bindable, requestFrom }: WideBinariesInputs): PhasedPull<'pairs'> {
  const phases = new Map(recnoBands().map((band) => [`recno ${band[0]}-${band[1]}`, bandPhase(band)] as const));
  const cells = cellReader(WIDE_BINARIES_TABLE.columns, CATALOG.vizierId);
  const isBindable = (row: Row, column: string): boolean => bindable.has(cells(row)(column) ?? '');
  return {
    archive: VIZIER,
    outputs,
    phases: Object.fromEntries(phases),
    tables: { pairs: WIDE_BINARIES_TABLE },
    release: vizierRelease([CATALOG]),
    request: { request: [...bindable].sort(compareCodeUnits), requestFrom },
    async run(ask, log) {
      let scanned = 0;
      const pairs: Row[] = [];
      for (const phase of phases.values()) {
        const rows = await ask(phase);
        scanned += rows.length;
        pairs.push(...rows.filter((row) => isBindable(row, 'source_id_1') && isBindable(row, 'source_id_2')));
      }
      log(`kept ${pairs.length} of ${scanned} catalogued pairs, both sources among ${bindable.size} bindable`);
      return { rows: { pairs }, checks: [bandCheck('El-Badry catalogue rows scanned', scanned, { min: CATALOG_ROWS, max: CATALOG_ROWS })] };
    },
  };
}
