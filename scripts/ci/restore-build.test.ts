import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ascending } from '../../src/astro-core/order-pure';
import { restoreBuild, type SavedBuild } from './restore-build';
import { field, stepsOf, stepWhere } from './workflow-steps-fixture';

describe('restoreBuild', () => {
  let dir: string;
  let root: string;
  let log: string[];
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const saved = (name: 'own' | 'main'): SavedBuild => {
    const files = { 'public/out.bin': name, [`build/${name}-only.json`]: name, 'public/tracked.json': `${name}'s old copy` };
    for (const [path, text] of Object.entries(files)) write(join(dir, name, path), text);
    const tar = join(dir, `${name}.tar`);
    execFileSync('tar', ['-cf', tar, '-C', join(dir, name), ...Object.keys(files)], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
    return { key: `${name}-key`, tar };
  };
  const text = (path: string): string => readFileSync(join(root, path), 'utf8');
  const restore = async (builds: readonly ('own' | 'main')[], stale: Record<string, number> = {}): Promise<string[]> => {
    const counted: string[] = [];
    await restoreBuild({
      root,
      own: builds.includes('own') ? saved('own') : null,
      main: builds.includes('main') ? saved('main') : null,
      countStale: async () => {
        const on = text('public/out.bin');
        expect(['own', 'main'].filter((name) => existsSync(join(root, `build/${name}-only.json`)))).toEqual([on]);
        counted.push(on);
        return stale[on];
      },
      log: (line) => log.push(line),
    });
    return counted;
  };
  const expectOnly = (chosen: 'own' | 'main'): void => {
    const other = chosen === 'own' ? 'main' : 'own';
    expect(text('public/out.bin')).toBe(chosen);
    expect(existsSync(join(root, `build/${chosen}-only.json`))).toBe(true);
    expect(existsSync(join(root, `build/${other}-only.json`))).toBe(false);
    expect(text('public/tracked.json')).toBe('committed');
    expect(log.at(-1)).toBe(`starting from ${chosen}-key`);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'restore-build-'));
    root = join(dir, 'root');
    log = [];
    write(join(root, 'public/tracked.json'), 'committed');
  });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it.each([
    ['its own, which leaves fewer stale', { own: 1, main: 4 }, 'own'],
    ["main's, which leaves fewer stale", { own: 5, main: 2 }, 'main'],
    ['its own on a tie', { own: 3, main: 3 }, 'own'],
  ] as const)('restores %s, and logs both counts', async (_, stale, chosen) => {
    expect((await restore(['own', 'main'], stale)).sort()).toEqual(['main', 'own']);
    expectOnly(chosen);
    expect(log[0]).toBe(`build steps left stale: ${stale.own} by this PR's own build (own-key), ${stale.main} by main's (main-key)`);
  });

  it.each(['own', 'main'] as const)('restores the %s build uncounted when it is the only one', async (only) => {
    expect(await restore([only])).toEqual([]);
    expectOnly(only);
  });

  it('restores nothing when there is neither', async () => {
    expect(await restore([])).toEqual([]);
    expect(existsSync(join(root, 'public/out.bin'))).toBe(false);
    expect(log).toEqual(['no saved build: starting cold']);
  });
});

const JOB_STEP_INDENT = 6;
const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/test.yml'), 'utf8');
const steps = stepsOf(workflow, JOB_STEP_INDENT);

describe("test.yml's data build restore", () => {
  const own = stepWhere(steps, /^id: own-build$/m);
  const moved = stepWhere(steps, /mv "\$RUNNER_TEMP\/data-build\.tar"/);
  const main = stepWhere(steps, /^id: main-build$/m);
  const restore = stepWhere(steps, /restore-build\.ts/);
  const build = stepWhere(steps, /pnpm run build:data/);
  const save = stepWhere(steps, /uses: actions\/cache\/save@/);

  it("asks for the PR's own build on the same main before any older one of its own", () => {
    expect(own).toMatch(/restore-keys: \|\n\s+\$\{\{ steps\.build-cache\.outputs\.own-same-main \}\}\n\s+\$\{\{ steps\.build-cache\.outputs\.own \}\}\n/);
  });

  it("fetches main's only when the PR has no build on the same main", () => {
    expect(field(main, 'if')).toBe("github.event_name == 'pull_request' && !startsWith(steps.own-build.outputs.cache-matched-key, steps.build-cache.outputs.own-same-main)");
    expect(field(main, 'restore-keys')).toBe('${{ steps.build-cache.outputs.main }}');
  });

  it("restores both from the saved path, the PR's moved aside before main's arrives", () => {
    expect([own, main].map((step) => field(step, 'path'))).toEqual([field(save, 'path'), field(save, 'path')]);
    const order = [own, moved, main, restore, build].map((step) => steps.indexOf(step));
    expect(order).toEqual([...order].sort(ascending));
  });

  it('hands each build over as its own key and tar', () => {
    expect(['OWN_KEY', 'MAIN_KEY'].map((key) => field(restore, key)))
      .toEqual([own, main].map((step) => `\${{ steps.${field(step, 'id')}.outputs.cache-matched-key }}`));
    expect(field(moved, 'run')).toBe('mv "$RUNNER_TEMP/data-build.tar" "$RUNNER_TEMP/own-build.tar"');
    expect(field(restore, 'run')).toMatch(/restore-build\.ts "\$OWN_KEY" "\$RUNNER_TEMP\/own-build\.tar" "\$MAIN_KEY" "\$RUNNER_TEMP\/data-build\.tar"$/);
  });
});

describe("test.yml's data build prune", () => {
  const prune = stepWhere(steps, /uses: \.\/\.github\/actions\/delete-caches/);
  const filter = /delete: >-\n([\s\S]+)$/.exec(prune)![1];
  const deleted = (keys: readonly string[]): string[] => {
    const entries = JSON.stringify(keys.map((key) => ({ id: key, key })));
    return execFileSync('jq', ['-r', filter], { input: entries, encoding: 'utf8' }).split('\n').filter(Boolean).sort();
  };

  it("lists the run's own ref, main's or a pull request's", () => {
    expect(field(prune, 'ref')).toBe('${{ github.ref }}');
  });

  it.each([
    ["main's", 'data-build-Linux-node1-py3-abc-main-', 'data-build-Linux-node2-py3-def-main-'],
    ["a pull request's, whichever main each was built on", 'data-build-Linux-node1-py3-abc-pr-0a1b-', 'data-build-Linux-node1-py3-abc-pr-9f8e-'],
  ])('keeps only the newest run and attempt of %s', (_, one, other) => {
    expect(deleted([`${one}100-2`, `${other}99-3`, `${other}100-1`])).toEqual([`${other}99-3`, `${other}100-1`].sort());
  });
});
