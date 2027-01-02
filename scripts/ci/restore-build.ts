// Restores the saved data build that leaves fewer build steps stale: the pull request's own or main's. See README.md#the-data-build-cache.

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildFreshness } from '../pipeline/freshness';
import { pipelineTree } from '../pipeline/pipeline-tree';
import { loadedRepoTable } from '../pipeline/step-table/repo-table';
import { isBuild } from '../pipeline/step-table/step-table-pure';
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
  readonly countStale: () => Promise<number>;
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

async function staleUnder(options: RestoreOptions, build: SavedBuild): Promise<number> {
  const extracted = extract(options.root, build);
  try {
    return await options.countStale();
  } finally {
    for (const name of extracted) rmSync(resolve(options.root, name));
  }
}

async function choose(options: RestoreOptions): Promise<SavedBuild | null> {
  const { own, main, log } = options;
  if (own === null || main === null) return own ?? main;
  const stale = { own: await staleUnder(options, own), main: await staleUnder(options, main) };
  log(`build steps left stale: ${stale.own} by this PR's own build (${own.key}), ${stale.main} by main's (${main.key})`);
  return stale.main < stale.own ? main : own;
}

export async function restoreBuild(options: RestoreOptions): Promise<void> {
  const chosen = await choose(options);
  if (chosen === null) {
    options.log('no saved build: starting cold');
    return;
  }
  extract(options.root, chosen);
  options.log(`starting from ${chosen.key}`);
}

/** Loads the table itself: the files a step reads depend on which build is on disk. */
async function countStaleOnDisk(): Promise<number> {
  const tree = pipelineTree(REPO_ROOT);
  const { steps } = await loadedRepoTable();
  return [...steps.values()].filter((resolved) => isBuild(resolved.step)
    && buildFreshness(resolved.step, resolved, tree).freshness.kind === 'stale').length;
}

/** An empty key is a cache that held no such build. */
const savedBuild = (key: string | undefined, tar: string): SavedBuild | null => (key ? { key, tar } : null);

export async function main(): Promise<void> {
  const [ownTar, mainTar] = process.argv.slice(2);
  if (mainTar === undefined) throw new Error('usage: OWN_KEY=… MAIN_KEY=… restore-build.ts <own tar> <main tar>');
  await restoreBuild({
    root: REPO_ROOT,
    own: savedBuild(process.env.OWN_KEY, ownTar),
    main: savedBuild(process.env.MAIN_KEY, mainTar),
    countStale: countStaleOnDisk,
    log: (line) => console.log(line),
  });
}
