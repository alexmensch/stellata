// Before/after comparison of build-output hashes. See scripts/util/README.md.

import { sortedEntries } from '../../src/astro-core/order-pure';
import { parseHeader, type StageHeader } from '../catalog/lineage/baseline/lineage-header-pure';
import type { FileHashes } from './build-stamp';
import { CODE_FILE } from './import-closure-pure';

/** The header as the identity check compares it: no commit, no code-file inputs. See README.md#proving-a-restructuring-byte-identical. */
export function comparableHeaderText(header: StageHeader): string {
  return JSON.stringify({
    stage: header.stage,
    version: header.version,
    inputs: sortedEntries(header.inputs).filter(([path]) => !CODE_FILE.test(path)),
    files: sortedEntries(header.files),
  });
}

export function withComparableHeaders(
  hashes: FileHashes,
  headers: ReadonlySet<string>,
  readText: (path: string) => string,
  hash: (text: string) => string,
): FileHashes {
  return Object.fromEntries(Object.entries(hashes).map(([path, was]) =>
    [path, headers.has(path) && was !== null ? hash(comparableHeaderText(parseHeader(readText(path), path))) : was]));
}

export interface OutputDifference {
  readonly changed: readonly string[];
  readonly appeared: readonly string[];
  readonly vanished: readonly string[];
}

export function diffOutputHashes(before: FileHashes, after: FileHashes): OutputDifference {
  const changed: string[] = [];
  const appeared: string[] = [];
  const vanished: string[] = [];
  for (const path of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const was = before[path] ?? null;
    const now = after[path] ?? null;
    if (was === now) continue;
    if (was === null) appeared.push(path);
    else if (now === null) vanished.push(path);
    else changed.push(path);
  }
  return { changed, appeared, vanished };
}

export function isIdentical(d: OutputDifference): boolean {
  return d.changed.length + d.appeared.length + d.vanished.length === 0;
}

export function formatDifference(d: OutputDifference): string[] {
  return [
    ...d.changed.map((p) => `changed   ${p}`),
    ...d.appeared.map((p) => `appeared  ${p}`),
    ...d.vanished.map((p) => `vanished  ${p}`),
  ];
}
