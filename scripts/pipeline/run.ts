// The runner's command line. See README.md#the-runner--runts.

import { appendFileSync } from 'node:fs';

import { REPO_ROOT } from '../util/paths';
import { deriveRepoInputs, loadRepoTable } from './step-table/repo-table';
import { parseRunArgs, RUN_USAGE } from './run-args-pure';
import { runSteps } from './runner';
import { expandTargets } from './step-table/step-table-pure';
import { STEPS } from './step-table/steps';

export async function main(): Promise<number> {
  const command = parseRunArgs(process.argv.slice(2), process.env.CI);
  if (command.kind === 'usage') {
    console.error(`${RUN_USAGE}${command.unknown.length > 0 ? `; unknown: ${command.unknown.join(' ')}` : ''}`);
    return 2;
  }
  const loaded = await loadRepoTable();
  if (loaded.kind === 'rejected') {
    for (const problem of loaded.problems) console.error(`step table rejected: ${problem}`);
    return 1;
  }
  const { status, verdicts } = await runSteps(loaded, {
    root: REPO_ROOT,
    targets: expandTargets(STEPS.steps, command.targets),
    force: command.force,
    updateSnapshots: command.updateSnapshots,
    verifyCommitted: command.verifyCommitted,
    deriveInputs: deriveRepoInputs,
    log: (line) => console.log(line),
  });
  const actionsOutput = process.env.GITHUB_OUTPUT;
  if (actionsOutput !== undefined) {
    appendFileSync(actionsOutput, `built=${[...verdicts.values()].some((v) => v.kind === 'built')}\n`);
  }
  return status;
}
