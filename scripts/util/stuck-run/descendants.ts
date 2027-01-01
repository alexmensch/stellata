// Stops every process below one, since a worker in an endless loop outlives the process that forked it.

import { execFileSync } from 'node:child_process';

import { pushTo } from '../map-buckets-pure.ts';

/** Every process below `root` in `ps -axo pid=,ppid=`'s listing, parents first. */
export function descendantsIn(listing: string, root: number): number[] {
  const children = new Map<number, number[]>();
  for (const line of listing.trim().split('\n')) {
    const [pid, parent] = line.trim().split(/\s+/).map(Number);
    pushTo(children, parent, pid);
  }
  const found: number[] = [];
  const queue = [root];
  for (let parent = queue.shift(); parent !== undefined; parent = queue.shift()) {
    const below = children.get(parent) ?? [];
    found.push(...below);
    queue.push(...below);
  }
  return found;
}

/** Signals every one before throwing for those it could not. */
export function stopDescendants(root: number, kill: (pid: number) => void = (pid) => process.kill(pid, 'SIGKILL')): void {
  const failures: unknown[] = [];
  for (const pid of descendantsIn(execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }), root)) {
    try {
      kill(pid);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, failures.map(String).join('; '));
}
