// Which steps the runner runs a branch's changed files stale, read off the step table. See README.md#files.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import { inputHashes } from '../util/build-stamp';
import { filesChangedSince } from '../util/git-files';
import { gitIn } from '../util/git-provenance';
import { CODE_FILE } from '../util/import-closure-pure';
import { inputHashesAt } from '../util/input-hashes-at';
import { pipelineTree } from './pipeline-tree';
import type { LoadedTable } from './step-table/load-table';
import { claims, reaches, runnerRuns, type OutputClaims } from './step-table/step-table-pure';

export interface StaleOptions {
  /** The commit this branch's own changes are measured from: `withoutBranch`'s. */
  readonly base: string;
  readonly root: string;
  /** For a step's entry, whether a folder it reads takes in a repo-relative path. */
  readonly folderReads: (entry: string) => Promise<(file: string) => boolean>;
}

const MERGED_AS = ['-c', 'user.name=stales', '-c', 'user.email=stales@localhost'];

/** One commit holding everything `heads` do. A file they conflict on holds the markers, so it differs from any resolution. */
export function withoutBranch(heads: readonly string[], root: string): string {
  return heads.reduce((merged, head) => {
    const run = spawnSync('git', ['merge-tree', '--write-tree', '--no-messages', merged, head], { cwd: root, encoding: 'utf8' });
    if (run.status !== 0 && run.status !== 1) throw new Error(`git merge-tree exited ${run.status}: ${run.stderr.trim()}`);
    const [tree] = run.stdout.split('\n');
    return gitIn(root, ...MERGED_AS, 'commit-tree', tree, '-p', merged, '-p', head, '-m', 'the heads a branch holds');
  });
}

/** The code files among `paths` that compute what they did at `base`. */
function sameCode(paths: readonly string[], base: string, root: string): Set<string> {
  const now = inputHashes(paths.map(pipelineTree(root).abs), root);
  const then = inputHashesAt(base, now, root);
  if (then.kind === 'unknown') throw new Error(then.reason);
  return new Set(paths.filter((p) => now[p] === then.hashes[p]));
}

/** Each stale step the runner runs with the changed files it reads or writes: a code file it reads counts by what it
 *  computes, one it writes by its bytes, as its stamp does. */
export async function staleSteps(
  { steps }: Pick<LoadedTable, 'steps'>, { base, root, folderReads }: StaleOptions,
): Promise<Map<string, string[]>> {
  const { abs, rel } = pipelineTree(root);
  const changed = filesChangedSince(root, base);
  const deleted = changed.filter((p) => !existsSync(abs(p)));
  const run: { readonly name: string; readonly read: ReadonlySet<string>; readonly outputs: OutputClaims }[] = [];
  for (const [name, { step, reads, outputs }] of steps) {
    if (!runnerRuns(step)) continue;
    const gone = deleted.length === 0 ? [] : deleted.filter(await folderReads(step.entry));
    run.push({ name, read: new Set([...reads.map(rel), ...gone]), outputs });
  }
  const unmoved = sameCode(changed.filter((p) => CODE_FILE.test(p) && run.some(({ read }) => read.has(p))), base, root);
  return new Map(run
    .map(({ name, read, outputs }) => [name, changed.filter((p) => claims(outputs, abs(p)) || (read.has(p) && !unmoved.has(p)))] as const)
    .filter(([, files]) => files.length > 0));
}

/** The steps the runner runs that read, at any remove, what the named ones write; the named ones left out. Never
 *  through any other: its outputs move only when it is run by hand. */
export function downstreamOf({ steps, graph }: Pick<LoadedTable, 'steps' | 'graph'>, names: readonly string[]): string[] {
  const run = (name: string): boolean => runnerRuns(steps.get(name)!.step);
  const edges = [...graph.edges, ...graph.registryEdges].filter((e) => run(e.to));
  return graph.order.filter((n) => run(n) && !names.includes(n) && names.some((from) => reaches(edges, from, n)));
}

export function stalesLine(stale: ReadonlyMap<string, unknown>, downstream: readonly string[]): string {
  if (stale.size === 0) return 'STALES: none';
  const also = downstream.length === 0 ? '' : `; if their outputs change, also ${downstream.join(', ')}`;
  return `STALES: ${[...stale.keys()].join(', ')}${also}`;
}
