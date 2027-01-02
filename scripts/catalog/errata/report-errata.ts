// `pnpm run errata:report <recipient>`: prints one report's draft; it sends and writes nothing. See README.md#drafting-a-report.

import { RECIPIENTS, type Recipient } from './erratum-pure';
import { readRegister } from './read-register';
import { draftReport } from './report-pure';

const isRecipient = (arg: string | undefined): arg is Recipient => arg !== undefined && Object.hasOwn(RECIPIENTS, arg);

export async function main(): Promise<void> {
  const recipient = process.argv[2];
  if (!isRecipient(recipient)) throw new Error(`usage: pnpm run errata:report <${Object.keys(RECIPIENTS).join(' | ')}>`);
  const { rows, verdicts, papers } = readRegister();
  const checks = new Map(verdicts.flatMap(({ id, verified }) => (verified === null ? []
    : [[id, { source: papers.get(verified.against)!, note: verified.note }] as const])));
  process.stdout.write(draftReport(rows, recipient, (id) => checks.get(id)!));
}
