// The four-witness rule: which HD a record on a close pair ships. See README.md#which-witness-decides-a-close-pairs-hd.

import { hdNumbers, type SimbadTycHdIndex } from './simbad-tyc-hd-parse';

export interface ClosePairWitnesses {
  /** IV/25's HD set for a Tycho entry, every row of an `n_hd=2` entry. */
  iv25Hds: (tyc: string) => ReadonlySet<number> | undefined;
  simbadTycHd: SimbadTycHdIndex;
  /** SIMBAD's object (oid) for a Gaia DR3 source. */
  simbadObjectOf: (sourceId: string) => number | undefined;
}

/** IV/25's HD set per Tycho entry: an `n_hd=2` entry prints one row per HD. */
export function iv25HdSets(rows: Iterable<{ readonly tyc: string; readonly hd: number }>): Map<string, Set<number>> {
  const sets = new Map<string, Set<number>>();
  for (const { tyc, hd } of rows) {
    const at = sets.get(tyc);
    if (at === undefined) sets.set(tyc, new Set([hd]));
    else at.add(hd);
  }
  return sets;
}

/** see README.md#the-verdicts */
export type ClosePairVerdict =
  | { readonly kind: 'unanswered' | 'unasked' | 'split' | 'uncontested' | 'refuse' | 'source-silent' | 'ambiguous' }
  | { readonly kind: 'move'; readonly hd: number };

export function closePairHdVerdict(
  record: { tyc: string | null; gaiaSourceId: string | null; hd: number | null },
  w: ClosePairWitnesses,
): ClosePairVerdict {
  const answer = record.tyc === null ? undefined : w.simbadTycHd.get(record.tyc);
  const printed = record.tyc === null ? undefined : w.iv25Hds(record.tyc);
  if (printed === undefined) return { kind: 'unanswered' };
  if (answer === undefined) return { kind: record.hd === null || printed.has(record.hd) ? 'unanswered' : 'unasked' };
  if (answer === 'no-hd') return { kind: 'unanswered' };
  const named = hdNumbers(answer);
  const shared = named.filter((hd) => printed.has(hd));
  if (shared.length === 0) return { kind: 'split' };
  if (record.hd !== null && (printed.has(record.hd) || named.includes(record.hd))) return { kind: 'uncontested' };
  const ofSource = record.gaiaSourceId === null ? undefined : w.simbadObjectOf(record.gaiaSourceId);
  if (ofSource === undefined) return { kind: 'source-silent' };
  if (ofSource !== answer.simbadOid) return { kind: 'refuse' };
  if (shared.length > 1) return { kind: 'ambiguous' };
  return { kind: 'move', hd: shared[0] };
}
