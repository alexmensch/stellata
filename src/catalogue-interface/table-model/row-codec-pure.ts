// A table's rows between their stored columns and their derived type. See README.md.

import { type Field, type Fields, flatColumns, requiredColumns, type Table, UNKNOWN_TAG } from './declare-pure';
import type { NewRow, Row } from './row-types';

export type StoredValue = number | string | null;

type Decode = (stored: readonly StoredValue[]) => unknown;
type Encode = (value: any, stored: StoredValue[]) => void;
type Positions = ReadonlyMap<string, number>;

export interface RowCodec<T extends Table<any>> {
  /** The stored columns, in the order both directions use. */
  readonly columns: readonly string[];
  readonly decode: (stored: readonly StoredValue[]) => Row<T>;
  readonly encode: (row: NewRow<T>) => StoredValue[];
}

function fieldsDecoder(fields: Fields, at: Positions): (stored: readonly StoredValue[]) => Record<string, unknown> {
  const decoders = Object.entries(fields).map(([name, field]) => [name, fieldDecoder(name, field, at)] as const);
  return (stored) => {
    const row: Record<string, unknown> = {};
    for (const [name, decode] of decoders) row[name] = decode(stored);
    return row;
  };
}

function fieldDecoder(name: string, field: Field, at: Positions): Decode {
  const i = at.get(name)!;
  switch (field.field) {
    case 'column':
      return (stored) => stored[i];
    case 'tag': {
      const tags = new Map(field.values.map((tag) => [tag, Object.freeze({ tag })]));
      return (stored) => {
        const raw = stored[i] as string | null;
        return raw === null ? null : tags.get(raw) ?? { tag: UNKNOWN_TAG, raw };
      };
    }
    case 'group': {
      const decode = fieldsDecoder(field.fields, at);
      const present = at.get(requiredColumns(field.fields)[0])!;
      return (stored) => (stored[present] === null ? null : decode(stored));
    }
    case 'one-of': {
      const each = Object.keys(field.fields).map((tag) =>
        ({ tag, at: at.get(tag)!, decode: fieldsDecoder({ [tag]: field.fields[tag] }, at) }));
      return (stored) => {
        const set = each.find((one) => stored[one.at] !== null);
        return set === undefined ? null : { tag: set.tag, ...set.decode(stored) };
      };
    }
    case 'union': {
      const cases = new Map(Object.entries<Fields>(field.cases).map(([tag, f]) => [tag, fieldsDecoder(f, at)]));
      return (stored) => {
        const raw = stored[i] as string | null;
        if (raw === null) return null;
        const decode = cases.get(raw);
        return decode === undefined ? { tag: UNKNOWN_TAG, raw } : { tag: raw, ...decode(stored) };
      };
    }
  }
}

function fieldsEncoder(fields: Fields, at: Positions): Encode {
  const encoders = Object.entries(fields).map(([name, field]) => [name, fieldEncoder(name, field, at)] as const);
  return (row, stored) => {
    for (const [name, encode] of encoders) encode(row[name], stored);
  };
}

function fieldEncoder(name: string, field: Field, at: Positions): Encode {
  const i = at.get(name)!;
  switch (field.field) {
    case 'column': {
      const holds = field.type === 'integer' ? Number.isSafeInteger : field.type === 'real' ? Number.isFinite : null;
      return (value, stored) => {
        if (value === undefined || (value !== null && holds !== null && !holds(value))) {
          throw new Error(`${name}: ${value} is not a stored ${field.type}`);
        }
        stored[i] = value;
      };
    }
    case 'tag':
      return (value, stored) => { stored[i] = value === null ? null : value.tag; };
    case 'group': {
      const encode = fieldsEncoder(field.fields, at);
      return (value, stored) => { if (value !== null) encode(value, stored); };
    }
    case 'one-of': {
      const each = new Map(Object.keys(field.fields).map((tag) => [tag, fieldsEncoder({ [tag]: field.fields[tag] }, at)]));
      return (value, stored) => { if (value !== null) each.get(value.tag)!(value, stored); };
    }
    case 'union': {
      const cases = new Map(Object.entries<Fields>(field.cases).map(([tag, f]) => [tag, fieldsEncoder(f, at)]));
      return (value, stored) => {
        if (value === null) return;
        const encode = cases.get(value.tag);
        if (encode === undefined) throw new Error(`${name}: ${value.tag} is not a declared case`);
        stored[i] = value.tag;
        encode(value, stored);
      };
    }
  }
}

export function rowCodec<T extends Table<any>>(table: T): RowCodec<T> {
  const columns = flatColumns(table.fields).map((c) => c.name);
  const at: Positions = new Map(columns.map((name, i) => [name, i]));
  const encode = fieldsEncoder(table.fields, at);
  return {
    columns,
    decode: fieldsDecoder(table.fields, at) as (stored: readonly StoredValue[]) => Row<T>,
    encode: (row) => {
      const stored: StoredValue[] = columns.map(() => null);
      encode(row, stored);
      return stored;
    },
  };
}
