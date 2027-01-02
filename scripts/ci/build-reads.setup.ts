// A vitest setup file: fails a test file whose @reads-build mark disagrees with what it read. See README.md#test-groups.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

import { PUBLIC_DIR, REPO_ROOT } from '../util/paths';
import { everyInput } from './every-input';
import { groupOf, groupProblem, readsBuild } from './test-groups-pure';

const CALLS = ['access', 'copyFile', 'cp', 'exists', 'glob', 'lstat', 'open', 'opendir', 'readFile', 'readdir', 'readlink', 'realpath', 'stat', 'statfs'];

type Fn = (this: unknown, ...args: unknown[]) => unknown;

const testPath = expect.getState().testPath!;
const group = groupOf(fs.readFileSync(testPath, 'utf8'));
const read = new Set<string>();
const scratch: string[] = [];

let committedPublic: ReadonlySet<string> | undefined;
function committed(): ReadonlySet<string> {
  if (committedPublic === undefined) {
    const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', PUBLIC_DIR], { cwd: REPO_ROOT, encoding: 'utf8' })
      .split('\0').filter(Boolean);
    const paths = new Set(files);
    for (const file of files) for (let dir = dirname(file); dir !== PUBLIC_DIR; dir = dirname(dir)) paths.add(dir);
    committedPublic = paths;
  }
  return committedPublic;
}

function note(call: string, target: unknown): void {
  const path = target instanceof URL ? fileURLToPath(target) : target;
  if (typeof path !== 'string') return;
  const absolute = resolve(path);
  if (scratch.some((dir) => absolute === dir || absolute.startsWith(`${dir}/`))) return;
  const repoPath = relative(REPO_ROOT, absolute);
  if (!/^(public|build)(\/|$)/.test(repoPath)) return;
  if (readsBuild(call, repoPath, committed())) read.add(repoPath);
}

function watch(owner: object, name: string, before: (call: string, args: unknown[]) => void, after: (result: unknown) => void = () => {}): void {
  const methods = owner as Record<string, Fn | undefined>;
  const original = methods[name];
  if (original === undefined) return;
  const watched: Fn = function (...args) {
    before(name, args);
    const result = original.apply(this, args);
    after(result);
    return result;
  };
  methods[name] = Object.defineProperties(watched, Object.getOwnPropertyDescriptors(original)) as Fn;
}

const noteFirst = (call: string, args: unknown[]): void => note(call, args[0]);
for (const call of CALLS) {
  watch(fs, call, noteFirst);
  watch(fs, `${call}Sync`, noteFirst);
  watch(fs.promises, call, noteFirst);
}
watch(fs, 'createReadStream', noteFirst);
watch(fs, 'mkdtempSync', () => {}, (dir) => scratch.push(resolve(String(dir))));
syncBuiltinESMExports();

afterAll(() => {
  const problem = groupProblem(group, [...read], everyInput());
  if (problem !== null) throw new Error(`${relative(REPO_ROOT, testPath)} ${problem} (/scripts/ci/README.md#test-groups)`);
});
