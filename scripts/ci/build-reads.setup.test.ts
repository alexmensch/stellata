import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { REPO_ROOT } from '../util/paths';
import { EVERY_INPUT_ENV } from './every-input';
import { READS_BUILD_MARK } from './test-groups-pure';

const AT = JSON.stringify(REPO_ROOT);
const READS = {
  'a built file': `existsSync(${AT} + '/public/catalog-manifest.json')`,
  'the folder the build writes into': `readdirSync(${AT} + '/public')`,
  'a built file, by promise': `await promises.stat(${AT} + '/build/stamps').catch(() => {})`,
  'built files, by pattern': `globSync(${AT} + '/public/*.json')`,
  'a committed file': `existsSync(${AT} + '/public/favicon.ico')`,
  'its own scratch folder under build/': `mkdirSync(${AT} + '/build', { recursive: true });
    const dir = mkdtempSync(${AT} + '/build/build-reads-');
    readdirSync(dir);
    rmSync(dir, { recursive: true })`,
};

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'build-reads-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

function writeConfig(): void {
  writeFileSync(join(root, 'vitest.config.ts'), `export default {
    server: { fs: { strict: false } },
    test: { globals: true, include: ['*.test.ts'], setupFiles: [${JSON.stringify(join(REPO_ROOT, 'scripts/ci/build-reads.setup.ts'))}] },
  };`);
}

function run(): { status: number | null; output: string } {
  const { status, stdout, stderr } = spawnSync(join(REPO_ROOT, 'node_modules/.bin/vitest'), ['run', '--root', root], {
    cwd: root, encoding: 'utf8', env: { ...process.env, [EVERY_INPUT_ENV]: '1' },
  });
  return { status, output: stdout + stderr };
}

function runFile(read: keyof typeof READS, mark: string): { status: number | null; output: string } {
  writeConfig();
  writeFileSync(join(root, 'one.test.ts'), `${mark}
    import { existsSync, globSync, mkdirSync, mkdtempSync, promises, readdirSync, rmSync } from 'node:fs';
    it('reads', async () => { ${READS[read]}; });`);
  return run();
}

it.each(['a built file', 'the folder the build writes into', 'a built file, by promise', 'built files, by pattern'] as const)('fails an unmarked file that reads %s, and passes it marked', (read) => {
  const unmarked = runFile(read, '');
  expect(unmarked.output).toContain(`add the line "${READS_BUILD_MARK}"`);
  expect(unmarked.status).toBe(1);
  expect(runFile(read, READS_BUILD_MARK)).toMatchObject({ status: 0 });
});

it('leaves a file whose tests all skip to the no-skip rule', () => {
  writeConfig();
  writeFileSync(join(root, 'one.test.ts'), `
    import { existsSync } from 'node:fs';
    describe.skipIf(existsSync(${AT} + '/build/stamps') || true)('built', () => { it('reads', () => {}); });`);
  expect(run()).toMatchObject({ status: 0, output: expect.stringContaining('1 skipped') });
});

it.each(['a committed file', 'its own scratch folder under build/'] as const)('passes an unmarked file that reads %s, and fails it marked', (read) => {
  expect(runFile(read, '')).toMatchObject({ status: 0 });
  const marked = runFile(read, READS_BUILD_MARK);
  expect(marked.output).toContain(`remove the line "${READS_BUILD_MARK}"`);
  expect(marked.status).toBe(1);
});
