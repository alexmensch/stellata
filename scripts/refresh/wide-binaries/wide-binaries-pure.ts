// El-Badry 2021's wide-binary catalogue: the author's file, the columns kept of it, and its gates. See README.md.

import type { Check, PullDescription } from '../../util/emit-artifacts';
import { cellReader, formatTsv, sortRows, type Row } from '../pull/columns-pure';
import { bandCheck, near, spotRowCheck } from '../pull/gates-pure';
import type { WrittenTable } from '../pull/pull';
import { streamFitsRows } from '../pull/fits/fits-stream';

export interface PublishedFile {
  readonly service: string;
  readonly release: string;
  readonly url: string;
  readonly md5: string;
}

/** The author's own release, as its Zenodo record states it. */
export const CATALOG_FILE: PublishedFile = {
  service: 'zenodo.org',
  release: 'Zenodo 4435257, 2021-01-13',
  url: 'https://zenodo.org/records/4435257/files/all_columns_catalog.fits.gz',
  md5: '9644d53f056758fb2ab1d3d04a45e25d',
};

/** Every pair the catalogue lists. */
export const CATALOG_ROWS = 1_817_594;

/** Each written column, `select` naming the file's own. */
const COLUMNS = [
  { name: 'source_id_1', select: 'source_id1' },
  { name: 'source_id_2', select: 'source_id2' },
  { name: 'chance_alignment_ratio', select: 'R_chance_align', format: { repr: true } },
] as const;

export const WIDE_BINARIES_TABLE: WrittenTable = {
  columns: COLUMNS,
  sortBy: [{ column: 'source_id_1', as: 'integer' }, { column: 'source_id_2', as: 'integer' }],
  band: { min: CATALOG_ROWS, max: CATALOG_ROWS },
  spotRows: [{
    key: 'source_id_1',
    value: '5076493465171096704',
    cells: { source_id_2: '5076493465169359744', chance_alignment_ratio: near(2.689553596809509e-8, 1e-16) },
  }],
};

export function describeWideBinaries(): PullDescription {
  const { service, release, url, md5 } = CATALOG_FILE;
  return { query: JSON.stringify({ url, md5, columns: COLUMNS, sortBy: WIDE_BINARIES_TABLE.sortBy }), services: [service], release };
}

/** The table's text and its gates, off the unpacked file's bytes. */
export async function wideBinariesTable(
  file: string, unpacked: AsyncIterable<Uint8Array>, table: WrittenTable = WIDE_BINARIES_TABLE,
): Promise<{ readonly text: string; readonly checks: readonly Check[] }> {
  const rows: Row[] = [];
  for await (const row of streamFitsRows(unpacked, COLUMNS.map((c) => c.select))) rows.push(row);
  return {
    text: formatTsv(file, table.columns, sortRows(table.columns, rows, table.sortBy, file)),
    checks: [
      bandCheck('pairs', rows.length, table.band),
      spotRowCheck('pairs', rows.map(cellReader(table.columns, 'pairs')), table.spotRows),
    ],
  };
}
