// record.ts's command line, parsed. See README.md#recording-a-manual-step--recordts.

/** What a run asks again: `stale` only what moved, `empty` also the ids that had no row, `all` everything. */
export type Rerun = 'stale' | 'empty' | 'all';

const RERUN_FLAGS: Readonly<Record<string, Rerun>> = { '--force': 'all', '--reask-empty': 'empty' };

export type RecordCommand =
  | { readonly kind: 'run'; readonly step: string; readonly rerun: Rerun; readonly args: readonly string[] }
  | { readonly kind: 'owe'; readonly step: string; readonly bead: string }
  | { readonly kind: 'usage' };

export function parseRecordArgs([step, ...rest]: readonly string[]): RecordCommand {
  if (!step || step.startsWith('--')) return { kind: 'usage' };
  if (!rest.includes('--owe')) {
    const isFlag = (arg: string): boolean => Object.hasOwn(RERUN_FLAGS, arg);
    const [flag, ...more] = new Set(rest.filter(isFlag));
    if (more.length > 0) return { kind: 'usage' };
    return { kind: 'run', step, rerun: flag === undefined ? 'stale' : RERUN_FLAGS[flag], args: rest.filter((a) => !isFlag(a)) };
  }
  const [flag, bead, ...extra] = rest;
  return flag === '--owe' && bead && !bead.startsWith('--') && extra.length === 0 ? { kind: 'owe', step, bead } : { kind: 'usage' };
}
