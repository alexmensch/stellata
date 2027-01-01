// pnpm run stales [<base>]: the build steps landing this branch makes every other branch rerun. See README.md#files.

import { REPO_ROOT } from '../util/paths';
import { entryClosure } from '../util/import-closure';
import { gitIn, MAIN_REF } from '../util/git-provenance';
import { declaredInputs, isRead } from '../util/sources/declared-inputs';
import { changedFiles, downstreamOf, stalesLine, staleSteps } from './stale-steps';
import { loadedRepoTable } from './step-table/repo-table';

async function sourcesOf(entry: string): Promise<string[]> {
  return (await declaredInputs(await entryClosure([entry]))).filter(isRead)
    .flatMap(({ value }) => (value.kind === 'source' ? [value.file] : []));
}

export async function main(): Promise<void> {
  const [ref = MAIN_REF] = process.argv.slice(2);
  const base = gitIn(REPO_ROOT, 'merge-base', ref, 'HEAD');
  const table = await loadedRepoTable();
  const stale = await staleSteps(table, changedFiles(base, REPO_ROOT), { base, root: REPO_ROOT, sourcesOf });
  console.log(stalesLine(stale, downstreamOf(table, [...stale.keys()])));
  for (const [step, files] of stale) console.log(`  ${step}: ${files.join(' ')}`);
}
