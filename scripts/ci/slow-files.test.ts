import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { REPO_ROOT } from '../util/paths';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'slow-files-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

it('times what a file spends in its hooks and imports, and warns of an unlisted one', () => {
  writeFileSync(join(root, 'vitest.config.ts'), `
    import SlowFiles from ${JSON.stringify(join(REPO_ROOT, 'scripts/ci/slow-files.ts'))};
    export default { test: { globals: true, include: ['*.test.ts'], reporters: [new SlowFiles({ printFrom: 1, warnFrom: 1 })] } };`);
  const wait = 'await new Promise((done) => setTimeout(done, 1_000));';
  writeFileSync(join(root, 'hook.test.ts'), `beforeAll(async () => { ${wait} }); it('is quick', () => {});`);
  writeFileSync(join(root, 'load.test.ts'), `${wait} it('is quick', () => {});`);
  writeFileSync(join(root, 'quick.test.ts'), `it('is quick', () => {});`);
  const run = spawnSync(join(REPO_ROOT, 'node_modules/.bin/vitest'), ['run', '--root', root], { cwd: root, encoding: 'utf8' });
  const lines = run.stdout.split('\n');
  for (const file of ['hook.test.ts', 'load.test.ts']) {
    expect(lines.filter((line) => line.startsWith(`slow file: ['${file}'`))).toHaveLength(1);
    expect(lines.filter((line) => line.startsWith(`::warning::${file} took `))).toHaveLength(1);
  }
  expect(run.stdout).not.toContain('quick.test.ts');
});
