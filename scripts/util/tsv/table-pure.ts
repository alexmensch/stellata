// The one TSV header walk and cell parser set: rows typed by their column
// names, with an empty cell and a malformed one kept apart. See README.md.

import { ascending } from '../../../src/astro-core/order-pure';
import { isIsoDate, type IsoDate } from '../iso-date-pure';

export interface TableSpec<C extends string> {
  /** Repo-relative path; also the label every parse error names. */
  readonly file: string;
  readonly columns: readonly C[];
  /** Columns a header may omit; an omitted one reads as empty in every row. */
  readonly optional?: readonly C[];
  /** What to run when the file is wrong: its refresh or build target. */
  readonly hint: string;
  /** Header must equal `columns` byte for byte and every row carry exactly
   *  that many cells: the contract for a file this repo writes itself. */
  readonly exact?: boolean;
  readonly comments?: true;
  /** Tab when omitted; `comma` splits quoted cells (`splitCsvLine`);
   *  `whitespace` splits the trimmed line on any run of spaces or tabs. */
  readonly delimiter?: 'tab' | 'comma' | 'whitespace';
}

/** One CSV record: handles quoted cells with doubled-quote escapes. Callers
 *  split lines first, so a quoted cell must not carry a newline. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cell); cell = '';
    } else cell += ch;
  }
  out.push(cell);
  return out;
}

function splitCells(spec: TableSpec<string>, line: string): string[] {
  switch (spec.delimiter ?? 'tab') {
    case 'tab': return line.split('\t');
    case 'comma': return splitCsvLine(line);
    case 'whitespace': return line.trim().split(/\s+/);
  }
}

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const INTEGER = /^[+-]?\d+$/;

/** Trimmed, or null when the cell is empty. */
export function textCell(raw: string | undefined): string | null {
  const t = (raw ?? '').trim();
  return t === '' ? null : t;
}

/** Null when empty; throws on a non-empty cell that is not a finite decimal. */
export function floatCell(raw: string | undefined): number | null {
  const t = textCell(raw);
  if (t === null) return null;
  if (!DECIMAL.test(t)) throw new Error(`"${t}" is not a decimal number`);
  return Number(t);
}

/** Null when empty; throws on a non-empty cell that is not an integer. */
export function intCell(raw: string | undefined): number | null {
  const t = textCell(raw);
  if (t === null) return null;
  if (!INTEGER.test(t)) throw new Error(`"${t}" is not an integer`);
  return safeInteger(t);
}

function safeInteger(t: string): number {
  const n = Number(t);
  if (!Number.isSafeInteger(n)) throw new Error(`"${t}" is past the safe integer range`);
  return n;
}

const ID = /^(0|[1-9]\d*)$/;

function identifierText(raw: string | undefined, noun: string): string | null {
  const t = raw ?? '';
  if (t === '') return null;
  if (!ID.test(t)) throw new Error(`"${t}" is not ${noun}`);
  return t;
}

export function idCell(raw: string | undefined): number | null {
  const t = identifierText(raw, 'an identifier');
  return t === null ? null : safeInteger(t);
}

function listCell<T>(raw: string | undefined, separator: string, cell: (v: string) => T | null): T[] {
  const t = raw ?? '';
  if (t === '') return [];
  return t.split(separator).map((v) => {
    const n = cell(v);
    if (n === null) throw new Error(`"${t}" has an empty element`);
    return n;
  });
}

export function idListCell(raw: string | undefined, separator: string): number[] {
  return listCell(raw, separator, idCell);
}

export function sourceIdCell(raw: string | undefined): string | null {
  return identifierText(raw, 'a source_id');
}

/** Absent (null or empty) first, then by value. */
export function compareSourceIds(a: string | null, b: string | null): number {
  const x = a || null;
  const y = b || null;
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  return ascending(BigInt(x), BigInt(y));
}

function present<T>(v: T | null): T {
  if (v === null) throw new Error('is empty');
  return v;
}

export function dateCell(raw: string | undefined): IsoDate | null {
  const text = raw ?? '';
  if (text === '') return null;
  if (!isIsoDate(text)) throw new Error(`"${text}" is not a date`);
  return text;
}

export function oneOfCell<T extends string>(raw: string | undefined, allowed: readonly T[]): T {
  const t = raw ?? '';
  if (!(allowed as readonly string[]).includes(t)) {
    throw new Error(`"${t}" is not one of ${allowed.map((a) => a || '(empty)').join(' | ')}`);
  }
  return t as T;
}

/** One data row. Every accessor names the file, line and column on a bad cell. */
export class TableRow<C extends string> {
  constructor(
    private readonly spec: TableSpec<C>,
    private readonly idx: Readonly<Record<C, number>>,
    private readonly values: readonly string[],
    readonly line: number,
    readonly rawLine: string,
  ) {}

  /** Whether the header carries the column — false only for an omitted
   *  optional one. */
  has(c: C): boolean {
    return this.idx[c] >= 0;
  }

  /** The cell as written, '' when the row stops short of it. */
  raw(c: C): string {
    return this.values[this.idx[c]] ?? '';
  }

  cells(): Readonly<Record<C, string>> {
    const columns = [...this.spec.columns, ...(this.spec.optional ?? [])];
    return Object.fromEntries(columns.map((c) => [c, this.raw(c)])) as Record<C, string>;
  }

  text(c: C): string | null {
    return textCell(this.raw(c));
  }

  requiredText(c: C): string {
    return this.cell(c, (raw) => present(textCell(raw)));
  }

  float(c: C): number | null {
    return this.cell(c, floatCell);
  }

  requiredFloat(c: C): number {
    return this.cell(c, (raw) => present(floatCell(raw)));
  }

  int(c: C): number | null {
    return this.cell(c, intCell);
  }

  requiredInt(c: C): number {
    return this.cell(c, (raw) => present(intCell(raw)));
  }

  id(c: C): number | null {
    return this.cell(c, idCell);
  }

  requiredId(c: C): number {
    return this.cell(c, (raw) => present(idCell(raw)));
  }

  idList(c: C, separator: string): number[] {
    return this.cell(c, (raw) => idListCell(raw, separator));
  }

  sourceId(c: C): string | null {
    return this.cell(c, sourceIdCell);
  }

  requiredSourceId(c: C): string {
    return this.cell(c, (raw) => present(sourceIdCell(raw)));
  }

  sourceIdList(c: C, separator: string): string[] {
    return this.cell(c, (raw) => listCell(raw, separator, sourceIdCell));
  }

  date(c: C): IsoDate | null {
    return this.cell(c, dateCell);
  }

  requiredDate(c: C): IsoDate {
    return this.cell(c, (raw) => present(dateCell(raw)));
  }

  oneOf<T extends string>(c: C, allowed: readonly T[]): T {
    return this.cell(c, (raw) => oneOfCell(raw, allowed));
  }

  fail(message: string): never {
    throw new Error(`${this.spec.file}:${this.line}: ${message}. ${this.spec.hint}`);
  }

  /** A hand-curated row missing either cell of the pair it exists to state:
   *  refused, since skipping it would do nothing in silence. */
  failIncompletePair(a: C, b: C): never {
    return this.fail(
      `states no ${a} / ${b} pair. Comment the line with \`#\` or complete it — a `
        + 'curated row skipped in silence is the fault this file guards against',
    );
  }

  private cell<T>(c: C, parse: (raw: string) => T): T {
    try {
      return parse(this.raw(c));
    } catch (e) {
      return this.fail(`${c}: ${(e as Error).message}`);
    }
  }
}

/** Throws on a missing column and on an empty or headerless file, so a
 *  truncated or unsmudged input never reads as a zero-row table. */
function headerIndex<C extends string>(spec: TableSpec<C>, headerLine: string): Record<C, number> {
  if (spec.exact) {
    if (headerLine !== spec.columns.join('\t')) {
      throw new Error(`${spec.file}: header mismatch: got ${headerLine}. ${spec.hint}`);
    }
    return Object.fromEntries(spec.columns.map((c, i) => [c, i])) as Record<C, number>;
  }
  const header = splitCells(spec, headerLine).map((h) => h.trim());
  const repeated = [...spec.columns, ...(spec.optional ?? [])]
    .filter((c) => header.indexOf(c) !== header.lastIndexOf(c));
  if (repeated.length) {
    throw new Error(`${spec.file} header names ${repeated.join(', ')} more than once. ${spec.hint}`);
  }
  const idx = Object.create(null) as Record<C, number>;
  for (const c of spec.optional ?? []) idx[c] = header.indexOf(c);
  const missing = spec.columns.filter((c) => (idx[c] = header.indexOf(c)) < 0);
  if (missing.length) {
    throw new Error(`${spec.file} is missing required columns: ${missing.join(', ')}. ${spec.hint}`);
  }
  return idx;
}

const COMMENT = /^\s*#/;

type RowOf<C extends string, R> = (line: string, lineNo: number, idx: Readonly<Record<C, number>>) => R;

function checkCellCount(spec: TableSpec<string>, cells: number, lineNo: number): void {
  if (spec.exact && cells !== spec.columns.length) {
    throw new Error(`${spec.file}:${lineNo}: row has ${cells} cells, expected ${spec.columns.length}. ${spec.hint}`);
  }
}

function tableRowOf<C extends string>(spec: TableSpec<C>): RowOf<C, TableRow<C>> {
  return (line, lineNo, idx) => {
    const cells = splitCells(spec, line);
    checkCellCount(spec, cells.length, lineNo);
    return new TableRow(spec, idx, cells, lineNo, line);
  };
}

function rawLineOf<C extends string>(spec: TableSpec<C>): RowOf<C, string> {
  return (line, lineNo) => {
    if (spec.exact) {
      let cells = 1;
      for (let i = line.indexOf('\t'); i !== -1; i = line.indexOf('\t', i + 1)) cells++;
      checkCellCount(spec, cells, lineNo);
    }
    return line;
  };
}

/** Every line fed counts toward the line number an error names, so it must
 *  be fed every physical line. */
function lineParser<C extends string, R>(spec: TableSpec<C>, rowOf: RowOf<C, R>): {
  parse(line: string): R | null;
  finish(): void;
} {
  let idx: Record<C, number> | null = null;
  let lineNo = 0;
  return {
    parse(line) {
      lineNo++;
      if (spec.exact && line.endsWith('\r')) {
        throw new Error(`${spec.file}:${lineNo}: CR line ending. ${spec.hint}`);
      }
      if (spec.comments && COMMENT.test(line)) return null;
      if (idx === null) {
        if (!spec.exact && line.trim() === '') return null;
        idx = headerIndex(spec, line);
        return null;
      }
      if (spec.exact && line === '') throw new Error(`${spec.file}:${lineNo}: blank line. ${spec.hint}`);
      if (!spec.exact && line.trim() === '') return null;
      return rowOf(line, lineNo, idx);
    },
    finish() {
      if (idx === null) {
        throw new Error(`${spec.file} has no header row: expected columns ${spec.columns.join(', ')}. ${spec.hint}`);
      }
    },
  };
}

export interface TableLineReader {
  (line: string): void;
  finish(): void;
}

/** Fed one line at a time, for a table too large to hold as one string. */
export function tableLineReader<C extends string>(
  spec: TableSpec<C>,
  onRow: (row: TableRow<C>) => void,
): TableLineReader {
  const { parse, finish } = lineParser(spec, tableRowOf(spec));
  return Object.assign((line: string) => {
    const row = parse(line);
    if (row !== null) onRow(row);
  }, { finish });
}

const NEWLINE = 0x0a;

/** UTF-8 bytes are decoded this much at a time, cut at a line end. */
export const TABLE_BYTE_CHUNK = 64 << 20;

function* utf8Chunks(bytes: Uint8Array, spec: TableSpec<string>, chunk: number): Generator<string> {
  const decoder = new TextDecoder();
  for (let start = 0; start < bytes.length;) {
    let end = Math.min(start + chunk, bytes.length);
    if (end < bytes.length) {
      end = bytes.lastIndexOf(NEWLINE, end - 1) + 1;
      if (end <= start) throw new Error(`${spec.file}: a line runs past ${chunk} bytes. ${spec.hint}`);
    }
    yield decoder.decode(bytes.subarray(start, end));
    start = end;
  }
}

/** Every data row, walked rather than split. README.md#reading-a-table. */
export function readTable<C extends string>(
  spec: TableSpec<C>,
  input: string | Uint8Array,
  chunk = TABLE_BYTE_CHUNK,
): Generator<TableRow<C>> {
  return walkTable(spec, input, chunk, tableRowOf(spec));
}

/** A declared table each reader takes its own columns from; the
 *  declaration owns the format (`csv`, `comments`). */
export type ColumnTable = <C extends string>(columns: readonly C[]) => Generator<TableRow<C>>;

export function columnTable(format: Omit<TableSpec<never>, 'columns'>, text: string): ColumnTable {
  return (columns) => readTable({ ...format, columns }, text);
}

/** Every data row's line as written, checked as `readTable` checks it but never split into cells. */
export function readTableLines<C extends string>(
  spec: TableSpec<C>,
  input: string | Uint8Array,
  chunk = TABLE_BYTE_CHUNK,
): Generator<string> {
  return walkTable(spec, input, chunk, rawLineOf(spec));
}

function* walkTable<C extends string, R>(
  spec: TableSpec<C>,
  input: string | Uint8Array,
  chunk: number,
  rowOf: RowOf<C, R>,
): Generator<R> {
  const { parse, finish } = lineParser(spec, rowOf);
  const texts = typeof input === 'string' ? [input] : utf8Chunks(input, spec, chunk);
  for (const text of texts) {
    for (let start = 0; start < text.length;) {
      const end = text.indexOf('\n', start);
      if (end === -1 && spec.exact) throw new Error(`${spec.file}: missing final newline. ${spec.hint}`);
      const stop = end === -1 ? text.length : end;
      const line = text.slice(start, stop);
      const row = parse(!spec.exact && line.endsWith('\r') ? line.slice(0, -1) : line);
      if (row !== null) yield row;
      start = stop + 1;
    }
  }
  finish();
}
