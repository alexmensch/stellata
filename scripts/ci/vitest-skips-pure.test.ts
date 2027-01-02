import { describe, expect, it } from 'vitest';

import { filesAstray, filesOver, testsNotRun, type VitestJsonReport } from './vitest-skips-pure';

const ROOT = '/repo';

function report(...statuses: string[]): VitestJsonReport {
  return {
    numTotalTests: statuses.length,
    testResults: [
      {
        name: `${ROOT}/scripts/x/x.test.ts`,
        startTime: 1_000,
        endTime: 13_400,
        assertionResults: statuses.map((status, i) => ({ fullName: `case ${i}`, status })),
      },
    ],
  };
}

describe('testsNotRun', () => {
  it('passes and failures both ran', () => {
    expect(testsNotRun(report('passed', 'failed'), ROOT)).toEqual([]);
  });

  it('names every skipped, pending and todo test by repo-relative file', () => {
    expect(testsNotRun(report('passed', 'skipped', 'pending', 'todo'), ROOT)).toEqual([
      'SKIPPED scripts/x/x.test.ts › case 1',
      'PENDING scripts/x/x.test.ts › case 2',
      'TODO scripts/x/x.test.ts › case 3',
    ]);
  });
});

describe('filesAstray', () => {
  it('names a file asked for that did not run, and one that ran unasked', () => {
    expect(filesAstray(report('passed'), ['scripts/x/x.test.ts'], ROOT)).toEqual([]);
    expect(filesAstray(report('passed'), ['tests/y.test.ts'], ROOT)).toEqual(['NOT RUN tests/y.test.ts', 'NOT ASKED FOR scripts/x/x.test.ts']);
  });
});

describe('filesOver', () => {
  it('times a file by its own start and end', () => {
    expect(filesOver(report('passed'), 11, ROOT)).toEqual([{ file: 'scripts/x/x.test.ts', seconds: 12 }]);
    expect(filesOver(report('passed'), 12, ROOT)).toEqual([]);
  });
});
