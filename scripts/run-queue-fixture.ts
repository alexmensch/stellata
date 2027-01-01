// Test fixture for the scripts that source run-queue.sh.
import { readFileSync, writeFileSync } from 'node:fs';

/** A stub command this long finishes only if nothing stopped it: stop_group gives up after 30 s. */
export const OUTLASTS_ANY_STOP_S = 60;

/** Rewrites a copied script to TERM itself on the line before or after `line`, an instant a real signal rarely hits. */
export function signalSelf(script: string, where: 'before' | 'after', line: RegExp): void {
  const text = readFileSync(script, 'utf8');
  if (!line.test(text)) throw new Error(`${script} has no line matching ${line}`);
  const signal = 'kill -TERM $$';
  writeFileSync(script, text.replace(line, (found) => (where === 'before' ? `${signal}\n${found}` : `${found}\n${signal}`)));
}
