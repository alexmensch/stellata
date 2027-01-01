import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gitIn } from '../util/git-provenance';
import { changedFiles, downstreamOf, stalesLine, staleSteps } from './stale-steps';
import type { LoadedTable } from './step-table/load-table';
import { deriveGraph, type ResolvedStep } from './step-table/step-table-pure';

let root: string;
let base: string;
const write = (name: string, text: string): void => {
  mkdirSync(dirname(join(root, name)), { recursive: true });
  writeFileSync(join(root, name), text);
};

beforeEach(() => {
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  root = realpathSync(mkdtempSync(join(tmpdir(), 'stale-steps-')));
  gitIn(root, 'init', '-q');
  for (const name of ['shared.ts', 'a.ts', 'b.ts', 'mirror.ts']) write(name, 'export const x = 1;\n');
  for (const name of ['table.tsv', 'layer/one.bin', 'layer/two.bin', 'README.md']) write(name, 'x\n');
  gitIn(root, 'add', '.');
  gitIn(root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
  base = gitIn(root, 'rev-parse', 'HEAD');
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function step(name: string, reads: readonly string[], out: string, kind: 'build' | 'pull' = 'build'): ResolvedStep {
  const entry = `${name}.ts`;
  return {
    step: { name, kind, language: 'ts', entry, outputs: { module: entry, name: 'OUT' } },
    reads: reads.map((p) => join(root, p)),
    outputs: { files: [join(root, out)], families: [] },
  };
}

function table(layer: readonly string[]): Pick<LoadedTable, 'steps' | 'graph'> {
  const steps = [
    step('a', ['a.ts', 'shared.ts', 'table.tsv'], 'a.out'),
    step('b', ['b.ts', 'a.out', 'pulled.tsv'], 'b.out'),
    step('mirror', ['mirror.ts', 'shared.ts', ...layer], 'm.out'),
    step('pull', ['a.out'], 'pulled.tsv', 'pull'),
    step('end', ['b.out'], 'end.out'),
  ];
  const derived = deriveGraph(steps, []);
  if (derived.kind !== 'ordered') throw new Error(derived.problems.join('\n'));
  return { steps: new Map(steps.map((s) => [s.step.name, s])), graph: derived.graph };
}

const LAYER = ['layer/one.bin', 'layer/two.bin'];
const stale = async (layer: readonly string[] = LAYER): Promise<Record<string, string[]>> =>
  Object.fromEntries(await staleSteps(table(layer), changedFiles(base, root), {
    base, root, sourcesOf: async (entry) => (entry === 'mirror.ts' ? ['layer'] : ['table.tsv']),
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
    expect(await stale(['layer/one.bin'])).toEqual({ mirror: ['layer/two.bin'] });
  });
});

describe('downstreamOf', () => {
  it('follows build steps to the end and leaves the pull out', () => {
    expect(downstreamOf(table(LAYER), ['a'])).toEqual(['b', 'end']);
  });

  it('never crosses a pull', () => {
    const steps = [step('w', [], 'w.out'), step('pull', ['w.out'], 'p.tsv', 'pull'), step('r', ['p.tsv'], 'r.out')];
    const derived = deriveGraph(steps, []);
    if (derived.kind !== 'ordered') throw new Error('rejected');
    expect(downstreamOf({ steps: new Map(steps.map((s) => [s.step.name, s])), graph: derived.graph }, ['w'])).toEqual([]);
  });
});

describe('stalesLine', () => {
  it.each([
    [new Map(), [], 'STALES: none'],
    [new Map([['a', ['x']], ['b', ['x']]]), [], 'STALES: a, b'],
    [new Map([['a', ['x']]]), ['b', 'end'], 'STALES: a; if their outputs change, also b, end'],
  ])('%#', (direct, downstream, line) => {
    expect(stalesLine(direct, downstream)).toBe(line);
  });
});
