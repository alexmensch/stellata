import { describe } from 'vitest';

import { pipelineTree } from '../../pipeline/pipeline-tree';
import { loadDeclaredOutputs } from '../../pipeline/step-table/load-table';
import { MANUAL_STEPS } from '../../pipeline/step-table/manual-step-outputs';
import { REPO_ROOT } from '../../util/paths';
import type { IncrementalPull } from './pull';
import { heldTableCases } from './recorded-reply';

const TREE = pipelineTree(REPO_ROOT);

/** The part of `pull()`'s answer a static and a phased pull share. */
type Declared = Pick<IncrementalPull<string>, 'tables' | 'outputs'> & { readonly incremental: { readonly table: string } };

const INCREMENTAL = (await Promise.all(MANUAL_STEPS.map(async (step) => {
  if (step.kind !== 'pull' || step.language !== 'ts') return [];
  const { files } = await loadDeclaredOutputs(step.outputs, TREE);
  if (!('asked' in files)) return [];
  const { pull } = await import(TREE.abs(step.entry)) as { pull?: () => Declared };
  if (pull === undefined) throw new Error(`${step.entry} declares an asked output, so it must export its pull`);
  const [table] = Object.entries(files).filter(([key]) => key !== 'asked').map(([, file]) => file);
  return [{ name: step.name, file: TREE.rel(table), pull }];
}))).flat();

describe.each(INCREMENTAL)('$name\'s committed table', ({ name, file, pull }) => {
  heldTableCases(name, file, () => {
    const { tables, incremental } = pull();
    return tables[incremental.table];
  });
});
