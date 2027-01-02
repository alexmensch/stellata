// build-seed.sh against a stub bd and a stub checkout whose build:data flags any overlap and waits while a hold file exists, through heavy.sh on a private queue.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { logLines, OUTLASTS_ANY_STOP_S, queueEntries, signalSelf, until } from './run-queue-fixture';

const STUB = `echo $$ >> pids
echo "$*" > args
for pid in $(cat pids); do
  [ "$pid" != $$ ] && kill -0 "$pid" 2>/dev/null && echo overlap >> log
done
echo start >> log
while [ -e hold ]; do sleep 0.05; done
sleep "$STUB_SECONDS"
echo done >> log
exit "\${STUB_EXIT:-0}"
`;

const BD_STUB = `#!/bin/sh
echo "$*" >> bd-calls
sleep "\${SYNC_SECONDS:-0}"
exit "\${SYNC_EXIT:-0}"
`;
const SYNC_FAILED = 75;

interface Run {
  code: number | null;
  stdout: string;
}

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'build-seed-'));
  mkdirSync(join(dir, 'scripts'));
  copyFileSync(join(__dirname, 'build-seed.sh'), join(dir, 'scripts', 'build-seed.sh'));
  copyFileSync(join(__dirname, 'heavy.sh'), join(dir, 'scripts', 'heavy.sh'));
  copyFileSync(join(__dirname, 'run-queue.sh'), join(dir, 'scripts', 'run-queue.sh'));
  writeFileSync(join(dir, 'stub.sh'), STUB);
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin', 'bd'), BD_STUB);
  chmodSync(join(dir, 'bin', 'bd'), 0o755);
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    scripts: { 'worktree:include': 'echo written >> include; exit "${INCLUDE_EXIT:-0}"', 'build:data': 'sh stub.sh' },
  }));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function startSeed(seconds: number, exit = 0, includeExit = 0, env: NodeJS.ProcessEnv = {}) {
  const child = spawn('bash', [join(dir, 'scripts', 'build-seed.sh')], {
    env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, STUB_SECONDS: String(seconds), STUB_EXIT: String(exit), INCLUDE_EXIT: String(includeExit), HEAVY_DIR: join(dir, 'heavy'), HEAVY_POLL_S: '0.1', HEAVY_LOAD_CMD: 'echo 0', ...env },
  });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  const done = new Promise<Run>((resolve) => child.on('close', (code) => resolve({ code, stdout })));
  return { child, done };
}

const seed = (...args: Parameters<typeof startSeed>): Promise<Run> => startSeed(...args).done;

const log = (): string[] => logLines(dir);
const bdCalls = (): string[] => {
  const path = join(dir, 'bd-calls');
  return existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n') : [];
};
const entries = (): string[] => queueEntries(join(dir, 'build', 'build-seed'));

describe('build-seed.sh', () => {
  it("returns the build's exit status and leaves no entry", async () => {
    const run = await seed(0, 3);
    expect(run.code).toBe(3);
    expect(entries()).toEqual([]);
  });

  it('writes the worktree include before building, and a failed write builds nothing', async () => {
    expect((await seed(0)).code).toBe(0);
    expect(readFileSync(join(dir, 'include'), 'utf8')).toBe('written\n');
    expect(log()).toEqual(['start', 'done']);
    rmSync(join(dir, 'log'));
    expect((await seed(0, 0, 4)).code).toBe(4);
    expect(readdirSync(dir)).not.toContain('log');
    expect(entries()).toEqual([]);
  });

  it('only checks committed files, so a seed never rewrites one on main', async () => {
    await seed(0);
    expect(readFileSync(join(dir, 'args'), 'utf8')).toBe('--verify-committed\n');
  });

  it("stops an older run's build before starting its own", async () => {
    const older = seed(10);
    await until(() => log().includes('start'));
    const [a, b] = await Promise.all([older, seed(0)]);
    expect(a.code).toBe(0);
    expect(a.stdout).toContain('superseded by a newer build:seed');
    expect(b.code).toBe(0);
    expect(log()).toEqual(['start', 'start', 'done']);
    expect(entries()).toEqual([]);
  });

  it('never runs two builds at once when several start together', async () => {
    const hold = join(dir, 'hold');
    writeFileSync(hold, '');
    const runs = [startSeed(1), startSeed(1), startSeed(1)];
    const joined = new Set<number>();
    await until(() => {
      const registered = entries();
      runs.forEach(({ child }, i) => {
        if (child.exitCode !== null || registered.some((name) => name.endsWith(`.${child.pid}`))) joined.add(i);
      });
      return joined.size === runs.length;
    });
    rmSync(hold);
    const ended = await Promise.all(runs.map((run) => run.done));
    expect(ended.map((run) => run.code)).toEqual([0, 0, 0]);
    expect(log()).not.toContain('overlap');
    expect(log().at(-1)).toBe('done');
    expect(entries()).toEqual([]);
  });

  it('a run stopped the moment it launches its build leaves no build running', async () => {
    signalSelf(join(dir, 'scripts', 'build-seed.sh'), 'after', /^\{ .*\} &$/m);
    const run = await seed(OUTLASTS_ANY_STOP_S);
    expect(run.stdout).toContain('superseded by a newer build:seed');
    expect(log()).not.toContain('done');
    expect(entries()).toEqual([]);
  });

  it('a run stopped before it registers says so and builds nothing', async () => {
    signalSelf(join(dir, 'scripts', 'build-seed.sh'), 'before', /^me=\$\(queue_locked .*$/m);
    const run = await seed(0);
    expect(run).toEqual({ code: 0, stdout: 'build:seed: superseded by a newer build:seed\n' });
    expect(log()).toEqual([]);
    expect(entries()).toEqual([]);
  });

  it('kills a build that ignores TERM, though pnpm runs it in a process group of its own', async () => {
    writeFileSync(join(dir, 'stub.sh'), `trap '' TERM\necho start >> log\nsleep ${OUTLASTS_ANY_STOP_S}\necho done >> log\n`);
    const { child, done } = startSeed(0, 0, 0, { STOP_WAIT_S: '2' });
    await until(() => log().includes('start'));
    child.kill('SIGTERM');
    expect((await done).stdout).toContain('superseded by a newer build:seed');
    expect(log()).toEqual(['start']);
  });

  it('has pushed the beads database when stopped with its build still queued', async () => {
    const { child, done } = startSeed(0, 0, 0, { HEAVY_LOAD_CMD: 'echo 999999' });
    await until(() => queueEntries(join(dir, 'heavy')).length === 1);
    child.kill('SIGTERM');
    await done;
    expect(bdCalls()).toEqual(['dolt push']);
    expect(log()).toEqual([]);
  });

  it('still builds after a failed push, then names it and exits with its own status', async () => {
    const run = await seed(0, 0, 0, { SYNC_EXIT: '5' });
    expect(run.code).toBe(SYNC_FAILED);
    expect(run.stdout).toContain('beads sync failed: bd dolt push exited 5');
    expect(log()).toEqual(['start', 'done']);
    expect(entries()).toEqual([]);
  });

  it('gives up on a push that hangs, and still builds', async () => {
    const run = await seed(0, 0, 0, { SYNC_SECONDS: String(OUTLASTS_ANY_STOP_S), SYNC_TIMEOUT_S: '1' });
    expect(run.code).toBe(SYNC_FAILED);
    expect(log()).toEqual(['start', 'done']);
  });

  it("names a failed push and keeps the build's status when both fail", async () => {
    const run = await seed(0, 3, 0, { SYNC_EXIT: '5' });
    expect(run.code).toBe(3);
    expect(run.stdout).toContain('beads sync failed');
  });

  it("stops an older run's push, and the newer run pushes", async () => {
    const older = seed(0, 0, 0, { SYNC_SECONDS: String(OUTLASTS_ANY_STOP_S) });
    await until(() => bdCalls().length === 1);
    const [a, b] = await Promise.all([older, seed(0)]);
    expect(a.stdout).toContain('superseded by a newer build:seed');
    expect([a.code, b.code]).toEqual([0, 0]);
    expect(bdCalls()).toEqual(['dolt push', 'dolt push']);
    expect(log()).toEqual(['start', 'done']);
  });

  it('removes and ignores an entry whose run is dead', async () => {
    const dead = spawnSync('true').pid;
    mkdirSync(join(dir, 'build', 'build-seed'), { recursive: true });
    writeFileSync(join(dir, 'build', 'build-seed', `1.${dead}`), '');
    const run = await seed(0);
    expect(run.code).toBe(0);
    expect(log()).toEqual(['start', 'done']);
    expect(entries()).toEqual([]);
  });
});
