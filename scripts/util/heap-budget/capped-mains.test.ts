import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { STEPS } from '../../pipeline/step-table/steps';
import { REPO_ROOT } from '../paths';

/** `call`'s one argument, when it is a call of `name`. */
function soleArgument(call: ts.Expression | undefined, name: string): ts.Expression | undefined {
  return call !== undefined && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === name ? call.arguments[0] : undefined;
}

/** Why a step's `main` may hold a value through its stages: it does anything before `emitArtifacts(await stageChain(…))`. */
function mainViolations(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const main = sf.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === 'main');
  const first = main?.body?.statements[0];
  if (first === undefined) return [`${file}: no main`];
  const emitted = ts.isExpressionStatement(first) ? soleArgument(first.expression, 'emitArtifacts') : undefined;
  const chained = emitted !== undefined && ts.isAwaitExpression(emitted) && soleArgument(emitted.expression, 'stageChain') !== undefined;
  return chained ? [] : [`${file}: main starts with ${first.getText(sf).split('\n')[0]}`];
}

describe('every step under the CI heap cap', () => {
  const capped = STEPS.steps.filter((s) => 'heap' in s && s.heap === 'ci-budget');

  it('starts its main with the stage chain, so nothing is held through it (README.md#a-step-is-a-chain-of-stages)', () => {
    expect(capped.length).toBeGreaterThan(0);
    expect(capped.flatMap((s) => mainViolations(s.entry, readFileSync(resolve(REPO_ROOT, s.entry), 'utf8')))).toEqual([]);
  });

  it.each([
    ['a binding', 'const a = load();'],
    ['a binding inside a block', 'if (on) { const a = load(); }'],
    ['an assignment to a module variable', 'held = load();'],
    ['an emission of no chain', 'emitArtifacts(render(load()));'],
  ])('catches %s before the chain', (_, first) => {
    expect(mainViolations('probe.ts', `export async function main() {\n  ${first}\n  emitArtifacts(await stageChain(load, render));\n}`))
      .toEqual([`probe.ts: main starts with ${first}`]);
  });
});
