// heavy.sh against a private queue folder, a stub command that logs overlap, and a load read from a file.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OUTLASTS_ANY_STOP_S, signalSelfAfterLaunch } from './run-queue-fixture';

const HEAVY = join(__dirname, 'heavy.sh');

const STUB = `echo "start $1" >> log
if [ "$2" = hold ]; then until [ -e "release-$1" ]; do sleep 0.05; done; else sleep "$2"; fi
echo "done $1" >> log
exit "\${3:-0}"
`;

interface Run {
  code: number | null;
  stderr: string;
}

let dir: string;
let queue: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'heavy-'));
  queue = join(dir, 'queue');
  mkdirSync(queue);
  writeFileSync(join(dir, 'stub.sh'), STUB);
  writeFileSync(join(dir, 'load'), '0.5');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

interface Opts {
  slots?: number;
  exit?: number;
  loadWaitS?: number;
  landing?: boolean;
  loadFile?: string;
  script?: string;
}

function heavy(label: string, seconds: number | 'hold', opts: Opts = {}) {
  const child = spawn('bash', [opts.script ?? HEAVY, ...(opts.landing ? ['--landing'] : []), 'sh', 'stub.sh', label, String(seconds), String(opts.exit ?? 0)], {
    cwd: dir,
    env: {
      ...process.env,
      HEAVY_DIR: queue,
      HEAVY_SLOTS: String(opts.slots ?? 1),
      HEAVY_CORES: '4',
      HEAVY_POLL_S: '0.1',
      HEAVY_LOAD_WAIT_S: String(opts.loadWaitS ?? 600),
      HEAVY_LOAD_CMD: `cat ${join(dir, opts.loadFile ?? 'load')}`,
    },
  });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const done = new Promise<Run>((resolve) => child.on('close', (code) => resolve({ code, stderr })));
  return { child, done };
}

const log = (): string[] => {
  try {
    return readFileSync(join(dir, 'log'), 'utf8').trim().split('\n');
  } catch {
    return [];
  }
};
const peak = (): number => {
  let live = 0;
  return Math.max(...log().map((l) => (live += l.startsWith('start') ? 1 : -1)));
};
const tickets = (): string[] => readdirSync(queue).filter((name) => name !== '.lock');
const release = (label: string) => writeFileSync(join(dir, `release-${label}`), '');
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(pred: () => boolean): Promise<void> {
  while (!pred()) await pause(50);
}

describe('heavy.sh', () => {
  it("returns the command's exit status and frees its slot", async () => {
    const run = await heavy('a', 0, { exit: 3 }).done;
    expect(run.code).toBe(3);
    expect(log()).toEqual(['start a', 'done a']);
    expect(tickets()).toEqual([]);
  });

  it('a waiter blocks until the holder exits, and holders start in arrival order', async () => {
    const a = heavy('a', 1);
    await until(() => log().length > 0);
    const b = heavy('b', 0);
    await until(() => tickets().length === 2);
    const c = heavy('c', 0);
    await Promise.all([a.done, b.done, c.done]);
    expect(log()).toEqual(['start a', 'done a', 'start b', 'done b', 'start c', 'done c']);
    expect(tickets()).toEqual([]);
  });

  it('runs at most HEAVY_SLOTS commands at once', async () => {
    const runs = [heavy('a', 1, { slots: 2 }), heavy('b', 1, { slots: 2 }), heavy('c', 1, { slots: 2 })];
    await Promise.all(runs.map((r) => r.done));
    expect(peak()).toBe(2);
    expect(tickets()).toEqual([]);
  });

  it('never admits more than HEAVY_SLOTS when many arrive together', async () => {
    const runs = Array.from({ length: 8 }, (_, i) => heavy(`r${i}`, 0.3, { slots: 2 }));
    await Promise.all(runs.map((r) => r.done));
    expect(peak()).toBe(2);
    expect(tickets()).toEqual([]);
  });

  it("clears a dead holder's ticket", async () => {
    const dead = spawnSync('true').pid;
    writeFileSync(join(queue, `1000000000000000000.${dead}`), 'gone');
    const run = await heavy('a', 0).done;
    expect(run.code).toBe(0);
    expect(run.stderr).toContain(`clearing the dead holder ${dead}`);
    expect(tickets()).toEqual([]);
  });

  it('a holder waits while load is at or above the core count', async () => {
    writeFileSync(join(dir, 'load'), '4.0');
    const a = heavy('a', 0);
    await pause(1000);
    expect(log()).toEqual([]);
    writeFileSync(join(dir, 'load'), '3.9');
    expect((await a.done).code).toBe(0);
    expect(log()).toEqual(['start a', 'done a']);
  });

  it('runs anyway once the load wait runs out', async () => {
    writeFileSync(join(dir, 'load'), '9');
    const run = await heavy('a', 0, { loadWaitS: 0 }).done;
    expect(run.code).toBe(0);
    expect(run.stderr).toContain('running anyway');
    expect(log()).toEqual(['start a', 'done a']);
  });

  it.each([
    ['SIGTERM', 143],
    ['SIGINT', 130],
    ['SIGHUP', 129],
  ] as const)('%s on a running holder stops every process it started and frees its slot', async (signal, code) => {
    const marker = `30.${process.pid}${Math.floor(Math.random() * 1e6)}`;
    const a = heavy('a', Number(marker));
    await until(() => log().length > 0);
    a.child.kill(signal);
    expect((await a.done).code).toBe(code);
    expect(tickets()).toEqual([]);
    expect(spawnSync('pgrep', ['-f', `sleep ${marker}`]).status).toBe(1);
  });

  it('a holder stopped the moment it launches its command leaves nothing running', async () => {
    const script = join(dir, 'heavy.sh');
    copyFileSync(HEAVY, script);
    copyFileSync(join(__dirname, 'run-queue.sh'), join(dir, 'run-queue.sh'));
    signalSelfAfterLaunch(script, /^"\$@" &$/m);
    expect((await heavy('a', OUTLASTS_ANY_STOP_S, { script }).done).code).toBe(143);
    expect(log()).not.toContain('done a');
    expect(tickets()).toEqual([]);
  });

  it('a waiter stopped by TERM leaves the queue', async () => {
    const a = heavy('a', 1);
    await until(() => log().length > 0);
    const b = heavy('b', 0);
    await until(() => tickets().length === 2);
    b.child.kill('SIGTERM');
    expect((await b.done).code).toBe(143);
    await a.done;
    expect(log()).toEqual(['start a', 'done a']);
    expect(tickets()).toEqual([]);
  });

  describe('--landing', () => {
    const queued = async (count: number, ...args: Parameters<typeof heavy>) => {
      const run = heavy(...args);
      await until(() => tickets().length === count);
      return run;
    };
    const started = (label: string) => until(() => log().includes(`start ${label}`));

    it('queued last, starts before every waiter and never stops the running job', async () => {
      const a = heavy('a', 'hold');
      await started('a');
      const b = await queued(2, 'b', 0);
      const c = await queued(3, 'c', 0);
      const l = await queued(4, 'l', 0, { landing: true });
      release('a');
      const runs = await Promise.all([a, b, c, l].map((r) => r.done));
      expect(runs.map((r) => r.code)).toEqual([0, 0, 0, 0]);
      expect(log()).toEqual(['start a', 'done a', 'start l', 'done l', 'start b', 'done b', 'start c', 'done c']);
      expect(tickets()).toEqual([]);
    });

    it('takes the next of two slots and keeps the limit', async () => {
      const a = heavy('a', 'hold', { slots: 2 });
      await started('a');
      const b = heavy('b', 'hold', { slots: 2 });
      await started('b');
      const c = await queued(3, 'c', 0.5, { slots: 2 });
      const l = await queued(4, 'l', 1, { slots: 2, landing: true });
      release('a');
      await started('c');
      release('b');
      await Promise.all([a, b, c, l].map((r) => r.done));
      expect(log().filter((line) => line.startsWith('start'))).toEqual(['start a', 'start b', 'start l', 'start c']);
      expect(peak()).toBe(2);
    });

    it('waiting on load with slots free, is not overtaken by a job whose load check would pass', async () => {
      writeFileSync(join(dir, 'load-b'), '9');
      writeFileSync(join(dir, 'load-l'), '9');
      const b = await queued(1, 'b', 0, { slots: 2, loadFile: 'load-b' });
      const l = await queued(2, 'l', 0, { slots: 2, loadFile: 'load-l', landing: true });
      writeFileSync(join(dir, 'load-b'), '0');
      await pause(1000);
      expect(log()).toEqual([]);
      writeFileSync(join(dir, 'load-l'), '0');
      await Promise.all([b.done, l.done]);
      expect(log()[0]).toBe('start l');
    });

    it('landing jobs keep arrival order among themselves', async () => {
      const a = heavy('a', 'hold');
      await started('a');
      const b = await queued(2, 'b', 0);
      const l1 = await queued(3, 'l1', 0, { landing: true });
      const l2 = await queued(4, 'l2', 0, { landing: true });
      release('a');
      await Promise.all([a, b, l1, l2].map((r) => r.done));
      expect(log().filter((line) => line.startsWith('start'))).toEqual(['start a', 'start l1', 'start l2', 'start b']);
    });

    it('passes a job still waiting on load, which then counts the jobs running behind it', async () => {
      writeFileSync(join(dir, 'load-x'), '9');
      const x = await queued(1, 'x', 0, { slots: 2, loadFile: 'load-x' });
      const y = heavy('y', 'hold', { slots: 2 });
      await started('y');
      const l = heavy('l', 'hold', { slots: 2, landing: true });
      await started('l');
      writeFileSync(join(dir, 'load-x'), '0');
      await pause(1000);
      expect(log()).toEqual(['start y', 'start l']);
      release('l');
      await started('x');
      release('y');
      await Promise.all([x, y, l].map((r) => r.done));
      expect(peak()).toBe(2);
    });

    it('a dead landing ticket is cleared and holds nobody back', async () => {
      const a = heavy('a', 'hold');
      await started('a');
      const b = await queued(2, 'b', 0);
      const l = await queued(3, 'l', 0, { landing: true });
      expect(tickets().sort()[0]).toMatch(new RegExp(`^0\\d+\\.${l.child.pid}$`));
      l.child.kill('SIGKILL');
      await l.done;
      release('a');
      await Promise.all([a.done, l.done]);
      expect((await b.done).stderr).toContain(`clearing the dead holder ${l.child.pid}`);
      expect(log()).toEqual(['start a', 'done a', 'start b', 'done b']);
      expect(tickets()).toEqual([]);
    });

    it('joins in arrival order while a ticket from an older heavy.sh is live', async () => {
      const older = spawn('bash', ['-c', 'sleep 30; :', 'heavy.sh'], { stdio: 'ignore' });
      writeFileSync(join(queue, `1000000000000000000.${older.pid}`), 'pnpm test\n');
      const b = await queued(2, 'b', 0);
      const l = await queued(3, 'l', 0, { landing: true });
      older.kill('SIGKILL');
      expect((await l.done).stderr).toContain('joins in arrival order');
      await b.done;
      expect(log()).toEqual(['start b', 'done b', 'start l', 'done l']);
    });

    it('joins behind a landing job that joined in arrival order, once the older ticket is gone', async () => {
      const older = spawn('bash', ['-c', 'sleep 30; :', 'heavy.sh'], { stdio: 'ignore' });
      const a = heavy('a', 'hold');
      await started('a');
      writeFileSync(join(queue, `1000000000000000000.${older.pid}`), 'pnpm test\n');
      const l1 = await queued(3, 'l1', 0, { landing: true });
      older.kill('SIGKILL');
      await new Promise((resolve) => older.on('close', resolve));
      rmSync(join(queue, `1000000000000000000.${older.pid}`));
      const l2 = await queued(3, 'l2', 0, { landing: true });
      release('a');
      await Promise.all([a, l1, l2].map((r) => r.done));
      expect(log().filter((line) => line.startsWith('start'))).toEqual(['start a', 'start l1', 'start l2']);
    });
  });
});
