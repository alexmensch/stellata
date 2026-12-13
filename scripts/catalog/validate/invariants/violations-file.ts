// A rule's committed violations file: read for its test's diff, rewritten only under UPDATE_SNAPSHOTS=1. See README.md#how-a-rule-is-counted.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { UPDATE_SNAPSHOTS_ENV } from '../../../util/snapshot-check';
import { REPO_ROOT } from '../../../util/paths';
import { formatViolations, parseViolations, type ViolationsTable } from './violations-pure';

const DIR = 'scripts/catalog/validate/invariants';

export const violationsFile = (rule: string): string => `${DIR}/${rule}.tsv`;

export const updatingViolations = (): boolean => process.env[UPDATE_SNAPSHOTS_ENV] === '1';

export function writeViolations(rule: string, table: ViolationsTable): void {
  const file = violationsFile(rule);
  writeFileSync(join(REPO_ROOT, file), formatViolations(file, table));
}

/** A missing file throws: a deleted file must fail, never re-baseline itself. */
export function committedViolations(rule: string, columns: readonly string[]): ViolationsTable {
  const file = violationsFile(rule);
  const path = join(REPO_ROOT, file);
  if (!existsSync(path)) throw new Error(`${file} is missing: write it with ${UPDATE_SNAPSHOTS_ENV}=1`);
  return parseViolations(file, columns, readFileSync(path, 'utf8'));
}
