// The AT-HYG v3.3 classic-ID rows the binaries stages read.

import { sourceRowRef, type OneRowRef, type RowKeyed } from '../../util/sources/row-ref-pure';
import type { ColumnTable, TableRow } from '../../util/tsv/table-pure';

export interface AthygRow {
  /** `athyg:<id>`, AT-HYG's own row id. */
  readonly ref: OneRowRef<number>;
  readonly hip: number | null;
  readonly gaia: string | null;
  readonly vMag: number | null;
}

const COLUMNS = ['id', 'hip', 'gaia', 'ra', 'dec', 'dist', 'mag'] as const;
type Column = (typeof COLUMNS)[number];

/** AT-HYG writes an absent identifier as empty or `0`. */
function identifier(row: TableRow<Column>, column: Column): string | null {
  const t = row.text(column);
  return t === null || t === '0' ? null : t;
}

/** Every row with a position and a distance. */
export function parseAthygRows(table: ColumnTable, from: RowKeyed<number>): AthygRow[] {
  const rows: AthygRow[] = [];
  for (const row of table(COLUMNS)) {
    if (row.float('ra') === null || row.float('dec') === null || row.float('dist') === null) continue;
    rows.push({
      ref: sourceRowRef(from, row.requiredId('id')),
      hip: identifier(row, 'hip') === null ? null : row.int('hip'),
      gaia: identifier(row, 'gaia') === null ? null : row.sourceId('gaia'),
      vMag: row.float('mag'),
    });
  }
  return rows;
}
