import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gitIn } from '../util/git-provenance';
import { downstreamOf, stalesLine, staleSteps, withoutBranch } from './stale-steps';
import type { LoadedTable } from './step-table/load-table';
import { deriveGraph, type RerunAfter, type ResolvedStep } from './step-table/step-table-pure';

const LINES = Array.from({ length: 30 }, (_, i) => `${i + 1}\n`).join('');

let root: string;
let base: string;
const write = (name: string, text: string): void => {
  mkdirSync(dirname(join(root, name)), { recursive: true });
  writeFileSync(join(root, name), text);
};

const AS = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];
function commit(): string {
  gitIn(root, 'add', '.');
  gitIn(root, ...AS, 'commit', '-qm', 'c');
  return gitIn(root, 'rev-parse', 'HEAD');
}
/** A commit on a branch of its own off `base`, merged into this one. */
function mergedIn(name: string, change: () => void): string {
  const here = gitIn(root, 'rev-parse', '--abbrev-ref', 'HEAD');
  gitIn(root, 'checkout', '-q', '-b', name, base);
  change();
  const head = commit();
  gitIn(root, 'checkout', '-q', here);
  gitIn(root, ...AS, 'merge', '-q', '--no-ff', '-m', 'm', name);
  return head;
}

beforeEach(() => {
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  root = realpathSync(mkdtempSync(join(tmpdir(), 'stale-steps-')));
  gitIn(root, 'init', '-q');
  for (const name of ['shared.ts', 'a.ts', 'b.ts', 'mirror.ts', 'gen.ts']) write(name, 'export const x = 1;\n');
  write('table.tsv', LINES);
  for (const name of ['layer/one.bin', 'layer/two.bin', 'layer/notes.md', 'README.md']) write(name, 'x\n');
  base = commit();
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function step(name: string, reads: readonly string[], out: string, kind: 'build' | 'pull' | 'rerun-bake' = 'build'): ResolvedStep {
  const entry = `${name}.ts`;
  const kinds = {
    build: { kind: 'build' },
    pull: { kind: 'pull', inputs: [] },
    'rerun-bake': { kind: 'bake', describes: true, rerunAfter: reads as RerunAfter },
  } as const;
  return {
    step: { name, language: 'ts', entry, outputs: { module: entry, name: 'OUT' }, ...kinds[kind] },
    reads: reads.map((p) => join(root, p)),
    outputs: { files: [join(root, out)], families: [] },
  };
}

type Table = Pick<LoadedTable, 'steps' | 'graph'>;

function loaded(steps: readonly ResolvedStep[]): Table {
  const derived = deriveGraph(steps, []);
  if (derived.kind !== 'ordered') throw new Error(derived.problems.join('\n'));
  return { steps: new Map(steps.map((s) => [s.step.name, s])), graph: derived.graph };
}

const table = (layer: readonly string[]): Table => loaded([
  step('a', ['a.ts', 'shared.ts', 'table.tsv'], 'a.out'),
  step('b', ['b.ts', 'a.out', 'pulled.tsv'], 'b.out'),
  step('mirror', ['mirror.ts', 'shared.ts', ...layer], 'm.out'),
  step('pull', ['a.out'], 'pulled.tsv', 'pull'),
  step('end', ['b.out'], 'end.out'),
  step('gen', [], 'gen.ts'),
]);

const LAYER = ['layer/one.bin', 'layer/two.bin'];
const stale = async (layer: readonly string[] = LAYER, from: string = base): Promise<Record<string, string[]>> =>
  Object.fromEntries(await staleSteps(table(layer), {
    base: from, root, folderReads: async (entry) => (file) => entry === 'mirror.ts' && /^layer\/\w+\.bin$/.test(file),
  }));

describe('staleSteps', () => {
  it('names every build step that reads a changed file, and none for a file no step reads', async () => {
    write('README.md', 'y\n');
    expect(await stale()).toEqual({});
    write('shared.ts', 'export const x = 2;\n');
    expect(await stale()).toEqual({ a: ['shared.ts'], mirror: ['shared.ts'] });
  });

  it('passes over a comment-only edit to a code file', async () => {
    write('shared.ts', '// why\nexport const x = 1;\n');
    expect(await stale()).toEqual({});
  });

  it('sees a file added to a folder a step reads, committed or not', async () => {
    write('layer/three.bin', 'x\n');
    expect(await stale([...LAYER, 'layer/three.bin'])).toEqual({ mirror: ['layer/three.bin'] });
  });

  it('sees a file deleted from a folder a step reads, which its inputs no longer list', async () => {
    rmSync(join(root, 'layer/two.bin'));
    rmSync(join(root, 'layer/notes.md'));
    expect(await stale(['layer/one.bin'])).toEqual({ mirror: ['layer/two.bin'] });
  });

  it('names the step that writes a changed output, with the step that reads it', async () => {
    write('b.out', 'edited\n');
    expect(await stale()).toEqual({ b: ['b.out'], end: ['b.out'] });
  });

  it('never hashes a code file no build step reads', async () => {
    write('pull.py', 'def (:\n');
    expect(await stale()).toEqual({});
  });

  it('counts a comment edit to a code file a step writes, whose stamp holds its bytes', async () => {
    write('gen.ts', '// why\nexport const x = 1;\n');
    expect(await stale()).toEqual({ gen: ['gen.ts'] });
  });

  it('leaves out what came only from other heads and from a later main, one file two heads edited included', async () => {
    const first = mergedIn('first', () => write('table.tsv', LINES.replace('1', 'first')));
    const second = mergedIn('second', () => write('table.tsv', LINES.replace('30', 'second')));
    const main = mergedIn('later-main', () => write('mirror.ts', 'export const x = 2;\n'));
    write('b.ts', 'export const x = 2;\n');
    expect(await stale(LAYER, withoutBranch([main, first, second], root))).toEqual({ b: ['b.ts'] });
  });

  it('counts a file put back to what main holds after another head changed it', async () => {
    const below = mergedIn('below', () => write('table.tsv', 'below\n'));
    write('table.tsv', LINES);
    expect(await stale(LAYER, withoutBranch([base, below], root))).toEqual({ a: ['table.tsv'] });
  });
});

describe('downstreamOf', () => {
  it('follows build steps to the end and leaves the pull out', () => {
    expect(downstreamOf(table(LAYER), ['a'])).toEqual(['b', 'end']);
  });

  it('never crosses a pull', () => {
    const crossing = loaded([step('w', [], 'w.out'), step('pull', ['w.out'], 'p.tsv', 'pull'), step('r', ['p.tsv'], 'r.out')]);
    expect(downstreamOf(crossing, ['w'])).toEqual([]);
  });
});

describe('a bake the runner runs', () => {
  const baked = (): Table => loaded([step('w', [], 'w.out'), step('bake', ['w.out', 'shared.ts'], 't.ts', 'rerun-bake'), step('r', ['t.ts'], 'r.out')]);

  it('is named when a file it reads changed', async () => {
    write('shared.ts', 'export const x = 2;\n');
    expect(Object.fromEntries(await staleSteps(baked(), { base, root, folderReads: async () => () => false }))).toEqual({ bake: ['shared.ts'] });
  });

  it('is named downstream of a build step, with the steps that read it', () => {
    expect(downstreamOf(baked(), ['w'])).toEqual(['bake', 'r']);
  });
});

describe('stalesLine', () => {
  it.each([
    ['STALES: none', new Map(), []],
    ['STALES: a, b', new Map([['a', ['x']], ['b', ['x']]]), []],
    ['STALES: a; if their outputs change, also b, end', new Map([['a', ['x']]]), ['b', 'end']],
  ])('prints %s', (line, direct, downstream) => {
    expect(stalesLine(direct, downstream)).toBe(line);
  });
});
