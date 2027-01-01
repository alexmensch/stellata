import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gitIn } from '../util/git-provenance';
import { DUST_MIRROR } from '../dust/dust-mirror-source';
import { listingFiles } from '../util/sources/source';
import { folderReads } from '../util/step-inputs';
import { downstreamOf, stalesLine, staleSteps } from './stale-steps';
import type { LoadedTable } from './step-table/load-table';
import { deriveGraph, type ResolvedStep } from './step-table/step-table-pure';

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
  for (const name of ['shared.ts', 'a.ts', 'b.ts', 'mirror.ts']) write(name, 'export const x = 1;\n');
  for (const name of ['table.tsv', 'layer/one.bin', 'layer/two.bin', 'layer/notes.md', 'README.md']) write(name, 'x\n');
  base = commit();
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function step(name: string, reads: readonly string[], out: string, kind: 'build' | 'pull' = 'build'): ResolvedStep {
  const entry = `${name}.ts`;
  return {
    step: { name, language: 'ts', entry, outputs: { module: entry, name: 'OUT' }, ...(kind === 'pull' ? { kind, inputs: [] } : { kind }) },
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
]);

const LAYER = ['layer/one.bin', 'layer/two.bin'];
const stale = async (layer: readonly string[] = LAYER, bases: readonly string[] = [base]): Promise<Record<string, string[]>> =>
  Object.fromEntries(await staleSteps(table(layer), {
    bases, root, folderReads: async (entry) => (file) => entry === 'mirror.ts' && /^layer\/\w+\.bin$/.test(file),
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

  it('leaves out what came only from other heads and from a later main', async () => {
    const first = mergedIn('first', () => write('table.tsv', 'first\n'));
    const second = mergedIn('second', () => write('a.ts', 'export const x = 2;\n'));
    const main = mergedIn('later-main', () => write('mirror.ts', 'export const x = 2;\n'));
    write('b.ts', 'export const x = 2;\n');
    expect(await stale(LAYER, [main, first, second])).toEqual({ b: ['b.ts'] });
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

describe('folderReads', () => {
  it('takes in a mirror step\'s data files, on disk or not, and no other file beside them', async () => {
    const takesIn = await folderReads('scripts/dust/sync-dust.ts');
    const { file: dir } = DUST_MIRROR;
    const listed = listingFiles(DUST_MIRROR.files());
    expect([...listed, `${dir}/chunk_9_9_9.bin`].filter((file) => !takesIn(file))).toEqual([]);
    expect(takesIn(`${dir}/README.md`)).toBe(false);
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
