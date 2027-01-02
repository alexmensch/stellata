// The lineage envelope every stage writes, its TSV line, and the one sort order over lines. See README.md#row-contract.

import { fold } from '../../util/counts/tally-pure';
import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';
import { readTable, readTableLines, type TableSpec } from '../../util/tsv/table-pure';
import type {
  CodeParams, DeclaresAllParams, StageCodes, StageCounts,
} from './reason-codes/reason-codes-pure';
import { declaredParams, type ParamDeclarations } from './reason-codes/code-params-pure';

export const LINEAGE_ROLES = ['outcome', 'refused'] as const;
export type LineageRole = (typeof LINEAGE_ROLES)[number];

export const LINEAGE_COLUMNS = ['stage', 'key', 'role', 'code', 'params', 'evidence'] as const;

export type LineageParams = Readonly<Record<string, string>>;

export interface LineageRow {
  readonly stage: string;
  /** The origin SourceRowRef's text form. */
  readonly key: string;
  readonly role: LineageRole;
  readonly code: string;
  /** `paramsText` of the stage's payload. */
  readonly params: string;
  /** SourceRowRef text forms, never the origin row itself. */
  readonly evidence: readonly string[];
}

declare const LINEAGE_LINE: unique symbol;

/** A row as its TSV line, made only by stageLineageLine or read from a stage file. */
export type LineageLine = string & { readonly [LINEAGE_LINE]: true };

const EVIDENCE_SEPARATOR = '|';

export function paramsText(params: LineageParams): string {
  return Object.keys(params).length === 0 ? '' : JSON.stringify(params);
}

export function paramsOf(row: LineageRow): LineageParams {
  return parseParams(row.params);
}

export function parseParams(text: string): LineageParams {
  return text === '' ? {} : JSON.parse(text) as LineageParams;
}

function isSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdfff;
}

/** Below U+D800 a UTF-16 unit is its own code point, so the engine's native unit order is UTF-8 order. */
const UNIT_ORDER_MAY_DIFFER = /[\uD800-\uFFFF]/;

/** UTF-8 byte order, which is code-point order: a surrogate unit stands for a
 *  code point above every BMP unit, though `<` would put U+E000–U+FFFF after it. */
export function compareUtf8(a: string, b: string): number {
  if (!UNIT_ORDER_MAY_DIFFER.test(a) && !UNIT_ORDER_MAY_DIFFER.test(b)) return compareCodeUnits(a, b);
  return compareCodePoints(a, b);
}

/** `items` sorted in place by `keyOf` in UTF-8 byte order; the native order whenever no key needs the slow one. */
export function sortUtf8<T>(items: T[], keyOf: (item: T) => string): T[] {
  if (items.every((item) => !UNIT_ORDER_MAY_DIFFER.test(keyOf(item)))) {
    return items.sort((x, y) => compareCodeUnits(keyOf(x), keyOf(y)));
  }
  return items.sort((x, y) => compareCodePoints(keyOf(x), keyOf(y)));
}

function compareCodePoints(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i);
    const y = b.charCodeAt(i);
    if (x === y) continue;
    if (isSurrogate(x) !== isSurrogate(y)) return isSurrogate(x) ? 1 : -1;
    return ascending(x, y);
  }
  return ascending(a.length, b.length);
}

/** See README.md#sourcerowref for why the control characters below tab are refused. */
export function encodeLineageLine(row: LineageRow): string {
  const cells = [row.stage, row.key, row.role, row.code, row.params, row.evidence.join(EVIDENCE_SEPARATOR)];
  for (const cell of cells) {
    if (/[\x00-\x08\t\n\r]/.test(cell)) {
      throw new Error(`lineage row ${row.key}: cell "${cell}" contains a TSV delimiter or a control character below tab`);
    }
  }
  for (const ref of row.evidence) {
    if (ref.includes(EVIDENCE_SEPARATOR)) throw new Error(`lineage row ${row.key}: evidence "${ref}" contains "|"`);
  }
  return cells.join('\t');
}

/** A row's evidence: each cited row once, never the origin row the key already names. */
export function evidenceTexts(key: string, refTexts: readonly string[]): string[] {
  return [...new Set(refTexts)].filter((t) => t !== key);
}

/** What `stageRow` needs of a stage's codes; a stage's StageCodes, or any subset of its branches. */
export interface RowCoder<B extends string> {
  readonly stage: string;
  code(branch: B): string;
  roleOf(code: string): LineageRole;
  declaredParams(code: string): ParamDeclarations | undefined;
}

/** The params a row of branch `B` of `C` carries: its code's declared type in a stage whose every live code declares its params, else any params. */
export type RowParams<C, B extends string> = DeclaresAllParams<C> extends true ? CodeParams<C, B> : LineageParams;

/** A row of `codes`' stage, its role its code's declared one, its params checked against and ordered by its code's declaration when it has one, and its evidence `evidenceTexts`': the one way a stage builds its rows. */
export function stageRow<B extends string, C extends RowCoder<B>>(
  codes: C, key: string, branch: B, params: RowParams<C, B>,
  evidence: readonly string[],
): LineageRow {
  const code = codes.code(branch);
  const declared = codes.declaredParams(code);
  const written = declared === undefined ? params : declaredParams(declared, params, () => `${code} (key ${key})`);
  return {
    stage: codes.stage, key, role: codes.roleOf(code), code, params: paramsText(written), evidence: evidenceTexts(key, evidence),
  };
}

/** A row's params read back as its code's declared type; throws for a row of another code. */
export function rowParamsAs<B extends string, C extends RowCoder<B>>(codes: C, row: LineageRow, branch: B): RowParams<C, B> {
  if (row.code !== codes.code(branch)) throw new Error(`${row.key}: ${row.code} read as ${branch}`);
  return paramsOf(row) as RowParams<C, B>;
}

/** The row's line, refused when the stage does not write it, does not declare its code, declares it an admission code, or declares it in another role. */
export function stageLineageLine(codes: StageCodes<string>, row: LineageRow): LineageLine {
  if (row.stage !== codes.stage) {
    throw new Error(`lineage: a row of stage ${row.stage} in the ${codes.stage} file (key ${row.key})`);
  }
  if (!codes.has(row.code)) {
    throw new Error(`lineage: ${row.code} is not a declared ${codes.stage} code (key ${row.key})`);
  }
  if (!codes.onRows(row.code)) {
    throw new Error(`lineage: ${row.code} is an admission code, which no row carries (key ${row.key})`);
  }
  assertDeclaredRole(codes, row.code, row.role, row.key);
  return encodeLineageLine(row) as LineageLine;
}

export function stageLines(codes: StageCodes<string>, rows: Iterable<LineageRow>): LineageLine[] {
  const lines: LineageLine[] = [];
  for (const row of rows) lines.push(stageLineageLine(codes, row));
  return lines;
}

function assertDeclaredRole(codes: StageCodes<string>, code: string, role: string, key: string): void {
  const declared = codes.roleOf(code);
  if (role !== declared) throw new Error(`lineage: ${code} is declared ${declared}, written ${role} (key ${key})`);
}

export function sortLineageLines(lines: readonly LineageLine[]): LineageLine[] {
  return sortUtf8([...lines], (line) => line);
}

export const ENCODE_BATCH = 100_000;

export function utf8Batch(lines: readonly string[]): Buffer {
  return Buffer.from(`${lines.join('\n')}\n`);
}

/** See storage/README.md. */
export function utf8Lines(header: string, lines: Iterable<string>, batch = ENCODE_BATCH): Uint8Array {
  const parts: Buffer[] = [utf8Batch([header])];
  let pending: string[] = [];
  const flush = (): void => {
    if (pending.length > 0) parts.push(utf8Batch(pending));
    pending = [];
  };
  for (const line of lines) {
    pending.push(line);
    if (pending.length === batch) flush();
  }
  flush();
  return Buffer.concat(parts);
}

/** `lines` arrive sorted: a stage sorts once, for its diff and its file both. */
export function stageLineageText(codes: StageCodes<string>, lines: readonly LineageLine[]): Uint8Array {
  const prefix = `${codes.stage}\t`;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith(prefix)) {
      throw new Error(`lineage: a line of another stage in the ${codes.stage} file (key ${lineageLineKey(lines[i])})`);
    }
    if (i > 0 && compareUtf8(lines[i - 1], lines[i]) > 0) {
      throw new Error(`lineage: the ${codes.stage} file is not in lineage order at key ${lineageLineKey(lines[i])}`);
    }
  }
  return utf8Lines(LINEAGE_COLUMNS.join('\t'), lines);
}

function lineCell(line: LineageLine, column: (typeof LINEAGE_COLUMNS)[number]): string {
  let start = 0;
  for (let i = LINEAGE_COLUMNS.indexOf(column); i > 0; i--) start = line.indexOf('\t', start) + 1;
  const end = line.indexOf('\t', start);
  return line.slice(start, end === -1 ? line.length : end);
}

export function lineageLineKey(line: LineageLine): string {
  return lineCell(line, 'key');
}

export function lineageLineCode(line: LineageLine): string {
  return lineCell(line, 'code');
}

export function lineageLineParams(line: LineageLine): string {
  return lineCell(line, 'params');
}

/** see README.md#counts-fold-from-lineage */
export function foldStageLines<B extends string, S extends string, L extends B>(
  codes: StageCodes<B, S, L>, lines: Iterable<LineageLine>,
): StageCounts<StageCodes<B, S, L>> {
  return fold(codes.live, lines, (line) => {
    const code = lineageLineCode(line);
    if (codes.has(code)) assertDeclaredRole(codes, code, lineCell(line, 'role'), lineageLineKey(line));
    return code;
  });
}

function rowOfCells(cells: readonly string[], where: string): LineageRow {
  const [stage, key, role, code, params, evidence] = cells;
  if (!(LINEAGE_ROLES as readonly string[]).includes(role)) {
    throw new Error(`${where}: role "${role}" is not one of ${LINEAGE_ROLES.join(', ')}`);
  }
  return {
    stage, key, role: role as LineageRole, code, params,
    evidence: evidence === '' ? [] : evidence.split(EVIDENCE_SEPARATOR),
  };
}

export function decodeLineageLine(line: LineageLine): LineageRow {
  return rowOfCells(line.split('\t'), `lineage line ${lineageLineKey(line)}`);
}

function lineageSpec(file: string): TableSpec<(typeof LINEAGE_COLUMNS)[number]> {
  return { file, columns: LINEAGE_COLUMNS, hint: 'Rebuild the stage that writes it.', exact: true };
}

export function* lineageLines(text: string | Uint8Array, file: string): Generator<LineageLine> {
  for (const line of readTableLines(lineageSpec(file), text)) yield line as LineageLine;
}

export function* lineageRows(text: string | Uint8Array, file: string): Generator<LineageRow> {
  for (const row of readTable(lineageSpec(file), text)) {
    yield rowOfCells(LINEAGE_COLUMNS.map((c) => row.raw(c)), `${file}:${row.line}`);
  }
}
