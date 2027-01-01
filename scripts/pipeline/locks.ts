// A step's locks, held by a lock_holder.py child for as long as the step runs. See README.md#the-runner--runts.

import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

import { stepFileName } from '../util/stamp-path-pure';
import { REPO_ROOT } from '../util/paths';
import { claims, isBuild, writersOf, type ResolvedStep, type StepGraph } from './step-table/step-table-pure';

const HOLDER = resolve(REPO_ROOT, 'scripts/pipeline/lock_holder.py');
const WAIT_NOTICE_MS = 1000;

/** A running step holds its own lock exclusive; a checked manual step holds
 *  only the shared ones. */
export interface StepLocks {
  readonly step: string;
  readonly exclusive: boolean;
  readonly shared: readonly string[];
}

/** Every lock in step-name order, so two runs inside a loop cannot each hold
 *  one the other wants. */
export function lockSpecs({ step, exclusive, shared }: StepLocks): string[] {
  const names = [...new Set(exclusive ? [step, ...shared] : shared)].sort();
  return names.map((n) => `${exclusive && n === step ? 'ex' : 'sh'}:${stepFileName(n)}`);
}

export const LOCKS_LOST = { kind: 'failed', reason: 'its lock holder died before it finished' } as const;

export interface HeldLocks {
  readonly pid: number;
  /** Asks the holder, whose answer proves every lock held since it was taken.
   *  Node learns of an exit late, so an exit event not yet seen proves nothing. */
  readonly stillHeld: () => Promise<boolean>;
  readonly release: () => Promise<void>;
}

export async function holdLocks(lockDir: string, locks: StepLocks, onWait: () => void): Promise<HeldLocks> {
  const child = spawn('python3', [HOLDER, lockDir, ...lockSpecs(locks)], { stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdin.on('error', () => {});
  const exited = new Promise<void>((done) => { child.once('exit', () => done()); });
  const failedToStart = new Promise<never>((_, fail) => { child.once('error', fail); });
  const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const answered = async (): Promise<boolean> => !(await answers.next()).done;
  const notice = setTimeout(onWait, WAIT_NOTICE_MS);
  try {
    if (!await Promise.race([answered(), failedToStart])) throw new Error(`lock holder for ${locks.step} exited before locking`);
  } finally {
    clearTimeout(notice);
  }
  return {
    pid: child.pid!,
    stillHeld: () => {
      child.stdin.write('held?\n');
      return answered();
    },
    release: async () => {
      child.stdin.end();
      await exited;
    },
  };
}

type LockTable = { readonly graph: StepGraph; readonly steps: ReadonlyMap<string, ResolvedStep> };

/** The build steps whose locks `name` shares: the writers the graph orders it
 *  after, and the writer of each of `reads`, which no record may name yet. */
export function sharedLocks(table: LockTable, name: string, reads: readonly string[]): string[] {
  const builds = [...table.steps.values()].filter(({ step }) => isBuild(step));
  const writing = builds.filter(({ outputs }) => reads.some((path) => claims(outputs, path))).map(({ step }) => step.name);
  const ordered = writersOf(table.graph, name).filter((w) => isBuild(table.steps.get(w)!.step));
  return [...new Set([...ordered, ...writing])];
}

export function holdStepLocks(
  lockDir: string,
  table: LockTable,
  name: string,
  exclusive: boolean,
  log: (line: string) => void,
  reads: readonly string[] = [],
): Promise<HeldLocks> {
  const shared = sharedLocks(table, name, reads);
  return holdLocks(lockDir, { step: name, exclusive, shared }, () => log(`… ${name} waits for another run's lock`));
}
