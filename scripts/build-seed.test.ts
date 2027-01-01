// build-seed.sh against a stub checkout whose build:data flags any overlap and waits while a hold file exists, through heavy.sh on a private queue.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OUTLASTS_ANY_STOP_S, signalSelf } from './run-queue-fixture';

const STUB = `trap 'rmdir live; exit 143' TERM
mkdir live 2>/dev/null || echo overlap >> log
echo start >> log
while [ -e hold ]; do sleep 0.05; done
sleep "$STUB_SECONDS" & wait $!
rmdir live
echo done >> log
exit "\${STUB_EXIT:-0}"
`;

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
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    scripts: { 'worktree:include': 'echo written >> include; exit "${INCLUDE_EXIT:-0}"', 'build:data': 'sh stub.sh' },
  }));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function startSeed(seconds: number, exit = 0, includeExit = 0, env: NodeJS.ProcessEnv = {}) {
  const child = spawn('bash', [join(dir, 'scripts', 'build-seed.sh')], {
    env: { ...process.env, STUB_SECONDS: String(seconds), STUB_EXIT: String(exit), INCLUDE_EXIT: String(includeExit), HEAVY_DIR: join(dir, 'heavy'), HEAVY_POLL_S: '0.1', HEAVY_LOAD_CMD: 'echo 0', ...env },
  });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  const done = new Promise<Run>((resolve) => child.on('close', (code) => resolve({ code, stdout })));
  return { child, done };
}

const seed = (...args: Parameters<typeof startSeed>): Promise<Run> => startSeed(...args).done;

const log = (): string[] => {
  const path = join(dir, 'log');
  return existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n') : [];
};
const entries = (): string[] => readdirSync(join(dir, 'build', 'build-seed')).filter((name) => name !== '.lock');

async function until(pred: () => boolean): Promise<void> {
  while (!pred()) await new Promise((r) => setTimeout(r, 20));
}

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
      const registered = existsSync(join(dir, 'build', 'build-seed')) ? entries() : [];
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
