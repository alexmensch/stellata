// build-seed.sh against a stub checkout whose build:data is a sleep that flags any overlap, through heavy.sh on a private queue.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHILD_WAIT_MS } from './util/stuck-run/stuck-run';

const STUB = `mkdir live 2>/dev/null || echo overlap >> log
echo start >> log
trap 'rmdir live; exit 143' TERM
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

function seed(seconds: number, exit = 0, includeExit = 0): Promise<Run> {
  const child = spawn('bash', [join(dir, 'scripts', 'build-seed.sh')], {
    timeout: CHILD_WAIT_MS,
    env: { ...process.env, STUB_SECONDS: String(seconds), STUB_EXIT: String(exit), INCLUDE_EXIT: String(includeExit), HEAVY_DIR: join(dir, 'heavy'), HEAVY_POLL_S: '0.1', HEAVY_LOAD_CMD: 'echo 0' },
  });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  return new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout })));
}

const log = (): string[] => readFileSync(join(dir, 'log'), 'utf8').trim().split('\n');
const entries = (): string[] => readdirSync(join(dir, 'build', 'build-seed')).filter((name) => name !== '.lock');

const untilStarted = () => vi.waitUntil(() => existsSync(join(dir, 'log')) && log().includes('start'), { timeout: CHILD_WAIT_MS });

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
    await untilStarted();
    const [a, b] = await Promise.all([older, seed(0)]);
    expect(a.code).toBe(0);
    expect(a.stdout).toContain('superseded by a newer build:seed');
    expect(b.code).toBe(0);
    expect(log()).toEqual(['start', 'start', 'done']);
    expect(entries()).toEqual([]);
  });

  it('never runs two builds at once when several start together', async () => {
    const runs = await Promise.all([seed(1), seed(1), seed(1)]);
    expect(runs.map((r) => r.code)).toEqual([0, 0, 0]);
    expect(log()).not.toContain('overlap');
    expect(log().filter((line) => line === 'done')).toHaveLength(1);
    expect(entries()).toEqual([]);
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
