// What passes between record.ts and a TypeScript pull: the services that answered it, and the last run's answers it may keep. See README.md (answered-by.ts entry).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const ANSWERED_BY_ENV = 'PIPELINE_ANSWERED_BY';
export const REUSE_ENV = 'PIPELINE_REUSE';

/** The outputs on disk are the last run's, to the same query. */
export interface Reuse {
  /** Every service behind a row of them. */
  readonly services: readonly string[];
  /** Ask again for the ids that had no row. */
  readonly reaskEmpty: boolean;
}

/** What a pull's `--describe` adds when it can keep its last run's rows: `record.ts` grants them to no other. */
export interface MayKeepRows {
  readonly incremental?: true;
}

export const reuseEnv = (reuse: Reuse | null): NodeJS.ProcessEnv => ({ [REUSE_ENV]: JSON.stringify(reuse) });

/** Null outside `record.ts`, and wherever it finds the last run's answers unfit to keep: ask for everything. */
export const grantedReuse = (): Reuse | null => JSON.parse(process.env[REUSE_ENV] ?? 'null') as Reuse | null;

export function readAnsweredBy(file: string): string[] {
  if (!existsSync(file)) return [];
  const answered: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(answered) || !answered.every((s) => typeof s === 'string')) {
    throw new Error(`${file}: expected a list of service names`);
  }
  return answered;
}

/** Records nothing outside `record.ts`, which names the file. */
export function reportService(name: string): void {
  const file = process.env[ANSWERED_BY_ENV];
  if (!file) return;
  const answered = readAnsweredBy(file);
  if (!answered.includes(name)) writeFileSync(file, JSON.stringify([...answered, name]));
}
