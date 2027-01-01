import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../util/paths';
import type { Description } from '../freshness';
import { pipelineTree } from '../pipeline-tree';
import { MANUAL_STEPS } from './manual-step-outputs';
import { PULL_INPUTS, pullInputProblems } from './pull-inputs';
import { deriveRepoInputs } from './repo-table';
import type { ManualStep } from './step-table-pure';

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
function plantPull(members: readonly string[], imports = ''): ManualStep {
  const declared = (file: string) => ({ file: at(file), hint: 'plant it' });
  write('request-source.ts', `
import { defineSource } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/sources/source'))};
export const REQUEST = defineSource({ ...${JSON.stringify(declared('request.tsv'))}, members: ${JSON.stringify(members.map(declared))}, parse: (input) => input.text() });
`);
  write('pull.ts', `${imports}
import { REQUEST } from './request-source';
export const main = () => REQUEST.read();
`);
  return { name: NAME, kind: 'pull', language: 'ts', entry: at('pull.ts'), outputs: { module: at('pull-outputs.ts'), name: 'OUT' } };
}

/** The repo's own derivation, less the repo modules the planted source imports: git judges only paths inside the planted root. */
const derivePlanted = async (entry: string): Promise<string[]> => (await deriveRepoInputs(entry)).filter((path) => path.startsWith(`${root}/`));

const problems = (step: ManualStep, { declared = ['request.tsv'], described = DESCRIBED } = {}): Promise<string[]> =>
  pullInputProblems({ step, outputs: { files: [at('pull.tsv')], families: [] }, described, declared }, derivePlanted, pipelineTree(root));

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
    expect(await problems(step, { described: { ...DESCRIBED, requestFrom: ['corrections.tsv'] } })).toEqual([]);
  });

  it('names a declared file the pull no longer takes', async () => {
    expect(await problems(plantPull([]), { declared: ['request.tsv', 'gone.tsv'] }))
      .toEqual([`${NAME} no longer takes gone.tsv as an input: drop it from PULL_INPUTS`]);
  });

  it('reads a Python pull\'s inputs, listings and probes from its record', async () => {
    const step: ManualStep = { name: NAME, kind: 'pull', language: 'python', entry: 'pull.py', outputs: ['pull.tsv'] };
    write(relative(root, pipelineTree(root).manualStamp(NAME)), JSON.stringify({
      inputs: { 'request.tsv': 'h' }, outputs: {}, query: 'q', recorded: { listings: { chunks: 'h' }, probes: { 'flag.txt': true } },
    }));
    expect(await problems(step)).toEqual([...gained('chunks'), ...gained('flag.txt')]);
  });
});

it('declares inputs only for pulls on the step table', () => {
  const pulls = MANUAL_STEPS.filter((s) => s.kind === 'pull').map((s) => s.name);
  expect(Object.keys(PULL_INPUTS).filter((name) => !pulls.includes(name))).toEqual([]);
});
