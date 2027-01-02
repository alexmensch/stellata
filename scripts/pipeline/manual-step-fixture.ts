// Test support: a TypeScript manual step written under a fixture root, loaded alone, recorded through record.ts and judged.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { declareOutputs } from '../util/emit-artifacts';
import { REPO_ROOT } from '../util/paths';
import { stepFileName } from '../util/stamp-path-pure';
import { manualDescription, manualFreshness, type ManualFreshness } from './freshness';
import { pipelineTree } from './pipeline-tree';
import type { Rerun } from './record-args-pure';
import { recordStep, type RecordOutcome } from './record-step';
import { loadTable } from './step-table/load-table';
import type { ManualKind, ManualStep, StepEntry } from './step-table/step-table-pure';

export interface TsManualFixture {
  readonly step: ManualStep;
  readonly record: (rerun?: Rerun) => Promise<RecordOutcome>;
  readonly freshness: () => ManualFreshness;
}

export interface TsManualSpec {
  readonly name: string;
  readonly kind: ManualKind;
  /** The entry module's source: exports `main`, and `describe` when the kind describes itself. */
  readonly source: string;
  /** The one file it writes, absolute. */
  readonly out: string;
  /** What `deriveInputs` answers beside the entry itself, absolute. */
  readonly inputs: readonly string[];
  /** Further steps on its table. */
  readonly others?: readonly StepEntry[];
}

/** Writes the entry and its outputs module, and hands back the step's table entry. */
export function writeTsManual(root: string, { name, kind, source, out }: Pick<TsManualSpec, 'name' | 'kind' | 'source' | 'out'>): ManualStep {
  const base = join(root, 'steps', stepFileName(name));
  mkdirSync(join(root, 'steps'), { recursive: true });
  writeFileSync(`${base}.ts`, source);
  writeFileSync(`${base}-outputs.ts`, `
import { ${declareOutputs.name} } from ${JSON.stringify(join(REPO_ROOT, 'scripts/util/emit-artifacts'))};
export const OUT = ${declareOutputs.name}({ out: ${JSON.stringify(out)} });
`);
  return { name, ...kind, language: 'ts', entry: `${base}.ts`, outputs: { module: `${base}-outputs.ts`, name: 'OUT' } };
}

export async function tsManualFixture(root: string, { inputs, others = [], ...spec }: TsManualSpec): Promise<TsManualFixture> {
  const step = writeTsManual(root, spec);
  const loaded = await loadTable({ steps: [step, ...others], registryFiles: [] }, { root, deriveInputs: async () => [] });
  if (loaded.kind !== 'loaded') throw new Error(loaded.problems.join('; '));
  const tree = pipelineTree(root);
  return {
    step,
    record: (rerun = 'stale') => recordStep(loaded, { root, step: step.name, rerun, args: [], deriveInputs: async () => [step.entry, ...inputs], log: () => {} }),
    freshness: () => manualFreshness(step, { files: [spec.out], families: [] }, tree, manualDescription(step, tree)),
  };
}
