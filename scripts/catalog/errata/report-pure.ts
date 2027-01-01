// One recipient's report, drafted from verified errata not yet sent. See README.md#drafting-a-report.

import { CATALOGUES, RECIPIENTS, type Reading, type Recipient } from './erratum-pure';
import type { RegisterRow } from './register-pure';

const reportable = ({ status }: RegisterRow): boolean => status === 'verified' || status === 'approved';

const sentence = (text: string): string => (/[.!?]"?$/.test(text) ? text : `${text}.`);

const cellText = (reading: Reading): string => (reading.length === 0 ? 'nothing' : reading.map((v) => `"${v}"`).join(' and '));

/** What an erratum was checked against, as the report names it. */
export type CheckOf = (id: string) => { readonly source: string; readonly note: string };

/** An erratum's own passage: what reports.tsv's `text` keeps once it is sent. */
function passage(row: RegisterRow, checkOf: CheckOf): string {
  const reads = row.printed === null ? 'is wrong' : `${row.corrected === null ? 'wrongly prints' : 'prints'} ${cellText(row.printed)}`;
  const should = row.corrected === null ? '' : ` and should print ${cellText(row.corrected)}`;
  const { source, note } = checkOf(row.id);
  return `${CATALOGUES[row.catalogue].name}, ${row.object}, column ${row.column}: ${reads}${should}. Checked against ${source}: ${sentence(note)}`;
}

export function draftReport(rows: readonly RegisterRow[], recipient: Recipient, checkOf: CheckOf): string {
  const due = rows.filter((r) => CATALOGUES[r.catalogue].recipient === recipient && reportable(r));
  if (due.length === 0) return `Nothing verified and unsent for ${RECIPIENTS[recipient]}.\n`;
  return [`DRAFT for ${RECIPIENTS[recipient]}. Not sent: the owner approves every report first.`, '', ...due.map((r) => `- ${passage(r, checkOf)}\n  (ours, not for sending) ${r.id}: ${r.evidence}`), ''].join('\n');
}
