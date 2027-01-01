// pnpm run stales [<ref>…]: the build steps landing this branch makes every other branch rerun. See README.md#files.

import { MAIN_REF, mergeBase } from '../util/git-provenance';
import { REPO_ROOT } from '../util/paths';
import { folderReads } from '../util/step-inputs';
import { downstreamOf, stalesLine, staleSteps } from './stale-steps';
import { loadedRepoTable } from './step-table/repo-table';

export async function main(): Promise<void> {
  const bases = [MAIN_REF, ...process.argv.slice(2)].map((ref) => mergeBase(ref));
  const table = await loadedRepoTable();
  const stale = await staleSteps(table, { bases, root: REPO_ROOT, folderReads });
  console.log(stalesLine(stale, downstreamOf(table, [...stale.keys()])));
  for (const [step, files] of stale) console.log(`  ${step}: ${files.join(' ')}`);
}
