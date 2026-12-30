// The AT-HYG v3.3 classic-ID rows the binaries stages read.

import type { ColumnTable, TableRow } from '../../util/tsv/table-pure';

export interface AthygRow {
  readonly hip: number | null;
  readonly gaia: string | null;
  readonly vMag: number | null;
}

const COLUMNS = ['hip', 'gaia', 'mag'] as const;
type Column = (typeof COLUMNS)[number];

/** AT-HYG writes an absent identifier as empty or `0`. */
function identifier(row: TableRow<Column>, column: Column): string | null {
  const t = row.text(column);
  return t === null || t === '0' ? null : t;
}

export function parseAthygRows(table: ColumnTable): AthygRow[] {
  const rows: AthygRow[] = [];
  for (const row of table(COLUMNS)) {
    rows.push({
      hip: identifier(row, 'hip') === null ? null : row.int('hip'),
      gaia: identifier(row, 'gaia') === null ? null : row.sourceId('gaia'),
      vMag: row.float('mag'),
    });
  }
  return rows;
}
