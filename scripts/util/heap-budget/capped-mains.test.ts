import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { STEPS } from '../../pipeline/step-table/steps';
import { REPO_ROOT } from '../paths';

/** Each way a step's `main` departs from `emitArtifacts(await stageChain(…))` and log lines: a value it binds, or no such call. */
function mainViolations(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const main = sf.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === 'main');
  if (main?.body === undefined) return [`${file}: no main`];
  const out = main.body.statements.filter(ts.isVariableStatement).map((s) => `${file}: main binds ${s.getText(sf).split('\n')[0]}`);
  const emits = main.body.statements.filter((s) => /^emitArtifacts\(await stageChain\(/.test(s.getText(sf)));
  return emits.length === 1 ? out : [...out, `${file}: main emits no single stageChain`];
}

describe('every step under the CI heap cap', () => {
  const capped = STEPS.steps.filter((s) => 'heap' in s && s.heap === 'ci-budget');

  it('runs its main as one stage chain, binding nothing (README.md#a-step-is-a-chain-of-stages)', () => {
    expect(capped.length).toBeGreaterThan(0);
    expect(capped.flatMap((s) => mainViolations(s.entry, readFileSync(resolve(REPO_ROOT, s.entry), 'utf8')))).toEqual([]);
  });

  it('catches a main that binds a hand-off, and one with no chain', () => {
    expect(mainViolations('probe.ts', 'export async function main() {\n  const a = load();\n  emitArtifacts(render(a));\n}')).toEqual([
      'probe.ts: main binds const a = load();', 'probe.ts: main emits no single stageChain',
    ]);
  });
});
