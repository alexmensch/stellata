// Which build steps a branch's changed files stale, read off the step table. See README.md#files.

import { inputHashes } from '../util/build-stamp';
import { gitIn } from '../util/git-provenance';
import { CODE_FILE } from '../util/import-closure-pure';
import { inputHashesAt } from '../util/input-hashes-at';
import { pipelineTree } from './pipeline-tree';
import type { LoadedTable } from './step-table/load-table';
import { isBuild } from './step-table/step-table-pure';

export interface ChangedFiles {
  /** Repo-relative, deleted ones included. */
  readonly all: readonly string[];
  readonly deleted: readonly string[];
}

export function changedFiles(base: string, root: string): ChangedFiles {
  const listed = (...argv: string[]): string[] => gitIn(root, ...argv).split('\0').filter(Boolean);
  const diff = ['diff', '--name-only', '--no-renames', '-z'];
  return {
    all: [...listed(...diff, base), ...listed('ls-files', '-z', '--others', '--exclude-standard')],
    deleted: listed(...diff, '--diff-filter=D', base),
  };
}

export interface StaleOptions {
  readonly base: string;
  readonly root: string;
  /** The repo-relative file or folder of each source a step's entry reads. */
  readonly sourcesOf: (entry: string) => Promise<readonly string[]>;
}

function sameCode(paths: readonly string[], base: string, root: string): Set<string> {
  const tree = pipelineTree(root);
  const now = inputHashes(paths.map(tree.abs), root);
  const then = inputHashesAt(base, now, root);
  if (then.kind === 'unknown') throw new Error(then.reason);
  return new Set(paths.filter((p) => now[p] === then.hashes[p]));
}

/** Each stale build step with the changed files it reads. A step no longer lists a file deleted from a
 *  folder it reads, so any file deleted under that folder counts. */
export async function staleSteps(
  { steps }: Pick<LoadedTable, 'steps'>, changed: ChangedFiles, { base, root, sourcesOf }: StaleOptions,
): Promise<Map<string, string[]>> {
  const { rel } = pipelineTree(root);
  const unmoved = sameCode(changed.all.filter((p) => CODE_FILE.test(p)), base, root);
  const moved = changed.all.filter((p) => !unmoved.has(p));
  const stale = new Map<string, string[]>();
  for (const [name, { step, reads }] of steps) {
    if (!isBuild(step)) continue;
    const read = new Set(reads.map(rel));
    const folders = changed.deleted.length === 0 ? [] : await sourcesOf(step.entry);
    const gone = new Set(changed.deleted.filter((p) => folders.some((f) => p.startsWith(`${f}/`))));
    const files = moved.filter((p) => read.has(p) || gone.has(p));
    if (files.length > 0) stale.set(name, files);
  }
  return stale;
}

/** The build steps that read, at any remove, what the named ones write; the named ones left out. Never through a
 *  manual step: its outputs move only when it is run by hand. */
export function downstreamOf({ steps, graph }: Pick<LoadedTable, 'steps' | 'graph'>, names: readonly string[]): string[] {
  const builds = (name: string): boolean => isBuild(steps.get(name)!.step);
  const edges = [...graph.edges, ...graph.registryEdges].filter((e) => builds(e.to));
  const reached = new Set(names);
  for (const at of reached) for (const e of edges) if (e.from === at) reached.add(e.to);
  return graph.order.filter((n) => reached.has(n) && !names.includes(n));
}

export function stalesLine(stale: ReadonlyMap<string, unknown>, downstream: readonly string[]): string {
  if (stale.size === 0) return 'STALES: none';
  const also = downstream.length === 0 ? '' : `; if their outputs change, also ${downstream.join(', ')}`;
  return `STALES: ${[...stale.keys()].join(', ')}${also}`;
}
