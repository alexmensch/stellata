import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../util/paths';
import type { Description } from '../freshness';
import { pipelineTree } from '../pipeline-tree';
import { pullInputProblems } from './pull-inputs';
import { deriveRepoInputs } from './repo-table';
import type { PullStep } from './step-table-pure';

const NAME = 'refresh:planted';
const DESCRIBED: Description = { kind: 'pull', query: 'Q', services: ['esa'], requestFrom: [] };

let root: string;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'pull-inputs-')));
  execFileSync('git', ['init', '-q'], { cwd: root });
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const at = (name: string): string => join(root, name);
function write(name: string, text: string): void {
  mkdirSync(dirname(at(name)), { recursive: true });
  writeFileSync(at(name), text);
}

/** A source over request.tsv and `members`, read by the pull's entry. */
function plantPull(members: readonly string[], imports = ''): PullStep {
  const declared = (file: string) => ({ file: at(file), hint: 'plant it' });
  write('request-source.ts', `
import { defineSource } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/sources/source'))};
export const REQUEST = defineSource({ ...${JSON.stringify(declared('request.tsv'))}, members: ${JSON.stringify(members.map(declared))}, parse: (input) => input.text() });
`);
  write('pull.ts', `${imports}
import { REQUEST } from './request-source';
export const main = () => REQUEST.read();
`);
  return { name: NAME, kind: 'pull', inputs: ['request.tsv'], language: 'ts', entry: at('pull.ts'), outputs: { module: at('pull-outputs.ts'), name: 'OUT' } };
}

/** The repo's own derivation, less the repo modules the planted source imports: git judges only paths inside the planted root. */
const derivePlanted = async (entry: string): Promise<string[]> => (await deriveRepoInputs(entry)).filter((path) => path.startsWith(`${root}/`));

const problems = (step: PullStep, described = DESCRIBED): Promise<string[]> =>
  pullInputProblems({ step, outputs: { files: [at('pull.tsv')], families: [] }, described }, derivePlanted, pipelineTree(root));

const gained = (file: string) => [expect.stringContaining(`${NAME} gained the input ${file},`)];

describe('pullInputProblems', () => {
  it('passes a pull whose inputs are the declared ones, its code not among them', async () => {
    expect(await problems(plantPull([]))).toEqual([]);
  });

  it('names the pull and a JSON file its code imports', async () => {
    write('versions.json', '{"1": "hash"}');
    const step = plantPull([], "import versions from './versions.json';\nexport const V = versions;");
    expect(await problems(step)).toEqual(gained('versions.json'));
  });

  it('names the pull and a member file added to a source it reads, unless the request names it', async () => {
    const step = plantPull(['corrections.tsv']);
    expect(await problems(step)).toEqual(gained('corrections.tsv'));
    expect(await problems(step, { ...DESCRIBED, requestFrom: ['corrections.tsv'] })).toEqual([]);
  });

  it('names a declared file the pull no longer takes', async () => {
    expect(await problems({ ...plantPull([]), inputs: ['request.tsv', 'gone.tsv'] }))
      .toEqual([`${NAME} no longer takes gone.tsv as an input: drop it from the pull's declared inputs`]);
  });

  function plantPythonPull(body: string): PullStep {
    write('request.tsv', 'r1\n');
    write('pull.py', `
from pathlib import Path
import edenhofer2024
Path(${JSON.stringify(at('request.tsv'))}).read_text()
${body}`);
    return { name: NAME, kind: 'pull', inputs: ['request.tsv'], language: 'python', entry: at('pull.py'), outputs: ['pull.tsv'] };
  }

  it('names the pull and a file, a listing and a probe its Python code gained, found with nothing downloaded', async () => {
    write('versions.json', '{}');
    write('chunks/a.bin', 'a');
    const step = plantPythonPull(`
import os
from scripts.util.build_stamp import probe
Path(${JSON.stringify(at('versions.json'))}).read_text()
os.listdir(${JSON.stringify(at('chunks'))})
probe(Path(${JSON.stringify(at('flag.txt'))}))
edenhofer2024.main("main")`);
    expect(await problems(step)).toEqual([...gained('versions.json'), ...gained('chunks'), ...gained('flag.txt')]);
  });

  it('fails a Python pull whose rehearsal never reaches the download', async () => {
    await expect(problems(plantPythonPull(''))).rejects.toThrow(`${NAME}, rehearsed: exited 1`);
  });
});
