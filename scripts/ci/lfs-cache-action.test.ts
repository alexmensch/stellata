import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ACTION = readFileSync(resolve(__dirname, '../../.github/actions/lfs-cache/action.yml'), 'utf8');
const steps = ACTION.split(/^ {4}- /m).slice(1);
const at = (pattern: RegExp): number => {
  const found = steps.flatMap((step, i) => (pattern.test(step) ? [i] : []));
  expect(found).toHaveLength(1);
  return found[0];
};
const PRUNE = /^name: Prune objects/;

describe('the lfs-cache action', () => {
  it('falls back to an earlier cache, so a changed table is not a full download', () => {
    const cache = steps[at(/uses: actions\/cache@/)];
    const key = /^\s*key: (\S+?)\$\{\{/m.exec(cache)?.[1];
    expect(key).toBe('lfs-');
    expect(/^\s*restore-keys: (\S+)$/m.exec(cache)?.[1]).toBe(key);
  });

  it('prunes after the pull', () => {
    expect(at(PRUNE)).toBeGreaterThan(at(/^run: git lfs pull$/m));
  });

  describe('its prune', () => {
    const [KEPT, STALE] = ['a', 'b'].map((c) => c.repeat(64));
    let dir: string;
    const object = (oid: string): string => join(dir, '.git/lfs/objects', oid.slice(0, 2), oid.slice(2, 4), oid);
    const prune = (held: readonly string[]): void => {
      for (const oid of held) {
        mkdirSync(join(object(oid), '..'), { recursive: true });
        writeFileSync(object(oid), '');
      }
      writeFileSync(join(dir, '.lfs-assets-id'), `${KEPT}\n`);
      const script = /^\s*run: \|\n((?: {8}.*\n)+)/m.exec(steps[at(PRUNE)])![1];
      execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { cwd: dir });
    };
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lfs-cache-')); });
    afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

    it('drops an object the commit does not list and keeps one it does', () => {
      prune([KEPT, STALE]);
      expect([existsSync(object(KEPT)), existsSync(object(STALE))]).toEqual([true, false]);
    });

    it('passes with nothing to drop', () => {
      prune([KEPT]);
      expect(existsSync(object(KEPT))).toBe(true);
    });
  });
});
