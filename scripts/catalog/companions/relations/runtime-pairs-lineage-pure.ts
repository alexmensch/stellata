// Every multiples.tsv pair's fate, kept as a relation or dropped, keyed on its secondary row, as the `runtime-pairs` lineage stage. See README.md#runtime-pairs-lineage.

import { namedExceptionsInvariant, type LineageInvariant } from '../../lineage/invariants/lineage-invariant-pure';
import { stageLineageLine, stageRow, type LineageLine } from '../../lineage/lineage-row-pure';
import { outcomeCode, stageCodes, type StageCounts } from '../../lineage/reason-codes/reason-codes-pure';
import type { ResolvedPair } from '../record-index/pair-resolution-pure';
import type { PairFate } from './relations-pure';
import { RUNTIME_PAIRS_LINEAGE } from '../../../../src/catalog-format/pipeline-outputs/lineage-files';

export const RUNTIME_PAIRS_LINEAGE_BUDGET = { gzipBytes: 175_000, writeMs: 1_000 };

export const RUNTIME_PAIRS_CODES = stageCodes(RUNTIME_PAIRS_LINEAGE.stage, {
  emitted: outcomeCode('2026-11-15', 'A pair emitted to the runtime orbit file as a record of its own.'),
  'dropped.primary-unresolved': outcomeCode('2026-11-15', 'A pair whose primary resolves to no catalogue record.'),
  'dropped.secondary-unresolved': outcomeCode('2026-11-15', 'A pair whose secondary resolves to no catalogue record.'),
  'dropped.degenerate-idx': outcomeCode('2026-11-15', 'A pair whose two ends resolve to one catalogue record.'),
  'dropped.same-relation-alias': outcomeCode('2026-11-15', 'A pair naming the same physical link as the kept pair of its (primary, secondary) records, at another granularity.'),
  'dropped.duplicate-relation': outcomeCode('2026-11-15', 'A pair whose distinct star collapsed onto the records of another pair, the one kept: a missing minted slot.'),
});

export type RuntimePairsCounts = StageCounts<typeof RUNTIME_PAIRS_CODES>;

const COLLAPSED_ROWS = new Map([
  ['multiples:07096+3828-A,BD/BD', '07096+3828 BD, onto A,BC\'s records: BC, BD and B share one Gaia source'],
]);

export const RUNTIME_PAIRS_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(
    RUNTIME_PAIRS_CODES, 'dropped.duplicate-relation',
    'no two distinct stars collapse onto one pair of records but the rows named (README.md#shared-slots-and-duplicate-relations)',
    COLLAPSED_ROWS,
  ),
];

function fateBranch(fate: PairFate) {
  return fate.kind === 'emitted' ? 'emitted' as const : `dropped.${fate.kind}` as const;
}

export function runtimePairsLineageLines(resolved: readonly ResolvedPair[], fates: readonly PairFate[]): LineageLine[] {
  return resolved.map(({ pair }, i) => {
    const fate = fates[i];
    const evidence = 'kept' in fate ? [resolved[fate.kept].pair.origin] : [];
    return stageLineageLine(RUNTIME_PAIRS_CODES, stageRow(RUNTIME_PAIRS_CODES, pair.origin, fateBranch(fate), {}, evidence));
  });
}
