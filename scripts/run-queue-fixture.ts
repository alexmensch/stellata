// Test fixture for the scripts that source run-queue.sh.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** A stub command this long finishes only if nothing stopped it: stop_group gives up after 30 s. */
export const OUTLASTS_ANY_STOP_S = 60;

/** Rewrites a copied script to TERM itself on the line before or after `line`, an instant a real signal rarely hits. */
export function signalSelf(script: string, where: 'before' | 'after', line: RegExp): void {
  const text = readFileSync(script, 'utf8');
  if (!line.test(text)) throw new Error(`${script} has no line matching ${line}`);
  const signal = 'kill -TERM $$';
  writeFileSync(script, text.replace(line, (found) => (where === 'before' ? `${signal}\n${found}` : `${found}\n${signal}`)));
}

/** The lines of a stub's `log` in `dir`, none before its first write. */
export function logLines(dir: string): string[] {
  const path = join(dir, 'log');
  return existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n') : [];
}

/** The tickets in a queue folder, none before the first run makes it. */
export const queueEntries = (queue: string): string[] =>
  (existsSync(queue) ? readdirSync(queue).filter((name) => name !== '.lock') : []);

export async function until(pred: () => boolean): Promise<void> {
  while (!pred()) await new Promise((r) => setTimeout(r, 20));
}
