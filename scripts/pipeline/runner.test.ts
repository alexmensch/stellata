import { execFileSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fileHashes, type FileHashes } from '../util/build-stamp';
import { escapeRegExp } from '../util/escape-regexp';
import { CI_HEAP_LIMIT_MIB, HEAP_BUDGET_MIB } from '../util/heap-budget/heap-budget-pure';
import { entryMetafile } from '../util/import-closure';
import { REPO_ROOT } from '../util/paths';
import { stampedInputMap } from '../util/step-input-hashes';
import { pullQueryHash, requestHash, type OwedPull } from './freshness';
import {
  importTimeProblems, loadTable, TABLE_LOAD_BUILTINS, WALKABLE, walkOutputsModules, type Loaded,
} from './step-table/load-table';
import { buildFiles } from './build-files';
import { LOCKS_LOST } from './locks/locks';
import { pipelineTree } from './pipeline-tree';
import { runSteps, type RunOptions, type Verdict } from './runner';
import type { RerunAfter, StepEntry, StepTable } from './step-table/step-table-pure';

const hooks = vi.hoisted(() => ({ afterHashing: (): void => {}, afterJudging: (): void => {} }));
vi.mock(import('./freshness'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    buildFreshness: (...args) => {
      const judged = actual.buildFreshness(...args);
      hooks.afterJudging();
      return judged;
    },
  };
});
vi.mock(import('../util/build-stamp'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    stampOf: (...args) => {
      const stamp = actual.stampOf(...args);
      hooks.afterHashing();
      return stamp;
    },
  };
});

let root: string;
let logDir: string;
let reads: Map<string, string[]>;
const EMIT_ARTIFACTS = join(REPO_ROOT, 'scripts/util/emit-artifacts');

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'runner-')));
  mkdirSync(join(root, 'steps'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  logDir = mkdtempSync(join(tmpdir(), 'runner-log-'));
  reads = new Map();
  hooks.afterHashing = () => {};
  hooks.afterJudging = () => {};
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(logDir, { recursive: true, force: true });
});

const at = (name: string): string => join(root, name);
const write = (name: string, text: string): void => {
  mkdirSync(join(at(name), '..'), { recursive: true });
  writeFileSync(at(name), text);
};
const read = (name: string): string => readFileSync(at(name), 'utf8');
const commit = (...names: string[]): void => {
  execFileSync('git', ['add', '--', ...names], { cwd: root });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--no-gpg-sign', '-m', 'c'], { cwd: root });
};
const killLockHolder = (): void => { execFileSync('pkill', ['-f', pipelineTree(root).locks]); };
const log = (): string => join(logDir, 'log');
const builds = (): string[] => (existsSync(log()) ? readFileSync(log(), 'utf8').trim().split('\n') : []);

/** A TypeScript step that concatenates its inputs into its one output. */
function tsStep(name: string, out: string, inputs: string[] = [], sleepMs = 0): StepEntry {
  const entry = `steps/${name}.ts`;
  write(entry, `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
export function main(): void {
  if (existsSync(${JSON.stringify(at(`fail-${name}`))})) process.exit(3);
  const body = ${JSON.stringify(inputs.map(at))}.map((p) => readFileSync(p, 'utf8')).join('+');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${sleepMs});
  writeFileSync(${JSON.stringify(at(out))}, ${JSON.stringify(name)} + '(' + body + ')' + (process.env.UPDATE_SNAPSHOTS ?? ''));
  appendFileSync(${JSON.stringify(log())}, (process.env.PIPELINE_STEP ?? '(unnamed)') + '\\n');
}
`);
  write(`steps/${name}-outputs.ts`, `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at(out))} });
`);
  reads.set(at(entry), inputs.map(at));
  return { name, kind: 'build', language: 'ts', entry: at(entry), outputs: { module: at(`steps/${name}-outputs.ts`), name: 'OUT' } };
}

/** A Python pull whose query is the text of query-<name>.txt. */
function pullStep(name: string, out: string, request: string, queryText = 'SELECT *', reads: string[] = []): StepEntry {
  write(`query-${name}.txt`, queryText);
  write(`steps/${name}.py`, `
import json, sys
from pathlib import Path
if sys.argv[1:] == ["--describe"]:
    print(json.dumps({"query": Path(${JSON.stringify(at(`query-${name}.txt`))}).read_text(), "services": ["esa", "ari"]}))
`);
  write(out, 'pulled');
  writeManualStamp(name, out, [request, ...reads], queryText);
  return { name, kind: 'pull', inputs: [], language: 'python', entry: at(`steps/${name}.py`), outputs: [at(out)] };
}

function writeManualStamp(name: string, out: string, reads: string[], queryText: string): void {
  write(relative(root, pipelineTree(root).manualStamp(name)), JSON.stringify({
    inputs: fileHashes(reads.map(at), root),
    outputs: fileHashes([at(out)], root),
    query: pullQueryHash({ query: queryText }),
  }));
}

/** A Python pull that reads `manifest` only to derive its request: its distinct lines. */
function derivedPullStep(name: string, out: string, manifest: string, owable?: true): StepEntry {
  write(`steps/${name}.py`, `
import json, sys
from pathlib import Path
if sys.argv[1:] == ["--describe"]:
    lines = sorted({l for l in Path(${JSON.stringify(at(manifest))}).read_text().splitlines() if l})
    print(json.dumps({"query": "SELECT *", "services": ["esa"], "request": lines}))
`);
  write(out, 'pulled');
  return { name, kind: 'pull', inputs: [], owable, language: 'python', entry: at(`steps/${name}.py`), outputs: [at(out)] };
}

function writeDerivedStamp(name: string, out: string, manifest: string, request: string[], owed?: OwedPull): void {
  write(relative(root, pipelineTree(root).manualStamp(name)), JSON.stringify({
    inputs: {},
    outputs: fileHashes([at(out)], root),
    query: pullQueryHash({ query: 'SELECT *' }),
    request: requestHash(request),
    requestFrom: [manifest],
    owed,
  }));
}

async function load(steps: StepEntry[], registryFiles: string[] = []): Promise<Loaded> {
  const table: StepTable = { steps, registryFiles };
  return loadTable(table, { root, deriveInputs: async (entry) => reads.get(entry) ?? [] });
}

type Flags = Partial<Pick<RunOptions, 'force' | 'updateSnapshots' | 'verifyCommitted'>>;

async function run(steps: StepEntry[], targets: string[], flags: Flags = {}) {
  const loaded = await load(steps);
  if (loaded.kind !== 'loaded') throw new Error(loaded.problems.join('; '));
  const lines: string[] = [];
  const result = await runSteps(loaded, {
    root,
    targets,
    force: flags.force ?? false,
    updateSnapshots: flags.updateSnapshots ?? false,
    verifyCommitted: flags.verifyCommitted ?? false,
    deriveInputs: async (entry) => [entry],
    log: (l) => lines.push(l),
  });
  return { ...result, lines, kinds: Object.fromEntries([...result.verdicts].map(([n, v]) => [n, v.kind])) };
}

describe('runSteps — build steps', () => {
  it('builds in derived order, then finds every step fresh', async () => {
    write('a.in', 'x');
    const steps = [tsStep('b', 'b.out', ['a.out']), tsStep('a', 'a.out', ['a.in'])];
    const first = await run(steps, ['b']);
    expect(first.kinds).toEqual({ a: 'built', b: 'built' });
    expect(builds()).toEqual(['a', 'b']);
    expect(read('b.out')).toBe('b(a(x))');
    const second = await run(steps, ['b']);
    expect(second.kinds).toEqual({ a: 'fresh', b: 'fresh' });
    expect(second.status).toBe(0);
  });

  it('rebuilds a step whose input changed, and its reader once the output moved', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out'])];
    await run(steps, ['b']);
    write('a.in', 'y');
    expect((await run(steps, ['b'])).kinds).toEqual({ a: 'built', b: 'built' });
    expect(read('b.out')).toBe('b(a(y))');
  });

  it('leaves a TypeScript step fresh across comment edits to a module it imports, and rebuilds on a token edit', async () => {
    const step = tsStep('a', 'a.out');
    write('steps/helper.ts', 'export const VALUE = 1;\n');
    write('steps/a.ts', `import { VALUE } from './helper';\n${read('steps/a.ts')}\nvoid VALUE;\n`);
    reads.set(step.entry, [step.entry, at('steps/helper.ts')]);
    await run([step], ['a']);
    write('steps/helper.ts', '/** The value. */\nexport const VALUE = 1; // fixed\n');
    write('steps/a.ts', `// Entry.\n${read('steps/a.ts')}`);
    expect((await run([step], ['a'])).kinds).toEqual({ a: 'fresh' });
    write('steps/helper.ts', 'export const VALUE = 2;\n');
    expect((await run([step], ['a'])).kinds).toEqual({ a: 'built' });
  });

  it('rebuilds a step whose output was rewritten by something else', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in'])];
    await run(steps, ['a']);
    write('a.out', 'clobbered');
    expect((await run(steps, ['a'])).kinds).toEqual({ a: 'built' });
  });

  it('stamps a stamped family\'s members and leaves an unstamped family\'s out', async () => {
    write('steps/f.ts', `
import { mkdirSync, writeFileSync } from 'node:fs';
export function main(): void {
  for (const d of ['pub', 'base']) mkdirSync(${JSON.stringify(root)} + '/' + d, { recursive: true });
  writeFileSync(${JSON.stringify(at('f.out'))}, 'f');
  writeFileSync(${JSON.stringify(at('pub/chunk-0'))}, 'c');
  writeFileSync(${JSON.stringify(at('base/prev'))}, 'p');
}
`);
    write('steps/f-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at('f.out'))} }, [
  { dir: ${JSON.stringify(at('pub'))}, member: /^chunk-\\d+$/, stamped: true },
  { dir: ${JSON.stringify(at('base'))}, member: /^prev$/, stamped: false },
]);
`);
    const steps: StepEntry[] = [{ name: 'f', kind: 'build', language: 'ts', entry: at('steps/f.ts'), outputs: { module: at('steps/f-outputs.ts'), name: 'OUT' } }];
    await run(steps, ['f']);
    rmSync(at('base/prev'));
    expect((await run(steps, ['f'])).kinds).toEqual({ f: 'fresh' });
    rmSync(at('pub/chunk-0'));
    expect((await run(steps, ['f'])).kinds).toEqual({ f: 'built' });
  });

  it('--force reaches every selected build step', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out'])];
    await run(steps, ['b']);
    expect((await run(steps, ['b'], { force: true })).kinds).toEqual({ a: 'built', b: 'built' });
    expect(builds()).toEqual(['a', 'b', 'a', 'b']);
  });

  it('names each step it runs in PIPELINE_STEP', async () => {
    write('a.in', 'x');
    await run([tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out'])], ['b']);
    expect(builds()).toEqual(['a', 'b']);
  });

  it('starts a ci-budget step with its old-space limit at the CI heap budget, and leaves another step uncapped', async () => {
    const limitStep = (name: string): StepEntry => {
      const step = tsStep(name, `${name}.out`);
      write(`steps/${name}.ts`, `
import { writeFileSync } from 'node:fs';
import { getHeapStatistics } from 'node:v8';
export function main(): void {
  writeFileSync(${JSON.stringify(at(`${name}.out`))}, String(getHeapStatistics().heap_size_limit / 2 ** 20));
}
`);
      return step;
    };
    const capped = { ...limitStep('capped'), heap: 'ci-budget' } as const;
    await run([capped, limitStep('free')], ['capped', 'free']);
    const cappedMib = Number(read('capped.out'));
    expect(cappedMib).toBeGreaterThanOrEqual(HEAP_BUDGET_MIB);
    expect(cappedMib).toBeLessThan(CI_HEAP_LIMIT_MIB);
    const inheritedMib = Number(execFileSync(
      process.execPath, ['-p', 'require("node:v8").getHeapStatistics().heap_size_limit / 2 ** 20'], { encoding: 'utf8' },
    ));
    expect(Number(read('free.out'))).toBe(inheritedMib);
  });

  it('runs a TypeScript step under the runner\'s own Node, the one its Node-major check reads', async () => {
    const step = tsStep('a', 'a.out');
    write('steps/a.ts', `
import { writeFileSync } from 'node:fs';
export function main(): void {
  writeFileSync(${JSON.stringify(at('a.out'))}, process.execPath);
}
`);
    await run([step], ['a']);
    expect(read('a.out')).toBe(process.execPath);
  });

  it('hands a TypeScript step the input hashes its stamp records, and removes the file once it exits', async () => {
    write('a.in', 'x');
    const step = tsStep('a', 'a.out', ['a.in']);
    write('steps/a.ts', `
import { writeFileSync } from 'node:fs';
import { stepInputHashes, STEP_INPUTS_ENV } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/step-input-hashes'))};
export function main(): void {
  writeFileSync(${JSON.stringify(at('a.out'))}, JSON.stringify({ handed: stepInputHashes(), file: process.env[STEP_INPUTS_ENV] }));
}
`);
    expect((await run([step], ['a'])).kinds).toEqual({ a: 'built' });
    const { handed, file } = JSON.parse(read('a.out')) as { handed: unknown; file: string };
    const stamp = JSON.parse(readFileSync(pipelineTree(root).buildStamp('a'), 'utf8')) as { inputs: unknown };
    expect(handed).toEqual(stamp.inputs);
    expect(handed).toEqual(fileHashes([at('a.in')], root));
    expect(file).toBe(pipelineTree(root).handedInputs('a'));
    expect(existsSync(file)).toBe(false);
  });

  it('stamps a step that rewrites an input with the handed map, that input re-hashed after the run', async () => {
    write('a.in', 'x');
    const step = tsStep('a', 'a.out', ['a.in']);
    write('steps/a.ts', `
import { writeFileSync } from 'node:fs';
import { stepInputHashes } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/step-input-hashes'))};
export function main(): void {
  writeFileSync(${JSON.stringify(at('a.handed'))}, JSON.stringify(stepInputHashes()));
  writeFileSync(${JSON.stringify(at('a.in'))}, 'rewritten');
  writeFileSync(${JSON.stringify(at('a.out'))}, 'out');
}
`);
    write('steps/a-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at('a.out'))}, rewritten: ${JSON.stringify(at('a.in'))} });
`);
    const preRun = fileHashes([at('a.in')], root);
    expect((await run([step], ['a'])).kinds).toEqual({ a: 'built' });
    const handed = JSON.parse(read('a.handed')) as FileHashes;
    const stamp = JSON.parse(readFileSync(pipelineTree(root).buildStamp('a'), 'utf8')) as { inputs: unknown };
    expect(handed).toEqual(preRun);
    expect(stamp.inputs).toEqual(stampedInputMap(handed, fileHashes([at('a.in')], root)));
    expect(stamp.inputs).not.toEqual(handed);
  });

  it('--update-snapshots reruns a fresh named target, but not the fresh steps upstream of it', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out'])];
    await run(steps, ['b']);
    expect((await run(steps, ['b'], { updateSnapshots: true })).kinds).toEqual({ a: 'fresh', b: 'built' });
    expect(read('b.out')).toBe('b(a(x))1');
  });

  it('--update-snapshots sets UPDATE_SNAPSHOTS for each step it runs', async () => {
    write('a.in', 'x');
    await run([tsStep('a', 'a.out', ['a.in'])], ['a'], { force: true, updateSnapshots: true });
    expect(read('a.out')).toBe('a(x)1');
  });

  it('fails a build whose lock holder died, and leaves no stamp to read as fresh', async () => {
    write('a.in', 'x');
    const step = tsStep('a', 'a.out', ['a.in']);
    const source = read('steps/a.ts');
    write('steps/a.ts', `import { execFileSync } from 'node:child_process';\n${source.replace(/\}\n$/, `  execFileSync('pkill', ['-f', ${JSON.stringify(pipelineTree(root).locks)}]);\n}\n`)}`);
    const { verdicts, status } = await run([step], ['a']);
    expect(read('a.out')).toBe('a(x)');
    expect(verdicts.get('a')).toEqual(LOCKS_LOST);
    expect(status).toBe(1);
    expect(existsSync(pipelineTree(root).buildStamp('a'))).toBe(false);
    write('steps/a.ts', source);
    expect((await run([step], ['a'])).kinds).toEqual({ a: 'built' });
  });

  it('leaves no stamp when the lock holder dies while the outputs are hashed', async () => {
    write('a.in', 'x');
    hooks.afterHashing = killLockHolder;
    const { verdicts } = await run([tsStep('a', 'a.out', ['a.in'])], ['a']);
    expect(verdicts.get('a')).toEqual(LOCKS_LOST);
    expect(existsSync(pipelineTree(root).buildStamp('a'))).toBe(false);
  });

  it('fails a fresh build whose lock holder died while it was judged', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in'])];
    await run(steps, ['a']);
    hooks.afterJudging = killLockHolder;
    expect((await run(steps, ['a'])).verdicts.get('a')).toEqual(LOCKS_LOST);
    expect(builds()).toEqual(['a']);
  });

  it('skips the readers of a failed step and still builds unrelated steps', async () => {
    write('a.in', 'x');
    write('fail-a', '');
    const steps = [tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out']), tsStep('c', 'c.out')];
    const result = await run(steps, ['b', 'c']);
    expect(result.kinds).toEqual({ a: 'failed', b: 'skipped', c: 'built' });
    expect(result.verdicts.get('b')).toEqual({ kind: 'skipped', behind: 'a' } satisfies Verdict);
    expect(result.status).toBe(1);
  });

  it('serialises two concurrent runs of one step, and the second finds it fresh', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in'], 800)];
    const [one, two] = await Promise.all([run(steps, ['a']), run(steps, ['a'])]);
    expect([one.kinds.a, two.kinds.a].sort()).toEqual(['built', 'fresh']);
    expect(builds()).toEqual(['a']);
  });
});

describe('runSteps — --verify-committed', () => {
  it('passes a build whose committed outputs come out unchanged, fresh or rebuilt', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out'])];
    await run(steps, ['b']);
    commit('a.out');
    expect((await run(steps, ['b'], { verifyCommitted: true })).status).toBe(0);
    const forced = await run(steps, ['b'], { verifyCommitted: true, force: true });
    expect(forced.kinds).toEqual({ a: 'built', b: 'built' });
    expect(forced.status).toBe(0);
  });

  it('fails a step whose committed output its build moved, naming the file and the command, and skips its readers', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in']), tsStep('b', 'b.out', ['a.out']), tsStep('c', 'c.out')];
    await run(steps, ['b', 'c']);
    commit('a.out');
    write('a.in', 'y');
    const result = await run(steps, ['b', 'c'], { verifyCommitted: true });
    expect(result.kinds).toEqual({ a: 'failed', b: 'skipped', c: 'fresh' });
    expect(result.verdicts.get('a')).toEqual({
      kind: 'failed',
      reason: 'its committed outputs differ from this build (a.out): run pnpm run a and commit them',
    } satisfies Verdict);
    expect(result.status).toBe(1);
  });

  it('rebuilds a fresh step whose committed output was edited by hand, then fails it', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in'])];
    await run(steps, ['a']);
    write('a.out', 'edited');
    commit('a.out');
    const result = await run(steps, ['a'], { verifyCommitted: true });
    expect(result.kinds).toEqual({ a: 'failed' });
    expect(read('a.out')).toBe('a(x)');
  });

  it('ignores a moved output git does not track', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in'])];
    await run(steps, ['a']);
    write('a.in', 'y');
    expect((await run(steps, ['a'], { verifyCommitted: true })).kinds).toEqual({ a: 'built' });
  });

  it('fails a fresh step whose working copy was built past its committed output', async () => {
    write('a.in', 'x');
    const steps = [tsStep('a', 'a.out', ['a.in'])];
    await run(steps, ['a']);
    commit('a.out');
    write('a.in', 'y');
    await run(steps, ['a']);
    const result = await run(steps, ['a'], { verifyCommitted: true });
    expect(builds()).toEqual(['a', 'a']);
    expect(result.kinds).toEqual({ a: 'failed' });
  });

  it('checks a family\'s tracked members and ignores a tracked file in its folder that is no member', async () => {
    write('f.in', 'x');
    write('steps/f.ts', `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
export function main(): void {
  mkdirSync(${JSON.stringify(at('fam'))}, { recursive: true });
  writeFileSync(${JSON.stringify(at('fam/m-0'))}, readFileSync(${JSON.stringify(at('f.in'))}, 'utf8'));
}
`);
    write('steps/f-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({}, [{ dir: ${JSON.stringify(at('fam'))}, member: /^m-\\d+$/, stamped: true }]);
`);
    reads.set(at('steps/f.ts'), [at('f.in')]);
    const steps: StepEntry[] = [{ name: 'f', kind: 'build', language: 'ts', entry: at('steps/f.ts'), outputs: { module: at('steps/f-outputs.ts'), name: 'OUT' } }];
    await run(steps, ['f']);
    write('fam/notes.txt', 'committed');
    commit('fam/m-0', 'fam/notes.txt');
    write('fam/notes.txt', 'edited');
    expect((await run(steps, ['f'], { verifyCommitted: true })).kinds).toEqual({ f: 'fresh' });
    write('f.in', 'y');
    expect((await run(steps, ['f'], { verifyCommitted: true })).verdicts.get('f')).toEqual({
      kind: 'failed',
      reason: 'its committed outputs differ from this build (fam/m-0): run pnpm run f and commit them',
    } satisfies Verdict);
  });
});

describe('buildFiles', () => {
  it('lists each build step\'s outputs, family members and stamp on disk, and nothing else', async () => {
    write('f.in', 'x');
    write('steps/f.ts', `
import { mkdirSync, writeFileSync } from 'node:fs';
export function main(): void {
  mkdirSync(${JSON.stringify(at('fam'))}, { recursive: true });
  writeFileSync(${JSON.stringify(at('f.out'))}, 'f');
  writeFileSync(${JSON.stringify(at('fam/m-0'))}, 'm');
}
`);
    write('steps/f-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at('f.out'))} }, [
  { dir: ${JSON.stringify(at('fam'))}, member: /^m-\\d+$/, stamped: false },
]);
`);
    const f: StepEntry = { name: 'f', kind: 'build', language: 'ts', entry: at('steps/f.ts'), outputs: { module: at('steps/f-outputs.ts'), name: 'OUT' } };
    const steps = [f, tsStep('unbuilt', 'unbuilt.out'), pullStep('p', 'p.out', 'f.in')];
    await run([f], ['f']);
    write('fam/orphan', 'left behind');
    write('orphan.out', 'left behind');
    const loaded = await load(steps);
    if (loaded.kind !== 'loaded') throw new Error(loaded.problems.join('; '));
    expect(buildFiles(loaded.steps.values(), pipelineTree(root))).toEqual([
      relative(root, pipelineTree(root).buildStamp('f')), 'f.out', 'fam/m-0',
    ].sort());
  });
});

describe('runSteps — manual steps', () => {
  it('stops a pull\'s reader when its request changed, names the refresh, and builds an unrelated step', async () => {
    write('req.tsv', 'r1');
    const steps = [pullStep('astro', 'astro.tsv', 'req.tsv'), tsStep('reader', 'reader.out', ['astro.tsv']), tsStep('other', 'other.out')];
    expect((await run(steps, ['reader', 'other'])).kinds).toEqual({ astro: 'fresh', reader: 'built', other: 'built' });
    write('req.tsv', 'r2');
    const result = await run(steps, ['reader', 'other']);
    expect(result.kinds).toEqual({ astro: 'stale', reader: 'skipped', other: 'fresh' });
    expect(result.lines).toContain('✗ astro stale (req.tsv): run pnpm run astro');
    expect(result.status).toBe(1);
  });

  it('judges a pull against the request this run rebuilt', async () => {
    write('ids.tsv', 'i1');
    write('req.tsv', 'request(i1)');
    const steps = [tsStep('request', 'req.tsv', ['ids.tsv']), pullStep('astro', 'astro.tsv', 'req.tsv'), tsStep('reader', 'reader.out', ['astro.tsv'])];
    await run(steps, ['reader']);
    writeManualStamp('astro', 'astro.tsv', ['req.tsv'], 'SELECT *');
    expect((await run(steps, ['reader'])).kinds).toEqual({ request: 'fresh', astro: 'fresh', reader: 'fresh' });
    write('ids.tsv', 'i2');
    expect((await run(steps, ['reader'])).kinds).toEqual({ request: 'built', astro: 'stale', reader: 'skipped' });
  });

  it('stales a pull whose query changed, though no input did', async () => {
    write('req.tsv', 'r1');
    const steps = [pullStep('astro', 'astro.tsv', 'req.tsv')];
    write('query-astro.txt', 'SELECT ra, dec');
    expect((await run(steps, ['astro'])).verdicts.get('astro')).toMatchObject({ kind: 'stale', changed: [{ kind: 'query' }] });
  });

  it('counts a file read only to derive the request through the request, and orders the pull after its writer', async () => {
    write('ids.in', 'b\na');
    const steps = [
      derivedPullStep('sptype', 'sptype.tsv', 'manifest.txt'),
      tsStep('membership', 'manifest.txt', ['ids.in']),
    ];
    writeDerivedStamp('sptype', 'sptype.tsv', 'manifest.txt', ['a', 'b', 'membership(b']);
    const first = await run(steps, ['sptype']);
    expect([...first.verdicts.keys()]).toEqual(['membership', 'sptype']);
    expect(first.kinds).toEqual({ membership: 'built', sptype: 'stale' });
    writeDerivedStamp('sptype', 'sptype.tsv', 'manifest.txt', ['a)', 'membership(b']);
    expect((await run(steps, ['sptype'])).kinds).toEqual({ membership: 'fresh', sptype: 'fresh' });
    write('ids.in', 'b\na)\na');
    expect((await run(steps, ['sptype'])).kinds).toEqual({ membership: 'built', sptype: 'fresh' });
    write('ids.in', 'b\nc');
    expect((await run(steps, ['sptype'])).verdicts.get('sptype')).toMatchObject({ kind: 'stale', changed: [{ kind: 'request' }] });
  });

  it('builds an owed pull\'s reader and names the bead, until the request moves past the accepted one', async () => {
    write('manifest.txt', 'a\nb');
    const steps = [derivedPullStep('sptype', 'sptype.tsv', 'manifest.txt', true), tsStep('reader', 'reader.out', ['sptype.tsv'])];
    writeDerivedStamp('sptype', 'sptype.tsv', 'manifest.txt', ['a'], { request: requestHash(['a', 'b']), bead: 'x-1' });
    const owed = await run(steps, ['reader']);
    expect(owed.kinds).toEqual({ sptype: 'owed', reader: 'built' });
    expect(owed.status).toBe(0);
    expect(owed.lines).toContain('! sptype owed: built on its last answers, though its request has moved since; re-pull owed in x-1');
    write('manifest.txt', 'a\nb\nc');
    const moved = await run(steps, ['reader']);
    expect(moved.kinds).toEqual({ sptype: 'stale', reader: 'skipped' });
    expect(moved.status).toBe(1);
  });

  it('stales an owed pull whose answering service left its list', async () => {
    write('manifest.txt', 'a\nb');
    const steps = [derivedPullStep('sptype', 'sptype.tsv', 'manifest.txt', true)];
    writeDerivedStamp('sptype', 'sptype.tsv', 'manifest.txt', ['a'], { request: requestHash(['a', 'b']), bead: 'x-1' });
    const stampFile = pipelineTree(root).manualStamp('sptype');
    writeFileSync(stampFile, JSON.stringify({ ...JSON.parse(readFileSync(stampFile, 'utf8')), answeredBy: ['ari'] }));
    expect((await run(steps, ['sptype'])).verdicts.get('sptype')).toEqual({ kind: 'stale', changed: [{ kind: 'service', name: 'ari' }] });
  });

  it('stales a pull the table does not mark owable, whatever its record says is owed', async () => {
    write('manifest.txt', 'a\nb');
    const steps = [derivedPullStep('astro', 'astro.tsv', 'manifest.txt')];
    writeDerivedStamp('astro', 'astro.tsv', 'manifest.txt', ['a'], { request: requestHash(['a', 'b']), bead: 'x-1' });
    expect((await run(steps, ['astro'])).verdicts.get('astro')).toEqual({ kind: 'stale', changed: [{ kind: 'request' }] });
  });

  it('stales a pull only when a service that answered it leaves its list, not when one is added or moved', async () => {
    write('req.tsv', 'r1');
    const steps = [pullStep('astro', 'astro.tsv', 'req.tsv')];
    const stampFile = pipelineTree(root).manualStamp('astro');
    writeFileSync(stampFile, JSON.stringify({ ...JSON.parse(readFileSync(stampFile, 'utf8')), answeredBy: ['ari'], release: 'DR3' }));
    const script = readFileSync(at('steps/astro.py'), 'utf8');
    const verdictUnder = async (services: string[]) => {
      write('steps/astro.py', script.replace('["esa", "ari"]', JSON.stringify(services)));
      return run(steps, ['astro']);
    };
    expect((await verdictUnder(['esa', 'ari'])).kinds).toEqual({ astro: 'fresh' });
    expect((await verdictUnder(['ari', 'cds', 'esa'])).kinds).toEqual({ astro: 'fresh' });
    expect((await verdictUnder(['ari'])).kinds).toEqual({ astro: 'fresh' });
    const delisted = await verdictUnder(['esa']);
    expect(delisted.verdicts.get('astro')).toEqual({ kind: 'stale', changed: [{ kind: 'service', name: 'ari' }] });
    expect(delisted.lines).toContain('✗ astro stale (answered by ari, no longer one of its services): run pnpm run astro');
  });

  it('stales a describing bake only when the projection of the file it reads moves', async () => {
    write('steps/bake.py', `
import json, sys
from pathlib import Path
if sys.argv[1:] == ["--describe"]:
    shape = json.loads(Path(${JSON.stringify(at('clouds.json'))}).read_text())["shape"]
    print(json.dumps({"request": [shape], "requestFrom": ["clouds.json"]}))
`);
    write('surfaces.bin', 'baked');
    write('clouds.json', '{"shape": "ellipse", "sid": 1}');
    const step: StepEntry = { name: 'bake', kind: 'bake', describes: true, language: 'python', entry: at('steps/bake.py'), outputs: [at('surfaces.bin')] };
    write(relative(root, pipelineTree(root).manualStamp('bake')), JSON.stringify({
      inputs: {}, outputs: fileHashes([at('surfaces.bin')], root), request: requestHash(['ellipse']), requestFrom: ['clouds.json'],
    }));
    expect((await run([step], ['bake'])).kinds).toEqual({ bake: 'fresh' });
    write('clouds.json', '{"shape": "ellipse", "sid": 2}');
    expect((await run([step], ['bake'])).kinds).toEqual({ bake: 'fresh' });
    write('clouds.json', '{"shape": "torus", "sid": 2}');
    expect((await run([step], ['bake'])).verdicts.get('bake')).toEqual({ kind: 'stale', changed: [{ kind: 'request' }] });
  });

  it('orders a describing bake after the writer of the file it projects, and judges it against this run\'s rebuild', async () => {
    write('steps/bake.py', `
import json, sys
from pathlib import Path
if sys.argv[1:] == ["--describe"]:
    print(json.dumps({"request": [Path(${JSON.stringify(at('clouds.json'))}).read_text()], "requestFrom": ["clouds.json"]}))
`);
    write('surfaces.bin', 'baked');
    write('shape.in', 'ellipse');
    const bake: StepEntry = { name: 'bake', kind: 'bake', describes: true, language: 'python', entry: at('steps/bake.py'), outputs: [at('surfaces.bin')] };
    const steps = [bake, tsStep('clouds', 'clouds.json', ['shape.in'])];
    write(relative(root, pipelineTree(root).manualStamp('bake')), JSON.stringify({
      inputs: {}, outputs: fileHashes([at('surfaces.bin')], root), request: requestHash(['clouds(ellipse)']), requestFrom: ['clouds.json'],
    }));
    const first = await run(steps, ['bake']);
    expect([...first.verdicts.keys()]).toEqual(['clouds', 'bake']);
    expect(first.kinds).toEqual({ clouds: 'built', bake: 'fresh' });
    write('shape.in', 'torus');
    expect((await run(steps, ['bake'])).kinds).toEqual({ clouds: 'built', bake: 'stale' });
  });

  it('fails a manual step whose describe cannot run, and skips its readers', async () => {
    write('req.tsv', 'r1');
    const pull = pullStep('astro', 'astro.tsv', 'req.tsv');
    write('steps/astro.py', 'import sys\nsys.exit("the file it projects is missing")\n');
    const result = await run([pull, tsStep('reader', 'reader.out', ['astro.tsv'])], ['reader']);
    expect(result.kinds).toEqual({ astro: 'failed', reader: 'skipped' });
    expect(result.verdicts.get('astro')).toMatchObject({ kind: 'failed', reason: expect.stringContaining('the file it projects is missing') });
  });

  it('fails a manual step whose lock holder died while it was judged, and skips its readers', async () => {
    write('req.tsv', 'r1');
    const pull = pullStep('astro', 'astro.tsv', 'req.tsv');
    write('steps/astro.py', `import subprocess\nsubprocess.run(["pkill", "-f", ${JSON.stringify(pipelineTree(root).locks)}])\n${read('steps/astro.py')}`);
    const result = await run([pull, tsStep('reader', 'reader.out', ['astro.tsv'])], ['reader']);
    expect(result.kinds).toEqual({ astro: 'failed', reader: 'skipped' });
    expect(result.verdicts.get('astro')).toEqual(LOCKS_LOST);
  });

  it('lists a kept loop by the files it runs through', async () => {
    write('req.tsv', 'r');
    const steps = [tsStep('request', 'req.tsv', ['astro.tsv']), pullStep('astro', 'astro.tsv', 'req.tsv')];
    const { lines } = await run(steps, ['request']);
    expect(lines.filter((l) => l.startsWith('kept loop:'))).toEqual(['kept loop: astro → request through astro.tsv']);
  });

  it('never runs a manual step under --force', async () => {
    write('req.tsv', 'r1');
    const steps = [pullStep('astro', 'astro.tsv', 'req.tsv')];
    expect((await run(steps, ['astro'], { force: true })).kinds).toEqual({ astro: 'fresh' });
    expect(read('astro.tsv')).toBe('pulled');
  });
});

describe('runSteps — a stale bake', () => {
  /** A bake measuring the first word of `cat.out`, which `cat` builds from `cat.in`. */
  function measure(rerunAfter?: RerunAfter): StepEntry {
    write('steps/measure.ts', `
import { readFileSync, writeFileSync } from 'node:fs';
const word = (): string => readFileSync(${JSON.stringify(at('cat.out'))}, 'utf8').split(' ')[0];
export const describe = () => ({ request: [word()], requestFrom: ['cat.out'] });
export function main(): void {
  if (${JSON.stringify(at('fail-measure'))} === process.env.FAIL_MEASURE) process.exit(3);
  writeFileSync(${JSON.stringify(at('table.txt'))}, String(word().length));
}
`);
    write('steps/measure-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at('table.txt'))} });
`);
    return {
      name: 'measure', kind: 'bake', describes: true, rerunAfter, language: 'ts',
      entry: at('steps/measure.ts'), outputs: { module: at('steps/measure-outputs.ts'), name: 'OUT' },
    };
  }

  const TARGETS = ['measure', 'reader'];
  const MEASURE_RECORD = 'data/stamps/measure.json';
  const table = (rerunAfter?: RerunAfter): StepEntry[] => [
    measure(rerunAfter), tsStep('reader', 'reader.out', ['table.txt']), tsStep('cat', 'cat.out', ['cat.in']),
  ];
  const record = (): string => readFileSync(pipelineTree(root).manualStamp('measure'), 'utf8');

  beforeEach(async () => {
    write('cat.in', 'one x');
    commit('cat.in');
    await run(table(['cat.out']), TARGETS);
    commit('table.txt', MEASURE_RECORD);
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('runs one the table lets it run, after the build it projects and before its readers, and leaves its record fresh', async () => {
    write('cat.in', 'three x');
    const result = await run(table(['cat.out']), TARGETS);
    expect([...result.verdicts.keys()]).toEqual(['cat', 'measure', 'reader']);
    expect(result.kinds).toEqual({ cat: 'built', measure: 'rebaked', reader: 'built' });
    expect(result.status).toBe(0);
    expect(read('reader.out')).toBe('reader(9)');
    expect(result.lines.filter((l) => l.includes('measure'))).toEqual([
      '✓ measure re-recorded: table.txt moved; re-pin the tests and figures that read it, and commit it with its record',
    ]);
    expect((await run(table(['cat.out']), TARGETS)).kinds).toEqual({ cat: 'fresh', measure: 'fresh', reader: 'fresh' });
  });

  it('says the output is unchanged when only the record moved', async () => {
    write('cat.in', 'two x');
    const result = await run(table(['cat.out']), TARGETS);
    expect(result.kinds).toEqual({ cat: 'built', measure: 'rebaked', reader: 'fresh' });
    expect(result.lines).toContain('✓ measure re-recorded: table.txt unchanged; commit its record');
  });

  it('still says the output moved when a second run before the commit leaves it as the first did, staged or not', async () => {
    write('cat.in', 'three x');
    await run(table(['cat.out']), TARGETS);
    execFileSync('git', ['add', 'table.txt'], { cwd: root });
    write('cat.in', 'seven x');
    const result = await run(table(['cat.out']), TARGETS);
    expect(result.verdicts.get('measure')).toEqual({ kind: 'rebaked', moved: ['table.txt'] } satisfies Verdict);
  });

  it('still runs it after the build it projects when its record cannot be read', async () => {
    write(relative(root, pipelineTree(root).manualStamp('measure')), '<<<<<<< HEAD\n');
    write('cat.in', 'three x');
    const result = await run(table(['cat.out']), TARGETS);
    expect([...result.verdicts.keys()]).toEqual(['cat', 'measure', 'reader']);
    expect(result.kinds.measure).toBe('rebaked');
    expect(read('table.txt')).toBe('9');
  });

  it('stops on one the table does not let it run, and never runs it', async () => {
    const before = record();
    write('cat.in', 'three x');
    const result = await run(table(), TARGETS);
    expect(result.kinds).toEqual({ cat: 'built', measure: 'stale', reader: 'skipped' });
    expect(result.status).toBe(1);
    expect([read('table.txt'), record()]).toEqual(['7', before]);
  });

  it.each<[string, RerunAfter | undefined]>([['lets it run', ['cat.out']], ['does not', undefined]])(
    'under --verify-committed stops on one the table %s, and never runs it',
    async (_, rerunAfter) => {
      const before = record();
      write('cat.in', 'three x');
      const result = await run(table(rerunAfter), TARGETS, { verifyCommitted: true });
      expect(result.kinds).toEqual({ cat: 'built', measure: 'stale', reader: 'skipped' });
      expect(result.lines).toContain('✗ measure stale ((request)): run pnpm run measure');
      expect(result.status).toBe(1);
      expect([read('table.txt'), record()]).toEqual(['7', before]);
    },
  );

  it('under --verify-committed fails one a local run re-recorded and nobody committed, naming the record', async () => {
    write('cat.in', 'two x');
    await run(table(['cat.out']), TARGETS);
    expect((await run(table(['cat.out']), TARGETS, { verifyCommitted: true })).verdicts.get('measure')).toEqual({
      kind: 'failed',
      reason: `its committed outputs differ from this build (${MEASURE_RECORD}): run pnpm run measure and commit them`,
    } satisfies Verdict);
    commit(MEASURE_RECORD);
    expect((await run(table(['cat.out']), TARGETS, { verifyCommitted: true })).status).toBe(0);
  });

  it('fails one whose run fails, skips its readers, and leaves its record as it was', async () => {
    const before = record();
    write('cat.in', 'three x');
    vi.stubEnv('FAIL_MEASURE', at('fail-measure'));
    const result = await run(table(['cat.out']), TARGETS);
    expect(result.kinds).toEqual({ cat: 'built', measure: 'failed', reader: 'skipped' });
    expect(result.status).toBe(1);
    expect(record()).toBe(before);
  });
});

describe('loadTable', () => {
  const reachesBuildStamp = (): string => `outputs module ${relative(REPO_ROOT, at('steps/a-outputs.ts'))} reaches scripts/util/build-stamp.ts, beyond ${WALKABLE}`;

  it('rejects an outputs module that imports beyond emit-artifacts, paths and the boundary trees, before importing it', async () => {
    const step = tsStep('a', 'a.out');
    write('steps/a-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
import { fileHashes } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/build-stamp'))};
writeSideEffect();
export const OUT = declareOutputs({ out: fileHashes.name });
`);
    const loaded = await load([step]);
    expect(loaded).toEqual({ kind: 'rejected', problems: [reachesBuildStamp()] });
  });

  it.each(['paths-pure', 'more-outputs', 'table-tsv', 'table-source'])(
    'rejects an outputs module importing a clean %s.ts outside the boundary trees: a filename grants nothing',
    async (via) => {
      const step = tsStep('a', 'a.out');
      write(`steps/${via}.ts`, `export const NAME = 'a.out';\n`);
      write('steps/a-outputs.ts', `
import { resolve } from 'node:path';
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
import { NAME } from './${via}';
export const OUT = declareOutputs({ out: resolve(${JSON.stringify(at('.'))}, NAME) });
`);
      expect(await load([step])).toEqual({
        kind: 'rejected',
        problems: [`outputs module ${relative(REPO_ROOT, at('steps/a-outputs.ts'))} reaches ${relative(REPO_ROOT, at(`steps/${via}.ts`))}, beyond ${WALKABLE}`],
      });
    },
  );

  it.each(['node:fs', 'fs', 'node:child_process', 'esbuild'])(
    'rejects an outputs module importing %s, which could act at import time',
    async (spec) => {
      const step = tsStep('a', 'a.out');
      write('steps/a-outputs.ts', `
import * as reach from ${JSON.stringify(spec)};
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at('a.out'))} });
export const keep = reach;
`);
      expect(await load([step])).toEqual({
        kind: 'rejected',
        problems: [`${relative(REPO_ROOT, at('steps/a-outputs.ts'))} imports ${spec} at table load; only ${[...TABLE_LOAD_BUILTINS].join(' and ')} may be`],
      });
    },
  );

  it('rejects an outputs module that awaits at top level', async () => {
    const step = tsStep('a', 'a.out');
    write('steps/a-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
const out = await Promise.resolve(${JSON.stringify(at('a.out'))});
export const OUT = declareOutputs({ out });
`);
    expect(await load([step])).toEqual({
      kind: 'rejected',
      problems: [expect.stringMatching(new RegExp(`^${escapeRegExp(relative(REPO_ROOT, at('steps/a-outputs.ts')))}: .*top-level await`, 'i'))],
    });
  });

  it('holds a module the walk reaches, not only an outputs module, to the import-time rule', async () => {
    write('steps/reached.ts', `import { readFileSync } from 'node:fs';\nexport const text = await Promise.resolve(readFileSync.name);\n`);
    const reached = relative(REPO_ROOT, at('steps/reached.ts'));
    const { inputs } = await entryMetafile([at('steps/reached.ts')]);
    expect(await importTimeProblems({ checked: [reached], trusted: [] }, inputs)).toEqual([
      `${reached} imports node:fs at table load; only ${[...TABLE_LOAD_BUILTINS].join(' and ')} may be`,
      expect.stringMatching(new RegExp(`^${escapeRegExp(reached)}: .*top-level await`, 'i')),
    ]);
  });

  it('lets a trusted leaf\'s closure import any built-in, but no package and no top-level await', async () => {
    write('steps/leaf.ts', `import { readFileSync } from 'node:fs';\nexport { readFileSync };\n`);
    write('steps/bad-leaf.ts', `import { build } from 'esbuild';\nexport const b = await Promise.resolve(build);\n`);
    const [leaf, badLeaf] = ['steps/leaf.ts', 'steps/bad-leaf.ts'].map((p) => relative(REPO_ROOT, at(p)));
    const { inputs } = await entryMetafile([at('steps/leaf.ts'), at('steps/bad-leaf.ts')]);
    expect(await importTimeProblems({ checked: [], trusted: [leaf, badLeaf] }, inputs)).toEqual([
      `${badLeaf} imports esbuild at table load; only Node built-ins may be`,
      expect.stringMatching(new RegExp(`^${escapeRegExp(badLeaf)}: .*top-level await`, 'i')),
    ]);
  });

  it('walks into the trusted leaves\' own imports', async () => {
    const step = tsStep('a', 'a.out');
    const walk = await walkOutputsModules({ steps: [step], registryFiles: [] }, pipelineTree(root));
    expect(walk.problems).toEqual([]);
    expect([...walk.trusted]).toEqual(expect.arrayContaining(['scripts/util/emit-artifacts.ts', 'scripts/util/staged-write.ts']));
  });

  it.each(['src/catalog-format/probes/probe-roster', 'src/astro-core/angles'])(
    'accepts an outputs module importing the boundary tree module %s.ts',
    async (module) => {
      const step = tsStep('a', 'a.out');
      write('steps/a-outputs.ts', `
import ${JSON.stringify(join(REPO_ROOT, module))};
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
export const OUT = declareOutputs({ out: ${JSON.stringify(at('a.out'))} });
`);
      expect((await load([step])).kind).toBe('loaded');
    },
  );

  it('walks a boundary tree only at the repo root, never a folder of the same name elsewhere', async () => {
    const step = tsStep('a', 'a.out');
    write('src/catalog-format/leak.ts', `export { fileHashes } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/build-stamp'))};\n`);
    write('steps/a-outputs.ts', `
import { declareOutputs } from ${JSON.stringify(EMIT_ARTIFACTS)};
import { fileHashes } from ${JSON.stringify(at('src/catalog-format/leak'))};
export const OUT = declareOutputs({ out: fileHashes.name });
`);
    const loaded = await load([step]);
    expect(loaded.kind === 'rejected' ? loaded.problems : []).toEqual([
      expect.stringContaining(`reaches ${relative(REPO_ROOT, at('src/catalog-format/leak.ts'))}`),
    ]);
  });

  it('rejects a build step whose declared output lies through a symlink', async () => {
    mkdirSync(at('elsewhere'));
    symlinkSync(at('elsewhere'), at('public'));
    const loaded = await load([tsStep('a', 'public/a.out')]);
    expect(loaded).toEqual({ kind: 'rejected', problems: [`a declares an output through a symlink: ${at('public')}`] });
  });

  it('rejects a table whose build steps form a cycle', async () => {
    const loaded = await load([tsStep('a', 'a.out', ['b.out']), tsStep('b', 'b.out', ['a.out'])]);
    expect(loaded).toMatchObject({ kind: 'rejected', problems: ['the steps the runner runs form a cycle: a → b → a'] });
  });
});
