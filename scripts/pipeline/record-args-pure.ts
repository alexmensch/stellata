// record.ts's command line, parsed. See README.md#recording-a-manual-step--recordts.

export type RecordCommand =
  | { readonly kind: 'run'; readonly step: string; readonly force: boolean; readonly args: readonly string[] }
  | { readonly kind: 'owe'; readonly step: string; readonly bead: string }
  | { readonly kind: 'usage' };

export function parseRecordArgs([step, ...rest]: readonly string[]): RecordCommand {
  if (!step || step.startsWith('--')) return { kind: 'usage' };
  if (!rest.includes('--owe')) return { kind: 'run', step, force: rest.includes('--force'), args: rest.filter((a) => a !== '--force') };
  const [flag, bead, ...extra] = rest;
  return flag === '--owe' && bead && !bead.startsWith('--') && extra.length === 0 ? { kind: 'owe', step, bead } : { kind: 'usage' };
}
