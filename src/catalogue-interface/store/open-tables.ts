// Reads a store file through a set of table declarations. See README.md.

import { DatabaseSync, type StatementSync } from 'node:sqlite';

import type { Table, Tables } from '../table-model/declare-pure';
import { quoteName, quoteNames } from '../table-model/ddl-pure';
import { rowCodec, type RowCodec, type StoredValue } from '../table-model/row-codec-pure';
import type { Match, Row } from '../table-model/row-types';

export interface OpenTables<Ts extends Tables> {
  /** Every row in primary-key order, read as it is consumed. */
  scan<N extends keyof Ts & string>(table: N): IterableIterator<Row<Ts[N]>>;
  /** The rows whose columns equal `match`, in primary-key order. */
  find<N extends keyof Ts & string>(table: N, match: Match<Ts[N]>): Row<Ts[N]>[];
  close(): void;
}

export function openReadOnly(path: string): DatabaseSync {
  try {
    return new DatabaseSync(path, { readOnly: true });
  } catch (cause) {
    throw new Error(`${path}: cannot be opened as a store`, { cause });
  }
}

/** The rows equal on each of `by`, all of them when there is none. */
export function selectInKeyOrder(table: Table, columns: readonly string[], by: readonly string[] = []): string {
  const where = by.length === 0 ? '' : ` WHERE ${by.map((c) => `${quoteName(c)} = ?`).join(' AND ')}`;
  return `SELECT ${quoteNames(columns)} FROM ${quoteName(table.name)}${where} ORDER BY ${quoteNames(table.primaryKey)}`;
}

export function openTables<const Ts extends Tables>(path: string, tables: Ts): OpenTables<Ts> {
  const codecs = new Map<string, RowCodec<Table>>(Object.entries(tables).map(([name, t]) => [name, rowCodec(t)]));
  const db = openReadOnly(path);
  const finds = new Map<string, StatementSync>();

  const select = (name: string, by: readonly string[]): StatementSync =>
    db.prepare(selectInKeyOrder(tables[name], codecs.get(name)!.columns, by), { returnArrays: true });
  const decode = (name: string, row: unknown) => codecs.get(name)!.decode(row as StoredValue[]) as Row<Ts[string]>;

  return {
    *scan(name) {
      for (const row of select(name, []).iterate()) yield decode(name, row) as Row<Ts[typeof name]>;
    },
    find(name, match) {
      const wanted = match as Readonly<Record<string, string | number>>;
      const by = Object.keys(wanted);
      const key = [name, ...by].join(' ');
      const held = finds.get(key) ?? select(name, by);
      finds.set(key, held);
      return held.all(...Object.values(wanted)).map((row) => decode(name, row) as Row<Ts[typeof name]>);
    },
    close: () => db.close(),
  };
}
