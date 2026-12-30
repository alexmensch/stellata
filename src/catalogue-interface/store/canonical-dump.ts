// The store's rows as typed text, and the hash that names them. See README.md#the-canonical-dump.

import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

import { META } from '../schema/published-tables';
import { flatColumns, type FlatColumn, type Tables } from '../table-model/declare-pure';
import type { StoredValue } from '../table-model/row-codec-pure';
import { openReadOnly, selectInKeyOrder } from './open-tables';

const CELL: Record<FlatColumn['type'], (value: string | number) => string> = {
  integer: (value) => `i${value}`,
  real: (value) => `r${value}`,
  text: (value) => `t${JSON.stringify(value)}`,
  date: (value) => `d${value}`,
};

/** One line per table naming its columns, then one per row. Tables and columns
 *  go in name order, so neither physical layout nor declaration order shows. */
export function* dumpLines(db: DatabaseSync, tables: Tables): Generator<string> {
  for (const name of Object.keys(tables).filter((n) => n !== META.name).sort()) {
    const table = tables[name];
    const typeOf = new Map(flatColumns(table.fields).map((c) => [c.name, c.type]));
    const columns = [...typeOf.keys()].sort();
    const cells = columns.map((c) => CELL[typeOf.get(c)!]);
    yield [table.name, ...columns].join('\t');
    for (const row of db.prepare(selectInKeyOrder(table, columns), { returnArrays: true }).iterate()) {
      yield (row as unknown as StoredValue[]).map((v, i) => (v === null ? '-' : cells[i](v))).join('\t');
    }
  }
}

export function contentHash(db: DatabaseSync, tables: Tables): string {
  const hash = createHash('sha256');
  for (const line of dumpLines(db, tables)) hash.update(line).update('\n');
  return hash.digest('hex');
}

/** Recomputed from the file's rows, never the hash it records. */
export function fileContentHash(path: string, tables: Tables): string {
  const db = openReadOnly(path);
  try {
    return contentHash(db, tables);
  } finally {
    db.close();
  }
}

/** What `schema-versions.json` records: the hash of the declarations, their keys
 *  and tag values in name order so that neither's order moves it. */
export function schemaHash(tables: Tables): string {
  const ordered = (key: string, value: unknown): unknown => {
    if (Array.isArray(value)) return key === 'values' ? [...value].sort() : value;
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, (value as Record<string, unknown>)[k]]));
  };
  return createHash('sha256').update(JSON.stringify(tables, ordered)).digest('hex');
}
