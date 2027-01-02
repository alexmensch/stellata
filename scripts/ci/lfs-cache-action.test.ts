import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { field, stepsOf, stepWhere } from './workflow-steps-fixture';

const ACTION_STEP_INDENT = 4;
const steps = stepsOf(readFileSync(resolve(__dirname, '../../.github/actions/lfs-cache/action.yml'), 'utf8'), ACTION_STEP_INDENT);
const list = stepWhere(steps, /git lfs ls-files -l \|/);
const exact = stepWhere(steps, /uses: actions\/cache@/);
const fallback = stepWhere(steps, /uses: actions\/cache\/restore@/);
const pull = stepWhere(steps, /^run: git lfs pull$/m);
const parent = stepWhere(steps, /^name: Hold the first parent's objects/);
const prune = stepWhere(steps, /^name: Prune objects/);

const scriptOf = (step: string): string => /^\s*run: \|\n((?: {8}.*\n)+)/m.exec(step)![1];

describe('the lfs-cache action', () => {
  it('asks every scope for the exact entry before any older one', () => {
    expect(field(exact, 'restore-keys')).toBeNull();
    expect(field(fallback, 'if')).toBe(`steps.${field(exact, 'id')}.outputs.cache-hit != 'true'`);
  });

  it('falls back to the newest older entry, so a changed table is not a full download', () => {
    expect(field(exact, 'key')).toMatch(/^lfs-\$\{\{/);
    expect(field(fallback, 'restore-keys')).toBe('lfs-');
    expect(field(fallback, 'path')).toBe(field(exact, 'path'));
  });

  it('lists, restores, pulls, adds the first parent, then prunes', () => {
    expect([list, exact, fallback, pull, parent, prune].map((step) => steps.indexOf(step))).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('holds the merge-base\'s objects in the job that saves the entry and the one that builds', () => {
    const jobs = readFileSync(resolve(__dirname, '../../.github/workflows/test.yml'), 'utf8').split(/^ {2}(?=[\w-]+:$)/m);
    const holding = jobs.filter((job) => /first-parent: \$\{\{ github\.event_name == 'pull_request' \}\}/.test(job));
    expect(holding.map((job) => [job.split(':')[0], /fetch-depth: (\d)/.exec(job)?.[1]])).toEqual([['lfs-data', '2'], ['build-catalog', '0']]);
    expect(field(parent, 'if')).toBe("inputs.first-parent == 'true'");
  });

  describe('its scripts', () => {
    const [KEPT, STALE, PARENT] = ['a', 'b', 'c'].map((c) => c.repeat(64));
    let dir: string;
    const object = (oid: string): string => join(dir, '.git/lfs/objects', oid.slice(0, 2), oid.slice(2, 4), oid);
    const run = (step: string, env: Record<string, string> = {}): void => {
      execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', scriptOf(step)], { cwd: dir, env: { ...process.env, ...env }, stdio: 'pipe' });
    };
    const fakeGit = (body: string): Record<string, string> => {
      writeFileSync(join(dir, 'git'), `#!/bin/sh\n${body}`, { mode: 0o755 });
      return { PATH: `${dir}:${process.env.PATH}` };
    };
    const held = (oids: readonly string[], listed = `${KEPT}\n`): boolean[] => {
      for (const oid of oids) {
        mkdirSync(dirname(object(oid)), { recursive: true });
        writeFileSync(object(oid), '');
      }
      writeFileSync(join(dir, '.lfs-assets-id'), listed);
      run(prune);
      return oids.map((oid) => existsSync(object(oid)));
    };
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lfs-cache-')); });
    afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

    it('drop an object the commit does not list and keep one it does', () => {
      expect(held([KEPT, STALE])).toEqual([true, false]);
    });

    it('keep an object only the first parent lists, after fetching it', () => {
      writeFileSync(join(dir, '.lfs-assets-id'), `${KEPT}\n`);
      run(parent, fakeGit(`echo "$@" >> calls
case "$*" in
  'rev-parse --verify HEAD^1') echo p4rent ;;
  'lfs ls-files -l p4rent') echo '${PARENT} * data/old.tsv' ;;
esac
`));
      expect(readFileSync(join(dir, 'calls'), 'utf8')).toContain('lfs fetch origin p4rent\n');
      expect(held([KEPT, STALE, PARENT], readFileSync(join(dir, '.lfs-assets-id'), 'utf8'))).toEqual([true, false, true]);
    });

    it('fail when the checkout has no first parent', () => {
      expect(() => run(parent, fakeGit("[ \"$1\" != rev-parse ]\n"))).toThrow();
    });

    it('pass with nothing to drop', () => {
      expect(held([KEPT])).toEqual([true]);
    });

    it('fail on an empty object list, which the prune would read as drop everything', () => {
      expect(() => run(list, fakeGit(''))).toThrow();
    });
  });
});
