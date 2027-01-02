// The search index's entries and the search stage's count block. See README.md.

import {
  buildSearchEntry, type SearchEntry, type SearchEntrySource,
} from '../../../src/catalog-format/record/catalog-pure';
import { withPreferredNumbers } from '../../../src/catalog-format/naming/star-naming-pure';
import type { ComponentDesignation } from '../companions/record-index/record-index';
import type { Finalised } from './record-phase';

/** The search stage's count block. */
export type SearchCounts = {
  /** Entries in search-index.json (stars with at least one searchable
   *  identifier). */
  searchEntries: number;
  /** Search entries carrying `dc` — a designation constellation that
   *  differs from the record's positional one, so its Bayer / Flamsteed /
   *  GCVS aliases are built against the designation's constellation instead
   *  (ρ Aql / 67 Aql). */
  designationConMismatch: number;
};

/** Ordered as README.md#search-entry-order says, on `sortedKey`: each lit record's apparent V, by record index. */
export function buildSearchIndex(
  { records, displayNames }: Finalised<SearchEntrySource>,
  components: ReadonlyMap<number, ComponentDesignation>,
  sortedKey: readonly number[],
): { entries: SearchEntry[]; counts: SearchCounts } {
  const entries: SearchEntry[] = [];
  let designationConMismatch = 0;
  for (let i = 0; i < records.length; i++) {
    const entry = buildSearchEntry(withPreferredNumbers(records[i]), displayNames[i], i, components.get(i));
    if (entry === null) continue;
    entries.push(entry);
    if (entry.dc !== undefined) designationConMismatch++;
  }
  const v = ({ i }: SearchEntry): number => sortedKey[i] ?? Number.MAX_VALUE;
  entries.sort((a, b) => v(a) - v(b) || a.i - b.i);
  return { entries, counts: { searchEntries: entries.length, designationConMismatch } };
}

export function searchIndexSummary(counts: SearchCounts, bytes: number): string {
  return `${counts.searchEntries} searchable entries, ${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
