import { describe, expect, it } from 'vitest';

import { parseRunArgs, type RunCommand } from './run-args-pure';

const RUN = { kind: 'run', targets: ['data'], force: false, updateSnapshots: false, verifyCommitted: false } as const;

describe('parseRunArgs', () => {
  it.each<[string, string | undefined, RunCommand]>([
    ['data', undefined, RUN],
    ['data', '', RUN],
    ['data', 'true', { ...RUN, verifyCommitted: true }],
    ['data --verify-committed', undefined, { ...RUN, verifyCommitted: true }],
    ['a b --force --update-snapshots', undefined, { ...RUN, targets: ['a', 'b'], force: true, updateSnapshots: true }],
    ['data --forced', undefined, { kind: 'usage', unknown: ['--forced'] }],
    ['--force', undefined, { kind: 'usage', unknown: [] }],
  ])('reads "%s" under CI=%s', (line, ci, command) => {
    expect(parseRunArgs(line.split(' '), ci)).toEqual(command);
  });
});
