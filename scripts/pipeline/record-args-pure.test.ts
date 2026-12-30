import { describe, expect, it } from 'vitest';

import { parseRecordArgs, type RecordCommand } from './record-args-pure';

describe('parseRecordArgs', () => {
  it.each<[string, RecordCommand]>([
    ['p', { kind: 'run', step: 'p', rerun: 'stale', args: [] }],
    ['p --reask-empty', { kind: 'run', step: 'p', rerun: 'empty', args: [] }],
    ['p --reask-empty --force', { kind: 'usage' }],
    ['p --reask-empty --owe x-1', { kind: 'usage' }],
    ['p --only x --force', { kind: 'run', step: 'p', rerun: 'all', args: ['--only', 'x'] }],
    ['p --owe x-1', { kind: 'owe', step: 'p', bead: 'x-1' }],
    ['p --owe', { kind: 'usage' }],
    ['p --owe --force', { kind: 'usage' }],
    ['p --owe x-1 --force', { kind: 'usage' }],
    ['p --force --owe x-1', { kind: 'usage' }],
    ['--owe x-1', { kind: 'usage' }],
    ['', { kind: 'usage' }],
  ])('reads "%s"', (line, command) => {
    expect(parseRecordArgs(line.split(' ').filter(Boolean))).toEqual(command);
  });
});
