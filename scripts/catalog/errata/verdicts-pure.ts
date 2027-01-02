// What a person or an agent decided about an erratum: reports.tsv. See /data/errata/README.md#verdicts.

import type { Declared } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import { parseErratumId } from './erratum-pure';

const OUTCOMES = ['fixed', 'withdrawn'] as const;
type Outcome = (typeof OUTCOMES)[number];

export const STATUSES = ['suspected', 'verified', 'approved', 'sent', ...OUTCOMES] as const;
export type Status = (typeof STATUSES)[number];

export interface Verdict {
  readonly id: string;
  /** The independent source, by its /data/papers/index.md key, and what it says. */
  readonly verified: { readonly against: string; readonly note: string } | null;
  /** The day the owner approved the report. */
  readonly approved: string | null;
  readonly sent: { readonly on: string; readonly text: string } | null;
  readonly outcome: { readonly kind: Outcome; readonly note: string } | null;
}

const COLUMNS = ['id', 'verified_against', 'verified_note', 'approved', 'sent', 'text', 'outcome', 'outcome_note'] as const;

export function parseVerdicts(text: string, from: Declared): Verdict[] {
  const seen = new Set<string>();
  return [...readTable({ ...from, columns: COLUMNS, comments: true, exact: true }, text)].map((row) => {
    const id = row.requiredText('id');
    parseErratumId(id);
    if (seen.has(id)) row.fail(`${id} is decided twice`);
    seen.add(id);
    const pair = (a: 'verified_against' | 'sent' | 'outcome', b: 'verified_note' | 'text' | 'outcome_note'): boolean => {
      if ((row.text(a) === null) !== (row.text(b) === null)) row.fail(`${a} and ${b} are stated together`);
      return row.text(a) !== null;
    };
    const verified = pair('verified_against', 'verified_note')
      ? { against: row.requiredText('verified_against'), note: row.requiredText('verified_note') } : null;
    const approved = row.date('approved');
    const sent = pair('sent', 'text') ? { on: row.requiredDate('sent'), text: row.requiredText('text') } : null;
    const outcome = pair('outcome', 'outcome_note')
      ? { kind: row.oneOf('outcome', OUTCOMES), note: row.requiredText('outcome_note') } : null;
    if (approved !== null && verified === null) row.fail('approved without a source it was verified against');
    if (sent !== null && (approved === null || approved > sent.on)) row.fail("sent without the owner's approval");
    if (verified === null && outcome === null) row.fail('decides nothing');
    return { id, verified, approved, sent, outcome };
  });
}

export function statusOf(verdict: Verdict | undefined): Status {
  if (verdict === undefined) return 'suspected';
  if (verdict.outcome !== null) return verdict.outcome.kind;
  if (verdict.sent !== null) return 'sent';
  return verdict.approved !== null ? 'approved' : 'verified';
}
