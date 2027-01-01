import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { field, stepsOf, stepWhere } from './workflow-steps-fixture';

const ACTION_STEP_INDENT = 4;
const steps = stepsOf(readFileSync(resolve(__dirname, '../../.github/actions/lfs-cache/action.yml'), 'utf8'), ACTION_STEP_INDENT);
const list = stepWhere(steps, /git lfs ls-files/);
const exact = stepWhere(steps, /uses: actions\/cache@/);
const fallback = stepWhere(steps, /uses: actions\/cache\/restore@/);
const pull = stepWhere(steps, /^run: git lfs pull$/m);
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

  it('lists, restores, pulls, then prunes', () => {
    expect([list, exact, fallback, pull, prune].map((step) => steps.indexOf(step))).toEqual([0, 1, 2, 3, 4]);
  });

  describe('its scripts', () => {
    const [KEPT, STALE] = ['a', 'b'].map((c) => c.repeat(64));
    let dir: string;
    const object = (oid: string): string => join(dir, '.git/lfs/objects', oid.slice(0, 2), oid.slice(2, 4), oid);
    const run = (step: string, env: Record<string, string> = {}): void => {
      execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', scriptOf(step)], { cwd: dir, env: { ...process.env, ...env }, stdio: 'pipe' });
    };
    const held = (oids: readonly string[]): boolean[] => {
      for (const oid of oids) {
        mkdirSync(dirname(object(oid)), { recursive: true });
        writeFileSync(object(oid), '');
      }
      writeFileSync(join(dir, '.lfs-assets-id'), `${KEPT}\n`);
      run(prune);
      return oids.map((oid) => existsSync(object(oid)));
    };
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lfs-cache-')); });
    afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

    it('drop an object the commit does not list and keep one it does', () => {
      expect(held([KEPT, STALE])).toEqual([true, false]);
    });

    it('pass with nothing to drop', () => {
      expect(held([KEPT])).toEqual([true]);
    });

    it('fail on an empty object list, which the prune would read as drop everything', () => {
      writeFileSync(join(dir, 'git'), '#!/bin/sh\n', { mode: 0o755 });
      expect(() => run(list, { PATH: `${dir}:${process.env.PATH}` })).toThrow();
    });
  });
});
