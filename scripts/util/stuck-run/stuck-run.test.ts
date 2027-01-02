import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVitest, type TestCase, type TestModule } from 'vitest/node';

import { REPO_ROOT } from '../paths';
import { StuckRunWatchdog, QUIET_PERIOD, stuckMessage } from './stuck-run';

const QUIET_MS = QUIET_PERIOD.tickMs * QUIET_PERIOD.ticks;
/** Bounded here because a broken watchdog is what this suite looks for, and the outer run's is the same code. */
const INNER_RUN_LIMIT_MS = QUIET_MS / 3;

const moduleOf = (path: string) => ({ id: path, relativeModuleId: path }) as TestModule;
const testIn = (module: TestModule, fullName: string) => ({ module, fullName }) as TestCase;
const A = moduleOf('a.test.ts');
const B = moduleOf('b.test.ts');

describe('the watchdog', () => {
  let stuck: (readonly string[])[];
  let watchdog: StuckRunWatchdog;

  beforeEach(() => {
    vi.useFakeTimers();
    stuck = [];
    watchdog = new StuckRunWatchdog((running) => stuck.push(running));
    watchdog.onTestRunStart();
  });

  afterEach(() => { vi.useRealTimers(); });

  it('waits 15 minutes', () => {
    expect(QUIET_MS).toBe(15 * 60_000);
  });

  it('reports a silent run once, naming each running file and the test it is in', () => {
    watchdog.onTestModuleQueued(A);
    watchdog.onTestModuleQueued(B);
    watchdog.onTestCaseReady(testIn(A, 'suite > waits'));
    vi.advanceTimersByTime(QUIET_MS - 1);
    expect(stuck).toEqual([]);
    vi.advanceTimersByTime(QUIET_MS);
    expect(stuck).toEqual([['a.test.ts > suite > waits', 'b.test.ts']]);
  });

  const EVENTS: readonly [string, () => void][] = [
    ['a file queued', () => watchdog.onTestModuleQueued(B)],
    ['a file loaded', () => watchdog.onTestModuleCollected()],
    ['a file finished', () => watchdog.onTestModuleEnd(B)],
    ['a test started', () => watchdog.onTestCaseReady(testIn(A, 't'))],
    ['a test finished', () => watchdog.onTestCaseResult(testIn(A, 't'))],
    ['a setup step started', () => watchdog.onHookStart()],
    ['a setup step finished', () => watchdog.onHookEnd()],
  ];
  it.each(EVENTS)('starts the wait again on %s', (_, happen) => {
    watchdog.onTestModuleQueued(A);
    vi.advanceTimersByTime(QUIET_MS - 1);
    happen();
    vi.advanceTimersByTime(QUIET_MS - QUIET_PERIOD.tickMs);
    expect(stuck).toEqual([]);
    vi.advanceTimersByTime(QUIET_PERIOD.tickMs);
    expect(stuck).toHaveLength(1);
  });

  it('names no finished file or test', () => {
    watchdog.onTestModuleQueued(A);
    watchdog.onTestModuleQueued(B);
    watchdog.onTestCaseReady(testIn(A, 't'));
    watchdog.onTestCaseResult(testIn(A, 't'));
    watchdog.onTestModuleEnd(B);
    vi.advanceTimersByTime(QUIET_MS);
    expect(stuck).toEqual([['a.test.ts']]);
  });

  it('is silent once the run has ended', () => {
    watchdog.onTestRunEnd();
    vi.advanceTimersByTime(2 * QUIET_MS);
    expect(stuck).toEqual([]);
  });
});

describe('stuckMessage', () => {
  it('lists what was running', () => {
    expect(stuckMessage(['a.test.ts > t', 'b.test.ts'], 15))
      .toBe('Stuck run: nothing started or finished for 15 minutes. Still running:\n  a.test.ts > t\n  b.test.ts');
  });

  it('says so when no file was running', () => {
    expect(stuckMessage([], 15)).toMatch(/for 15 minutes\. No file was running/);
  });
});

describe('the repo\'s vitest config', () => {
  it('sets no time limit, and runs the watchdog under a --reporter of the command line\'s', async () => {
    const vitest = await createVitest('test', { root: REPO_ROOT, watch: false, reporters: ['json'] }, { publicDir: false });
    try {
      expect([vitest.config.testTimeout, vitest.config.hookTimeout]).toEqual([0, 0]);
      expect(vitest.config.reporters.filter((r) => r instanceof Object && r.constructor.name === StuckRunWatchdog.name)).toHaveLength(1);
    } finally {
      await vitest.close();
    }
  });
});

describe('a run stuck in an endless loop', () => {
  let root: string;
  let pids: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'stuck-run-'));
    pids = join(root, 'pids');
  });
  afterEach(() => {
    for (const pid of existsSync(pids) ? startedPids() : []) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
    rmSync(root, { recursive: true, force: true });
  });

  const startedPids = () => readFileSync(pids, 'utf8').split(' ').map(Number);

  it('fails, names the file, and leaves no worker or worker\'s child behind', async () => {
    const config = (ticks: number) => `
      import { stuckRunWatchdog } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/stuck-run/stuck-run.ts'))};
      export default {
        plugins: [stuckRunWatchdog({ tickMs: 100, ticks: ${ticks} })],
        test: { globals: true, testTimeout: 0, include: ['*.test.ts'] },
      };`;
    writeFileSync(join(root, 'loop.test.ts'), `
      import { spawn } from 'node:child_process';
      import { writeFileSync } from 'node:fs';
      it('loops', () => {
        const child = spawn('sleep', ['600']);
        writeFileSync(${JSON.stringify(pids)}, process.pid + ' ' + child.pid);
        for (;;);
      });`);
    const stuckRun = (ticks: number) => {
      writeFileSync(join(root, 'vitest.config.ts'), config(ticks));
      const run = spawnSync(join(REPO_ROOT, 'node_modules/.bin/vitest'), ['run', '--root', root], { cwd: root, encoding: 'utf8', timeout: INNER_RUN_LIMIT_MS });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('Stuck run: ');
      return run;
    };
    // A loaded machine can reach a short quiet period before the loop starts.
    let ticks = 30;
    let run = stuckRun(ticks);
    while (!existsSync(pids)) run = stuckRun(ticks *= 2);
    expect(run.stderr).toMatch(/Still running:[^]*loop\.test\.ts/);
    const started = startedPids();
    expect(started).toHaveLength(2);
    // A killed process answers until it is reaped.
    await vi.waitUntil(() => !started.some(isAlive), { timeout: INNER_RUN_LIMIT_MS });
  });
});

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
