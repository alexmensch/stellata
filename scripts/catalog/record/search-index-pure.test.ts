import { describe, expect, it } from 'vitest';

import type { SearchEntrySource } from '../../../src/catalog-format/record/catalog-pure';
import { allocatedSids, enterPhase, finalise, type Finalised } from './record-phase';
import { buildSearchIndex, searchIndexSummary } from './search-index-pure';

function source(over: Partial<SearchEntrySource>): SearchEntrySource {
  return {
    bayer: null, bayerSup: null, bayerComponent: null, gould: null, gouldHalf: null,
    aliases: [], flam: null, hip: null, hd: null, hr: null, hdAlt: [], hrAlt: [], gl: null,
    gcvsName: null, conIndex: 3, desigCon: { via: 'none' }, spectDisplay: null, ...over,
  };
}

function finalised(records: SearchEntrySource[], displayNames: (string | null)[]): Finalised<SearchEntrySource> {
  return finalise(enterPhase('sorted', records), allocatedSids(records.map((_, i) => i + 1)), displayNames);
}

describe('buildSearchIndex', () => {
  it('keeps the searchable records, a display name among them, and counts the ones naming another constellation', () => {
    const { entries, counts } = buildSearchIndex(finalised([
      source({ hip: 1 }),
      source({}),
      source({ flam: { number: 67, conIndex: 4 }, desigCon: { index: 4 } }),
      source({}),
      source({}),
    ], [null, null, null, null, 'Vega']), new Map([[3, { comp: 'B', primaryIdx: 0, inSystem: true }]]), [1, 2, 3, 4, 5]);
    expect(entries.map((e) => e.i)).toEqual([0, 2, 3, 4]);
    expect(entries[3].p).toBe('Vega');
    expect(counts).toEqual({ searchEntries: 4, designationConMismatch: 1 });
    expect(searchIndexSummary(counts, 3 * 1024 * 1024)).toBe('4 searchable entries, 3.00 MB');
  });

  it('puts a bright star ahead of a fainter record the constellation figures sorted first, and no-light records last', () => {
    const { entries } = buildSearchIndex(finalised([source({ hip: 1 }), source({ hip: 2 }), source({ hip: 3 }), source({ hip: 4 })], [null, null, null, null]), new Map(), [-26, 6.8, 2.1]);
    expect(entries.map((e) => e.i)).toEqual([0, 2, 1, 3]);
  });

  it('shows the lowest HD and HR number a record answers to, the rest as aliases', () => {
    const { entries } = buildSearchIndex(finalised([
      source({ hd: 281098, hdAlt: [35908], hr: 7002, hrAlt: [7001] }),
    ], [null]), new Map(), [1]);
    expect(entries).toEqual([{ i: 0, hd: 35908, hda: [281098], hr: 7001, hra: [7002], c: 3 }]);
  });
});
