import { spawn, type ChildProcess } from 'node:child_process';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { descendantsIn, stopDescendants } from './descendants';

describe('descendantsIn', () => {
  it('finds every process below the root at any depth, parents first, and no other', () => {
    expect(descendantsIn('    1     0\n   10     1\n   11    10\n   12    10\n   13    11\n   20     1\n', 10)).toEqual([11, 12, 13]);
  });

  it('finds none under a process with no children', () => {
    expect(descendantsIn('1 0\n10 1\n', 10)).toEqual([]);
  });
});

describe('stopDescendants', () => {
  let children: ChildProcess[];
  beforeEach(() => { children = [spawn('sleep', ['600']), spawn('sleep', ['600'])]; });
  afterEach(() => { for (const child of children) child.kill('SIGKILL'); });

  const refusing = (code: string, signalled: number[]) => (pid: number) => {
    signalled.push(pid);
    throw Object.assign(new Error(code), { code });
  };

  it('signals every process before throwing for one it may not stop', () => {
    const signalled: number[] = [];
    expect(() => stopDescendants(process.pid, refusing('EPERM', signalled))).toThrow('EPERM');
    expect(signalled).toEqual(expect.arrayContaining(children.map((child) => child.pid)));
  });

  it('passes over one that has already gone', () => {
    expect(() => stopDescendants(process.pid, refusing('ESRCH', []))).not.toThrow();
  });
});
