// Which build steps a branch's changed files stale, read off the step table. See README.md#files.

import { inputHashes } from '../util/build-stamp';
import { gitIn } from '../util/git-provenance';
import { CODE_FILE } from '../util/import-closure-pure';
import { inputHashesAt } from '../util/input-hashes-at';
import { pipelineTree } from './pipeline-tree';
import type { LoadedTable } from './step-table/load-table';
import { claims, isBuild, reaches } from './step-table/step-table-pure';

export interface StaleOptions {
  /** The merge-base with main and with each other head this branch holds: a file is this branch's change only
   *  where it differs from all of them. */
  readonly bases: readonly string[];
  readonly root: string;
  /** For a step's entry, whether a folder it reads takes in a repo-relative path. */
  readonly folderReads: (entry: string) => Promise<(file: string) => boolean>;
}

const inEvery = (lists: readonly (readonly string[])[]): string[] =>
  lists[0].filter((p) => lists.every((list) => list.includes(p)));

/** Repo-relative, deleted and untracked files included. */
function changedFiles(bases: readonly string[], root: string): { readonly all: string[]; readonly deleted: string[] } {
  const listed = (...argv: string[]): string[] => gitIn(root, ...argv).split('\0').filter(Boolean);
  const diff = ['diff', '--name-only', '--no-renames', '-z'];
  return {
    all: [...inEvery(bases.map((b) => listed(...diff, b))), ...listed('ls-files', '-z', '--others', '--exclude-standard')],
    deleted: inEvery(bases.map((b) => listed(...diff, '--diff-filter=D', b))),
  };
}

/** The code files among `paths` that compute what they did at one of `bases`. */
function sameCode(paths: readonly string[], bases: readonly string[], root: string): Set<string> {
  const now = inputHashes(paths.map(pipelineTree(root).abs), root);
  return new Set(bases.flatMap((base) => {
    const then = inputHashesAt(base, now, root);
    if (then.kind === 'unknown') throw new Error(then.reason);
    return paths.filter((p) => now[p] === then.hashes[p]);
  }));
}

/** Each stale build step with the changed files it reads or writes. */
export async function staleSteps(
  { steps }: Pick<LoadedTable, 'steps'>, { bases, root, folderReads }: StaleOptions,
): Promise<Map<string, string[]>> {
  const { abs, rel } = pipelineTree(root);
  const changed = changedFiles(bases, root);
  const touched = new Map<string, string[]>();
  for (const [name, { step, reads, outputs }] of steps) {
    if (!isBuild(step)) continue;
    const read = new Set(reads.map(rel));
    const takesIn = changed.deleted.length === 0 ? () => false : await folderReads(step.entry);
    const gone = new Set(changed.deleted.filter(takesIn));
    touched.set(name, changed.all.filter((p) => read.has(p) || gone.has(p) || claims(outputs, abs(p))));
  }
  const unmoved = sameCode([...new Set([...touched.values()].flat())].filter((p) => CODE_FILE.test(p)), bases, root);
  return new Map([...touched]
    .map(([name, files]) => [name, files.filter((p) => !unmoved.has(p))] as const)
    .filter(([, files]) => files.length > 0));
}

/** The build steps that read, at any remove, what the named ones write; the named ones left out. Never through a
 *  manual step: its outputs move only when it is run by hand. */
export function downstreamOf({ steps, graph }: Pick<LoadedTable, 'steps' | 'graph'>, names: readonly string[]): string[] {
  const builds = (name: string): boolean => isBuild(steps.get(name)!.step);
  const edges = [...graph.edges, ...graph.registryEdges].filter((e) => builds(e.to));
  return graph.order.filter((n) => !names.includes(n) && names.some((from) => reaches(edges, from, n)));
}

export function stalesLine(stale: ReadonlyMap<string, unknown>, downstream: readonly string[]): string {
  if (stale.size === 0) return 'STALES: none';
  const also = downstream.length === 0 ? '' : `; if their outputs change, also ${downstream.join(', ')}`;
  return `STALES: ${[...stale.keys()].join(', ')}${also}`;
}
