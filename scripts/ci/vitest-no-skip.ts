// The vitest suite, or one machine's part of a test group, failing on any test that did not run. `pnpm run test:no-skip`; see README.md#vitest-with-every-input.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { REPO_ROOT } from '../util/paths';
import { EVERY_INPUT_ENV, groupOf, parsePart, READS_BUILD_MARK, splitByTime, type TestPart } from './test-groups-pure';
import { OTHER_FILE_SECONDS, TEST_SECONDS } from './test-seconds';
import { filesAstray, filesOver, testsNotRun, type VitestJsonReport } from './vitest-skips-pure';

/** A slow file missing from TEST_SECONDS unbalances the split. */
const LIST_OVER_SECONDS = 15;

/** Every file vitest's own config collects, repo-relative. */
export function testFiles(): string[] {
  const listed = execFileSync('pnpm', ['exec', 'vitest', 'list', '--filesOnly', '--json'], { cwd: REPO_ROOT, encoding: 'utf8' });
  return (JSON.parse(listed) as { file: string }[]).map(({ file }) => relative(REPO_ROOT, file));
}

export function filesOfPart(files: readonly string[], { group, index, parts }: TestPart): string[] {
  const inGroup = files.filter((file) => groupOf(readFileSync(resolve(REPO_ROOT, file), 'utf8')) === group);
  return splitByTime(inGroup, parts, (file) => TEST_SECONDS.get(file) ?? OTHER_FILE_SECONDS)[index];
}

export function main(): number {
  const args = process.argv.slice(2);
  const all = testFiles();
  const part = args.length === 0 ? null : parsePart(args);
  const files = part === null ? all : filesOfPart(all, part);
  const reportPath = join(mkdtempSync(join(tmpdir(), 'vitest-no-skip-')), 'report.json');
  const run = spawnSync(
    'pnpm',
    ['exec', 'vitest', 'run', '--reporter=default', '--reporter=json', `--outputFile=${reportPath}`, ...files.map((file) => resolve(REPO_ROOT, file))],
    { cwd: REPO_ROOT, stdio: 'inherit', env: { ...process.env, [EVERY_INPUT_ENV]: '1' } },
  );
  if (run.status !== 0) return run.status ?? 1;

  const report = JSON.parse(readFileSync(reportPath, 'utf-8')) as VitestJsonReport;
  for (const { file, seconds } of filesOver(report, LIST_OVER_SECONDS, REPO_ROOT).filter((slow) => !TEST_SECONDS.has(slow.file))) {
    console.log(`::warning::${file} took ${seconds} s and is not in scripts/ci/test-seconds.ts`);
  }
  const problems = [...filesAstray(report, files, REPO_ROOT), ...testsNotRun(report, REPO_ROOT)];
  for (const line of problems) console.log(`::error::${line}`);
  if (report.numTotalTests === 0 || problems.length > 0) {
    const inputs = part?.group === 'without-build' ? `but the data build is present: a file that needs it carries the line "${READS_BUILD_MARK}"` : 'is present';
    console.log(`${problems.length} problems over ${report.numTotalTests} tests; none may skip, since every input ${inputs}`);
    return 1;
  }
  return 0;
}
