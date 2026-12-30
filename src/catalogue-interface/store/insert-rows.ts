// Typed inserts into a declared table. See README.md.

import type { DatabaseSync } from 'node:sqlite';

import type { Table } from '../table-model/declare-pure';
import { quoteName, quoteNames } from '../table-model/ddl-pure';
import { rowCodec } from '../table-model/row-codec-pure';
import type { NewRow } from '../table-model/row-types';

export function insertInto<T extends Table<any>>(db: DatabaseSync, table: T): (row: NewRow<T>) => void {
  const { columns, encode } = rowCodec(table);
  const statement = db.prepare(
    `INSERT INTO ${quoteName(table.name)} (${quoteNames(columns)}) VALUES (${columns.map(() => '?').join(', ')})`,
  );
  return (row) => { statement.run(...encode(row)); };
}
