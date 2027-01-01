// See /tests/README.md#no-time-limits.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { gitFiles, presentFiles } from '../scripts/util/git-files';
import { REPO_ROOT } from '../scripts/util/paths';

const HOOKS = new Set(['beforeAll', 'beforeEach', 'afterAll', 'afterEach', 'onTestFinished', 'onTestFailed']);
const CASES = new Set(['it', 'test', 'describe', 'suite']);
/** `it.each(rows)` and its like return the function that takes the case. */
const BUILDERS = new Set(['each', 'for', 'skipIf', 'runIf', 'extend']);
const LIMIT_OPTIONS = new Set(['timeout', 'testTimeout', 'hookTimeout']);

function rootName(node: ts.Expression): string {
  if (ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) return rootName(node.expression);
  if (ts.isTaggedTemplateExpression(node)) return rootName(node.tag);
  return ts.isIdentifier(node) ? node.text : '';
}

const isBuilder = ({ expression }: ts.CallExpression): boolean =>
  ts.isPropertyAccessExpression(expression) && BUILDERS.has(expression.name.text);

const namesLimit = (node: ts.Node): boolean => ts.isObjectLiteralExpression(node)
  && node.properties.some((p) => p.name !== undefined && ts.isIdentifier(p.name) && LIMIT_OPTIONS.has(p.name.text));

function setsLimit(call: ts.CallExpression): boolean {
  const root = rootName(call.expression);
  const args = call.arguments;
  if (HOOKS.has(root)) return args.length > 1;
  if (root === 'vi') return ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'setConfig' && args.some(namesLimit);
  if (!CASES.has(root) || isBuilder(call)) return false;
  // (name, body) or (name, options, body): anything after the body is a limit.
  return args.some(namesLimit) || args.length > (args.length > 1 && ts.isObjectLiteralExpression(args[1]) ? 3 : 2);
}

function limitLines(text: string): number[] {
  const source = ts.createSourceFile('module.test.ts', text, ts.ScriptTarget.Latest, false);
  const lines: number[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && setsLimit(node)) lines.push(source.getLineAndCharacterOfPosition(node.getEnd()).line + 1);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return lines;
}

describe('time limits on tests', () => {
  it.each([
    'it("a", () => {}, 5_000)',
    'it("a", body, LIMIT_MS)',
    'it("a", { timeout: 5_000 }, () => {})',
    'describe("a", { timeout: 5_000 }, () => {})',
    'it.skipIf(x)("a", () => {}, 5_000)',
    'it.skipIf(x).each(rows)("a", () => {}, 5_000)',
    'it.each`a`("a", () => {}, 5_000)',
    'beforeAll(async () => {}, 5_000)',
    'vi.setConfig({ testTimeout: 5_000 })',
  ])('finds the one in %s', (text) => {
    expect(limitLines(text)).toEqual([1]);
  });

  it.each([
    'it("a", () => {})',
    'it("a", { retry: 1 }, () => {})',
    'it.each([[1, 2], [3, 4]])("a", () => {})',
    'beforeAll(() => {})',
    'await vi.waitUntil(() => done, { timeout: 5_000 })',
    'spawnSync("sh", [], { timeout: 5_000 })',
  ])('finds none in %s', (text) => {
    expect(limitLines(text)).toEqual([]);
  });

  it('are set by no test file: the stuck-run watchdog is the hang detector', () => {
    const files = presentFiles(REPO_ROOT, gitFiles(REPO_ROOT, ['*.test.ts']));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((file) => limitLines(readFileSync(resolve(REPO_ROOT, file), 'utf8')).map((line) => `${file}:${line}`));
    expect(offenders).toEqual([]);
  });
});
