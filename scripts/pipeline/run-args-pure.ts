// run.ts's command line, parsed. See README.md#the-runner--runts.

import type { RunOptions } from './runner';

const FLAGS = ['--force', '--update-snapshots', '--verify-committed'] as const;

export const RUN_USAGE = `usage: run.ts <step…|data> ${FLAGS.map((f) => `[${f}]`).join(' ')}`;

export type RunCommand =
  | ({ readonly kind: 'run' } & Pick<RunOptions, 'targets' | 'force' | 'updateSnapshots' | 'verifyCommitted'>)
  | { readonly kind: 'usage'; readonly unknown: readonly string[] };

/** `ci`: the `CI` variable, under which a run always verifies. */
export function parseRunArgs(args: readonly string[], ci: string | undefined): RunCommand {
  const unknown = args.filter((a) => a.startsWith('--') && !(FLAGS as readonly string[]).includes(a));
  const targets = args.filter((a) => !a.startsWith('--'));
  if (unknown.length > 0 || targets.length === 0) return { kind: 'usage', unknown };
  return {
    kind: 'run',
    targets,
    force: args.includes('--force'),
    updateSnapshots: args.includes('--update-snapshots'),
    verifyCommitted: args.includes('--verify-committed') || Boolean(ci),
  };
}
