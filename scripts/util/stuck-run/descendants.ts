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

export function stopDescendants(root: number): void {
  for (const pid of descendantsIn(execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }), root)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
  }
}
