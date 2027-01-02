// Every git-ignored file a lineage-writing step reads is one a stage header records. See baseline/README.md#the-verdict--one-map-comparison.

import { relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { loadedRepoTable } from '../../pipeline/step-table/repo-table';
import { ignoredPaths } from '../../util/build-stamp';
import { REPO_ROOT } from '../../util/paths';
import { LINEAGE_STAGES } from './lineage-stages';
import { LINEAGE_REPO_LAYOUT, stageFile, stageHeaderFile } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

describe('the git-ignored inputs of a step that writes lineage', () => {
  it('are all lineage files, so each has a recorded hash at the merge-base', async () => {
    const { steps } = await loadedRepoTable();
    const headers = new Set(LINEAGE_STAGES.map(({ spec }) => stageHeaderFile(LINEAGE_REPO_LAYOUT.current, spec.stage)));
    const recorded = new Set(LINEAGE_STAGES.flatMap(({ spec }) => spec.files.map((stem) => stageFile(LINEAGE_REPO_LAYOUT.current, stem))));
    const repoRelative = (paths: readonly string[]) => paths.map((path) => relative(REPO_ROOT, path));
    const writers = [...steps.values()].filter(({ outputs }) => repoRelative(outputs.files).some((file) => headers.has(file)));
    const ignored = new Map(writers.map(({ step, reads }) => [step.name, [...ignoredPaths(repoRelative(reads), REPO_ROOT)]]));

    expect(ignored.get('build:catalog')).toContain(stageFile(LINEAGE_REPO_LAYOUT.current, 'pairs'));
    expect([...ignored].flatMap(([step, paths]) => paths.filter((path) => !recorded.has(path)).map((path) => `${step}: ${path}`))).toEqual([]);
  });
});
