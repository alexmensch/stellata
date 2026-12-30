// Each pair of records drawn inside one another, as the `overlap` lineage stage, and its invariant. See README.md#overlap-lineage.

import { namedRow, namedRowsInvariant, type LineageInvariant } from '../lineage/invariants/lineage-invariant-pure';
import { compareUtf8, stageLineageLine, stageRow, type LineageLine } from '../lineage/lineage-row-pure';
import { outcomeCode, stageCodes, type StageCounts } from '../lineage/reason-codes/reason-codes-pure';
import { OVERLAP_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import type { Sorted } from '../record/record-phase';

export const OVERLAP_LINEAGE_BUDGET = { gzipBytes: 2_000, writeMs: 1_000 };

export const OVERLAP_CODES = stageCodes(OVERLAP_LINEAGE.stage, {
  inside: outcomeCode('2026-11-15', 'A record drawn inside another at the positions the catalogue ships, no orbit chain holding them apart; params name the other record.'),
});

export type OverlapCounts = StageCounts<typeof OVERLAP_CODES>;

const KNOWN_OVERLAPS = new Map([
  [namedRow('multiples:00335+4006-Aa,Ab/Ab', { other: 'multiples:00335+4006-Aa1,Aa2/Aa2' }), 'WDS 00335+4006: Ab of Aa,Ab and Aa2 of Aa1,Aa2, both given the separation WDS measured for AB'],
  [namedRow('multiples:04331+2410-Aa,b1/b1', { other: 'multiples:04331+2410-Aa,b2/b2' }), 'WDS 04331+2410: b1 and b2, siblings of Aa'],
  [namedRow('multiples:08480+0308-AB/B', { other: 'multiples:08480+0308-AC/C' }), 'WDS 08480+0308: B and C, siblings of A, listed by WDS at one position'],
  [namedRow('multiples:10333+0622-AB/B', { other: 'multiples:10333+0622-AC/C' }), 'WDS 10333+0622: B and C, siblings of A'],
  [namedRow('multiples:14089-4328-AD/D', { other: 'multiples:14089-4328-AE/E' }), 'WDS 14089-4328: D and E, siblings of A'],
]);

export const OVERLAP_INVARIANTS: readonly LineageInvariant[] = [
  namedRowsInvariant(
    OVERLAP_CODES, 'inside',
    'no record is drawn inside another outside an orbit chain but the pairs named (README.md#overlap-gate)',
    KNOWN_OVERLAPS,
  ),
];

/** One row per pair, keyed on the origin key first in byte order, so a pair keeps its row however the records sort. */
export function overlapLineageLines(
  pairs: readonly (readonly [number, number])[], records: Sorted<{ readonly originKey: string }>,
): LineageLine[] {
  return pairs.map(([a, b]) => {
    const [key, other] = [records[a].originKey, records[b].originKey].sort(compareUtf8);
    return stageLineageLine(OVERLAP_CODES, stageRow(OVERLAP_CODES, key, 'inside', { other }, []));
  });
}
