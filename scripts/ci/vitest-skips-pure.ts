// Reads vitest's JSON report: which tests and files did not run. See README.md#vitest-with-every-input.

export interface VitestJsonReport {
  numTotalTests: number;
  testResults: { name: string; assertionResults: { fullName: string; status: string }[] }[];
}

const RAN = new Set(['passed', 'failed']);

const repoPath = (name: string, root: string): string => name.replace(`${root}/`, '');

export function testsNotRun(report: VitestJsonReport, root: string): string[] {
  return report.testResults.flatMap((file) =>
    file.assertionResults
      .filter((test) => !RAN.has(test.status))
      .map((test) => `${test.status.toUpperCase()} ${repoPath(file.name, root)} › ${test.fullName}`),
  );
}

/** Files asked for that did not run, and files that ran unasked. */
export function filesAstray(report: VitestJsonReport, asked: readonly string[], root: string): string[] {
  const ran = new Set(report.testResults.map((file) => repoPath(file.name, root)));
  const wanted = new Set(asked);
  return [
    ...asked.filter((file) => !ran.has(file)).map((file) => `NOT RUN ${file}`),
    ...[...ran].filter((file) => !wanted.has(file)).map((file) => `NOT ASKED FOR ${file}`),
  ];
}
