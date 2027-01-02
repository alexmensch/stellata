// Prints how many build steps the files on disk leave stale, by their stamps. See README.md#the-data-build-cache.

import { buildFreshness } from '../pipeline/freshness';
import { pipelineTree } from '../pipeline/pipeline-tree';
import { loadedRepoTable } from '../pipeline/step-table/repo-table';
import { isBuild } from '../pipeline/step-table/step-table-pure';
import { REPO_ROOT } from '../util/paths';

export async function main(): Promise<void> {
  const tree = pipelineTree(REPO_ROOT);
  const { steps } = await loadedRepoTable();
  const stale = [...steps.values()].filter((resolved) => isBuild(resolved.step)
    && buildFreshness(resolved.step, resolved, tree).freshness.kind === 'stale');
  console.log(stale.length);
}
