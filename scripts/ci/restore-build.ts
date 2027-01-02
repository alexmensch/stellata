// Restores the saved data build that leaves fewer build steps stale: the pull request's own or main's. See README.md#the-data-build-cache.

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { launchArgs, tsxCommand } from '../pipeline/processes';
import { REPO_ROOT } from '../util/paths';

export interface SavedBuild {
  readonly key: string;
  readonly tar: string;
}

export interface RestoreOptions {
  readonly root: string;
  readonly own: SavedBuild | null;
  readonly main: SavedBuild | null;
  /** How many build steps the files now under `root` leave stale. */
  readonly countStale: () => number;
  readonly log: (line: string) => void;
}

/** Extracts only the files `root` lacks, so a tracked file is never replaced, and returns them. */
function extract(root: string, { tar }: SavedBuild): string[] {
  const names = execFileSync('tar', ['-tf', tar], { encoding: 'utf8' }).split('\n')
    .filter((name) => name !== '' && !existsSync(resolve(root, name)));
  if (names.length > 0) {
    const list = `${tar}.names`;
    writeFileSync(list, names.map((name) => `${name}\0`).join(''));
    execFileSync('tar', ['-xf', tar, '-C', root, '--null', '-T', list]);
  }
  return names;
}

function staleUnder(options: RestoreOptions, build: SavedBuild): number {
  const extracted = extract(options.root, build);
  try {
    return options.countStale();
  } finally {
    for (const name of extracted) rmSync(resolve(options.root, name));
  }
}

function choose(options: RestoreOptions): SavedBuild | null {
  const { own, main, log } = options;
  if (own === null || main === null) return own ?? main;
  const stale = { own: staleUnder(options, own), main: staleUnder(options, main) };
  log(`build steps left stale: ${stale.own} by this PR's own build (${own.key}), ${stale.main} by main's (${main.key})`);
  return stale.main < stale.own ? main : own;
}

export function restoreBuild(options: RestoreOptions): void {
  const chosen = choose(options);
  if (chosen === null) {
    options.log('no saved build: starting cold');
    return;
  }
  extract(options.root, chosen);
  options.log(`starting from ${chosen.key}`);
}

/** A process of its own per count: the step table reads the disk as it loads. */
function countStaleOnDisk(): number {
  const [command, args] = tsxCommand(launchArgs('scripts/ci/stale-count.ts'));
  const printed = execFileSync(command, args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
  if (!/^\d+$/.test(printed)) throw new Error(`stale-count.ts printed no count: ${printed}`);
  return Number(printed);
}

/** An empty key is a cache that held no such build. */
const savedBuild = (key: string | undefined, tar: string): SavedBuild | null => (key ? { key, tar } : null);

export function main(): void {
  const [ownTar, mainTar] = process.argv.slice(2);
  if (mainTar === undefined) throw new Error('usage: OWN_KEY=… MAIN_KEY=… restore-build.ts <own tar> <main tar>');
  restoreBuild({
    root: REPO_ROOT,
    own: savedBuild(process.env.OWN_KEY, ownTar),
    main: savedBuild(process.env.MAIN_KEY, mainTar),
    countStale: countStaleOnDisk,
    log: (line) => console.log(line),
  });
}
