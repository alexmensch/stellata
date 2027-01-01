// pnpm run stales [<ref>…]: the build steps landing this branch makes every other branch rerun. See README.md#files.

import { MAIN_REF, mergeBase } from '../util/git-provenance';
import { REPO_ROOT } from '../util/paths';
import { folderReads } from '../util/step-inputs';
import { downstreamOf, stalesLine, staleSteps, withoutBranch } from './stale-steps';
import { loadedRepoTable } from './step-table/repo-table';

export async function main(): Promise<void> {
  const base = withoutBranch([MAIN_REF, ...process.argv.slice(2)].map((ref) => mergeBase(ref)), REPO_ROOT);
  const table = await loadedRepoTable();
  const stale = await staleSteps(table, { base, root: REPO_ROOT, folderReads });
  console.log(stalesLine(stale, downstreamOf(table, [...stale.keys()])));
  for (const [step, files] of stale) console.log(`  ${step}: ${files.join(' ')}`);
}
