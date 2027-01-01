// Test fixture for the scripts that source run-queue.sh.
import { readFileSync, writeFileSync } from 'node:fs';

/** A stub command this long finishes only if nothing stopped it: stop_group gives up after 30 s. */
export const OUTLASTS_ANY_STOP_S = 60;

/** Rewrites a copied script to TERM itself on the line after `launch`, the instant a real signal rarely hits. */
export function signalSelfAfterLaunch(script: string, launch: RegExp): void {
  const text = readFileSync(script, 'utf8');
  if (!launch.test(text)) throw new Error(`${script} has no line matching ${launch}`);
  writeFileSync(script, text.replace(launch, (line) => `${line}\nkill -TERM $$`));
}
