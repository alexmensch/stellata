// Checks the data inputs a pull declares against what its record would hold. See README.md#a-pulls-inputs-are-declared.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { REPO_ROOT } from '../../util/paths';
import type { Description } from '../freshness';
import type { PipelineTree } from '../pipeline-tree';
import { runRecorded } from '../processes';
import { derivedInputs, pythonReads, type RecordOptions } from '../record-step';
import type { OutputClaims, PullStep } from './step-table-pure';

export interface PullToCheck {
  readonly step: PullStep;
  readonly outputs: OutputClaims;
  readonly described: Description;
}

/** A Python pull's run with its download stubbed. See /scripts/dust/README.md#the-edenhofer-2024-pulls. */
const REHEARSAL = resolve(REPO_ROOT, 'scripts/dust/rehearse_pull.py');

async function rehearsedInputs({ step, outputs, described }: PullToCheck, tree: PipelineTree): Promise<string[]> {
  const scratch = mkdtempSync(join(tmpdir(), 'rehearsal-'));
  try {
    const rehearsed = { ...tree, record: () => join(scratch, 'run.json') };
    const run = await runRecorded(rehearsed, step.name, REHEARSAL, [tree.abs(step.entry)], process.env);
    const reads = pythonReads({ step, outputs }, described, run, tree);
    if (typeof reads === 'string') throw new Error(`${step.name}, rehearsed: ${reads}`);
    return [reads.inputs, reads.recorded?.listings ?? {}, reads.recorded?.probes ?? {}].flatMap(Object.keys);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function inputsOf(pull: PullToCheck, deriveInputs: RecordOptions['deriveInputs'], tree: PipelineTree): Promise<string[]> {
  if (pull.step.language === 'python') return rehearsedInputs(pull, tree);
  return (await derivedInputs(pull, pull.described, deriveInputs, tree)).map(tree.rel);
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
