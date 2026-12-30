// The committed reason-code list: generated from every stage's declarations, append-only against its merge-base copy. See README.md.

import type { CodeEffect, StageCodes } from './reason-codes-pure';
import { sortUtf8, type LineageRole } from '../lineage-row-pure';
import type { IsoDate } from '../../../util/iso-date-pure';

export const CODE_STATUSES = ['live', 'retired', 'historical'] as const;
export type CodeStatusName = (typeof CODE_STATUSES)[number];

export interface ReasonCodeEntry {
  readonly code: string;
  readonly stage: string;
  readonly effect: CodeEffect;
  readonly role: LineageRole;
  readonly status: CodeStatusName;
  readonly added: IsoDate;
  /** Null unless retired. */
  readonly retired: IsoDate | null;
  readonly description: string;
}

export function reasonCodeList(stages: readonly StageCodes<string>[]): ReasonCodeEntry[] {
  const entries: ReasonCodeEntry[] = [];
  const seen = new Set<string>();
  for (const stage of stages) {
    for (const [branch, d] of Object.entries(stage.declarations)) {
      const code = stage.code(branch);
      if (seen.has(code)) throw new Error(`reason code ${code} is declared twice`);
      seen.add(code);
      entries.push({
        code,
        stage: stage.stage,
        effect: d.effect,
        role: d.role,
        status: d.status.kind,
        added: d.added,
        retired: d.status.kind === 'retired' ? d.status.on : null,
        description: d.description,
      });
    }
  }
  return sortUtf8(entries, (e) => e.code);
}

/** Every code a line can carry that `base` does not list and that declares no params. */
export function undeclaredNewCodes(
  base: readonly Pick<ListedCode, 'code'>[], stages: readonly StageCodes<string>[],
): string[] {
  const listed = new Set(base.map((e) => e.code));
  return stages.flatMap((stage) => Object.entries(stage.declarations)
    .filter(([branch, d]) => d.onRows && d.params === undefined && !listed.has(stage.code(branch)))
    .map(([branch]) => `${stage.code(branch)} is new and declares no params; wrap it in withParams`));
}

/** A listed code as an older list holds it: a column the list predates is absent. */
export type ListedCode = Omit<ReasonCodeEntry, 'added' | 'retired'> & Partial<Pick<ReasonCodeEntry, 'added' | 'retired'>>;

// see README.md#the-rules
export function appendOnlyViolations(
  base: readonly ListedCode[], current: readonly ReasonCodeEntry[],
): string[] {
  const now = new Map(current.map((e) => [e.code, e]));
  const out: string[] = [];
  for (const was of base) {
    const is = now.get(was.code);
    if (is === undefined) {
      out.push(`${was.code} was removed or renamed; mark it retired instead`);
      continue;
    }
    for (const field of ['stage', 'effect', 'role', 'description', 'added'] as const) {
      if (was[field] !== undefined && is[field] !== was[field]) out.push(`${was.code}: ${field} changed from "${was[field]}" to "${is[field]}"`);
    }
    if (was.retired && is.retired !== was.retired) out.push(`${was.code}: retired changed from "${was.retired}" to "${is.retired}"`);
    if (is.status !== was.status && !(was.status === 'live' && is.status === 'retired')) {
      out.push(`${was.code}: status may only move live → retired, not ${was.status} → ${is.status}`);
    }
  }
  return out;
}
