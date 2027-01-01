// A pulled table's columns: the ADQL projection, the reply's schema check, the write order, and the TSV it writes. See README.md#columns.

import { formatExponent, formatFixed, formatRepr } from '../../util/rounding/round-pure';
import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';
import { nullableCell, tsvLine, tsvText } from '../../util/tsv/artifact-pure';
import type { TapResult } from './tap/tap-pure';

/** See README.md#columns. */
export type Format =
  | { readonly fixed: number; readonly float32?: true }
  | { readonly exp: number; readonly float32?: true }
  | { readonly repr: true; readonly float32?: true; readonly stored?: true }
  | { readonly flag: true }
  | { readonly digits: number };

const FLAG_TEXT: Readonly<Record<string, '0' | '1'>> = { 0: '0', 1: '1', false: '0', true: '1' };

export interface Column {
  /** The header the archive answers with and the TSV writes. */
  readonly name: string;
  /** The projection, when it is not `name` itself: a qualified column or an aliased expression answering as `name`. */
  readonly select?: string;
  readonly format?: Format;
}

/** How a column's text compares: `integer` exactly at any size (a source_id), `decimal` as a double. */
export interface SortKey {
  readonly column: string;
  readonly as: 'integer' | 'decimal' | 'text';
}

export type Row = TapResult['rows'][number];
export type Cell = (column: string) => string | null;

export function projection(columns: readonly Column[], quote: (identifier: string) => string): string {
  return columns.map((c) => c.select ?? quote(c.name)).join(', ');
}

function flagCell(label: string, column: string, cell: string | null): string | null {
  if (cell === null) return null;
  if (!Object.hasOwn(FLAG_TEXT, cell)) throw new Error(`${label}: ${column}="${cell}" is not a two-valued flag (0/1 or false/true)`);
  return FLAG_TEXT[cell];
}

function digitsCell(label: string, column: string, digits: number, cell: string | null): string | null {
  if (cell === null) return null;
  if (!/^\d+$/.test(cell) || cell.length > digits) throw new Error(`${label}: ${column}="${cell}" is not a code of ${digits} digits`);
  return cell.padStart(digits, '0');
}

type Normalise = (cell: string | null) => string | null;

function normaliser(column: Column, label: string): Normalise | null {
  const { format } = column;
  if (format === undefined) return null;
  if ('flag' in format) return (cell) => flagCell(label, column.name, cell);
  if ('digits' in format) return (cell) => digitsCell(label, column.name, format.digits, cell);
  return null;
}

/** Refuses a reply whose header is not exactly `columns`, in order; a flag or code column's cells come back in one text, whichever mirror answered. */
export function checkedRows(columns: readonly Column[], result: TapResult, label: string): readonly Row[] {
  const want = columns.map((c) => c.name);
  if (want.length !== result.columns.length || want.some((name, i) => name !== result.columns[i])) {
    throw new Error(`${label}: the reply's columns [${result.columns.join(', ')}] are not the declared [${want.join(', ')}]`);
  }
  const normalise = columns.map((c) => normaliser(c, label));
  if (normalise.every((n) => n === null)) return result.rows;
  return result.rows.map((row) => row.map((cell, i) => {
    const n = normalise[i];
    return n === null ? cell : n(cell);
  }));
}

/** The columns a FITS reply is read at their stored value, not their declared display: fits/README.md#fits-replies. */
export const storedColumns = (columns: readonly Column[]): readonly string[] =>
  columns.filter(({ format }) => format !== undefined && 'repr' in format && format.stored).map((c) => c.name);

function columnIndex(columns: readonly Column[], label: string): (column: string) => number {
  const index = new Map(columns.map((c, i) => [c.name, i]));
  return (column) => {
    const i = index.get(column);
    if (i === undefined) throw new Error(`${label}: no column ${column}`);
    return i;
  };
}

export function cellReader(columns: readonly Column[], label: string): (row: Row) => Cell {
  const at = columnIndex(columns, label);
  return (row) => (column) => row[at(column)];
}

const COMPARE: Record<SortKey['as'], (a: string, b: string) => number> = {
  integer: (a, b) => ascending(BigInt(a), BigInt(b)),
  decimal: (a, b) => Number(a) - Number(b),
  text: compareCodeUnits,
};

/** Two rows in `keys` order; an empty cell sorts first. */
export function rowOrder(columns: readonly Column[], keys: readonly SortKey[], label: string): (a: Row, b: Row) => number {
  const at = columnIndex(columns, label);
  const steps = keys.map((k) => ({ i: at(k.column), compare: COMPARE[k.as] }));
  return (a, b) => {
    for (const { i, compare } of steps) {
      const x = a[i];
      const y = b[i];
      const d = x === y ? 0 : x === null ? -1 : y === null ? 1 : compare(x, y);
      if (d !== 0) return d;
    }
    return 0;
  };
}

/** Every row, across batches, in `keys` order. */
export function sortRows(columns: readonly Column[], rows: readonly Row[], keys: readonly SortKey[], label: string): Row[] {
  return [...rows].sort(rowOrder(columns, keys, label));
}

function formatted(file: string, column: Column, cell: string | null): string {
  if (cell === null || column.format === undefined) return nullableCell(cell);
  const { format } = column;
  if ('flag' in format || 'digits' in format) return cell;
  const parsed = Number(cell);
  if (!Number.isFinite(parsed)) throw new Error(`${file}: ${column.name}="${cell}" has a numeric format but is not a number`);
  const value = format.float32 ? Math.fround(parsed) : parsed;
  if ('fixed' in format) return formatFixed(value, format.fixed);
  if ('exp' in format) return formatExponent(value, format.exp);
  return formatRepr(value, format.float32 ? 'float32' : 'double');
}

/** A data line `formatTsv` wrote, as a row of its written cells. */
export const tsvRow = (line: string): Row => line.split('\t').map((cell) => (cell === '' ? null : cell));

export function formatTsv(file: string, columns: readonly Column[], rows: readonly Row[]): string {
  const names = columns.map((c) => c.name);
  return tsvText(names, rows.map((row) => tsvLine(file, names, columns.map((c, i) => formatted(file, c, row[i])))));
}
