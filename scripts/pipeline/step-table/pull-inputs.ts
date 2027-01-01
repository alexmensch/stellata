// Checks the data inputs a pull declares against what its record would hold. See README.md#a-pulls-inputs-are-declared.

import { CODE_FILE } from '../../util/import-closure-pure';
import { readManualRecord, type Description } from '../freshness';
import type { PipelineTree } from '../pipeline-tree';
import { derivedInputs, type RecordOptions } from '../record-step';
import type { OutputClaims, PullStep } from './step-table-pure';

export interface PullToCheck {
  readonly step: PullStep;
  readonly outputs: OutputClaims;
  readonly described: Description;
}

/** A Python pull's inputs are known only from a run, so they come from its committed record. */
async function inputsOf({ step, outputs, described }: PullToCheck, deriveInputs: RecordOptions['deriveInputs'], tree: PipelineTree): Promise<string[]> {
  if (step.language === 'ts') return (await derivedInputs({ step, outputs }, described, deriveInputs, tree)).map(tree.rel);
  const read = readManualRecord(step, tree.manualStamp(step.name));
  if (read.kind !== 'read') throw new Error(`${step.name} has no readable record`);
  const { stamp, recorded } = read.record;
  return [...Object.keys(stamp.inputs), ...Object.keys(recorded?.listings ?? {}), ...Object.keys(recorded?.probes ?? {})]
    .filter((path) => !CODE_FILE.test(path));
}

export async function pullInputProblems(pull: PullToCheck, deriveInputs: RecordOptions['deriveInputs'], tree: PipelineTree): Promise<string[]> {
  const { name, inputs: declared } = pull.step;
  const inputs = await inputsOf(pull, deriveInputs, tree);
  return [
    ...inputs.filter((path) => !declared.includes(path)).map((path) => `${name} gained the input ${path}, so an edit to that file would make the pull stale: `
      + 'cut the import or source member that brings it in, name it in requestFrom if it only works out what to ask, or add it to the pull\'s declared inputs'),
    ...declared.filter((path) => !inputs.includes(path)).map((path) => `${name} no longer takes ${path} as an input: drop it from the pull's declared inputs`),
  ];
}
