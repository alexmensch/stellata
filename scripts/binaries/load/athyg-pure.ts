// The AT-HYG v3.3 classic-ID rows the binaries stages read.

import { RA_HOURS_TO_DEG } from '../../../src/astro-core/astronomy-constants';
import { sourceRowRef, type OneRowRef, type RowKeyed } from '../../util/sources/row-ref-pure';
import type { ColumnTable, TableRow } from '../../util/tsv/table-pure';

export interface AthygRow {
  /** `athyg:<id>`, AT-HYG's own row id. */
  readonly ref: OneRowRef<number>;
  readonly hip: number | null;
  readonly gaia: string | null;
  readonly raDeg: number;
  readonly decDeg: number;
  readonly distPc: number;
  readonly vMag: number | null;
  /** μ_α*, cos δ applied, as AT-HYG inherits it from Hipparcos / Gaia. */
  readonly pmRaMasyr: number | null;
  readonly pmDecMasyr: number | null;
}

const COLUMNS = ['id', 'hip', 'gaia', 'ra', 'dec', 'dist', 'mag', 'pm_ra', 'pm_dec'] as const;
type Column = (typeof COLUMNS)[number];

/** AT-HYG writes an absent identifier as empty or `0`. */
function identifier(row: TableRow<Column>, column: Column): string | null {
  const t = row.text(column);
  return t === null || t === '0' ? null : t;
}

/** Every row with a position and a distance; RA in hours becomes degrees. */
export function parseAthygRows(table: ColumnTable, from: RowKeyed<number>): AthygRow[] {
  const rows: AthygRow[] = [];
  for (const row of table(COLUMNS)) {
    const ra = row.float('ra');
    const decDeg = row.float('dec');
    const distPc = row.float('dist');
    if (ra === null || decDeg === null || distPc === null) continue;
    rows.push({
      ref: sourceRowRef(from, row.requiredId('id')),
      hip: identifier(row, 'hip') === null ? null : row.int('hip'),
      gaia: identifier(row, 'gaia') === null ? null : row.sourceId('gaia'),
      raDeg: ra * RA_HOURS_TO_DEG,
      decDeg, distPc,
      vMag: row.float('mag'),
      pmRaMasyr: row.float('pm_ra'),
      pmDecMasyr: row.float('pm_dec'),
    });
  }
  return rows;
}
