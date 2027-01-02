// The pair rule: which Tycho-2 entry of a resolved pair a HIP's record sits on. See README.md.

import { pushTo } from '../../../../util/map-buckets-pure';
import { linkTablesFrom, type LinkTables } from '../../../primaries/link-tables-pure';
import type { PrimaryTables } from '../../../primaries/primaries-index-pure';
import type { Tycho2Row } from '../../../tycho2-parse';
import {
  hipparcosAstrometry, witnessHipparcos, type WitnessSeparation, type WitnessVerdict,
} from '../../positional-witness/positional-witness-pure';
import type { PairReviewReason } from '../../ledger-rows-pure';

/** What HIP2's position found where it named no one entry. */
export type UnwitnessedPosition =
  | Extract<WitnessVerdict, { kind: 'none' | 'several' }>
  | { readonly kind: 'no-hip2-position' };

/** Why the pair rule names no owner; where neither witness did, what the position test found. */
export type PairQueued =
  | { readonly reason: 'unwitnessed'; readonly position: UnwitnessedPosition }
  | { readonly reason: Exclude<PairReviewReason, 'unwitnessed'> };

/** What named the pair's owner entry. see README.md#connected-is-not-unique--the-pair-rule */
export type PairWitness =
  | { readonly by: 'gaia'; readonly sourceId: string }
  | { readonly by: 'position'; readonly separations: readonly WitnessSeparation[] };

export interface PairLinks {
  links: LinkTables;
  /** Tycho-2's own `hip` column, inverted: every entry naming the HIP. */
  hipEntries: ReadonlyMap<number, readonly string[]>;
  /** HIP2's position held against the entries; null where HIP2 gives the HIP no position and proper motion. */
  positionWitness: (hip: number, entries: readonly string[]) => WitnessVerdict | null;
}

function tycho2HipEntries(tycho2: ReadonlyMap<string, { readonly hip: number | null }>): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const [tyc, r] of tycho2) if (r.hip !== null) pushTo(out, r.hip, tyc);
  for (const entries of out.values()) entries.sort();
  return out;
}

/** Every entry the pair rule can put a HIP on: each whose HIP Tycho-2 gives to another entry too. */
export function pairEntries(tycho2: ReadonlyMap<string, { readonly hip: number | null }>): string[] {
  return [...tycho2HipEntries(tycho2).values()].filter((entries) => entries.length > 1).flat();
}

/** see README.md#connected-is-not-unique--the-pair-rule */
export function pairRuleTycs(
  iv25Tycs: Iterable<string>, tycho2: ReadonlyMap<string, { readonly hip: number | null }>,
): string[] {
  return [...iv25Tycs, ...pairEntries(tycho2)];
}

export function pairLinksFrom(tables: PrimaryTables): PairLinks {
  const entryRow = (tyc: string): Tycho2Row => {
    const row = tables.tycho2.get(tyc);
    if (row === undefined) throw new Error(`pair rule: Tycho-2 entry ${tyc} has no row`);
    return row;
  };
  return {
    links: linkTablesFrom(tables),
    hipEntries: tycho2HipEntries(tables.tycho2),
    positionWitness: (hip, entries) => {
      const row = tables.hip2.astrometry.get(hip);
      const astrometry = row === undefined ? null : hipparcosAstrometry(row);
      return astrometry === null ? null : witnessHipparcos(astrometry, entries.map(entryRow));
    },
  };
}

/** see README.md#connected-is-not-unique--the-pair-rule */
export function pairOwner(
  hip: number, entries: readonly string[], { links, positionWitness }: Pick<PairLinks, 'links' | 'positionWitness'>,
): { owner: string; witness: PairWitness } | PairQueued {
  const position = positionWitness(hip, entries);
  if (position?.kind === 'match') return { owner: position.tyc, witness: { by: 'position', separations: position.separations } };
  const sourceId = links.sourceOf.hip(hip);
  if (sourceId === null) return { reason: 'unwitnessed', position: position ?? { kind: 'no-hip2-position' } };
  const matches = entries.filter((tyc) => links.sourceOf.tyc(tyc) === sourceId);
  if (matches.length === 0) return { reason: 'no_entry_matches' };
  if (matches.length > 1) return { reason: 'several_match' };
  return { owner: matches[0], witness: { by: 'gaia', sourceId } };
}
