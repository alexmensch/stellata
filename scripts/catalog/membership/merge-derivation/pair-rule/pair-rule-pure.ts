// The pair rule: which Tycho-2 entry of a resolved pair a HIP's record sits on, applied to the spine rows with its refusals and dispositions. See README.md.

import { pushTo } from '../../../../util/map-buckets-pure';
import { linkTablesFrom, type LinkTables } from '../../../spine/association-audit-pure';
import { rowIndexByTyc, spineIds, type SpineRow } from '../../../spine/inherited-spine-pure';
import type { PrimaryTables } from '../../../spine/primaries-audit-pure';
import type { Tycho2Row } from '../../../tycho2-parse';
import { hdNumbers, type SimbadTycHdRow } from '../../../simbad/simbad-tyc-hd-parse';
import {
  hipparcosAstrometry, witnessHipparcos, type WitnessSeparation, type WitnessVerdict,
} from '../../positional-witness/positional-witness-pure';
import type { PairReviewReason } from '../../ledger-rows-pure';
import type { PairDisposition, PairDispositionBasis } from '../../pair-review-dispositions-pure';

/** What the pair rule decides about one row. */
export type PairDivergence =
  | { readonly kind: 'pair-confirmed'; readonly hip: number; readonly owner: string; readonly witness: PairWitness }
  | {
    readonly kind: 'pair-moves';
    readonly hip: number;
    readonly owner: string;
    readonly witness: PairWitness;
    /** `record` when the owner entry is another spine record's, which takes the HIP. */
    readonly onto: PairMoveTarget;
  }
  | ({ readonly kind: 'pair-review'; readonly hip: number; readonly entries: readonly string[] } & PairQueued)
  | {
    readonly kind: 'pair-disposed';
    readonly owner: PairDisposedOwner;
    readonly hip: number;
    readonly keep: string;
    readonly basis: PairDispositionBasis;
    readonly onto: PairDisposedTarget;
  };

/** What HIP2's position found where it named no one entry. */
export type UnwitnessedPosition =
  | Extract<WitnessVerdict, { kind: 'none' | 'several' }>
  | { readonly kind: 'no-hip2-position' };

/** Why the pair rule names no owner; where neither witness did, what the position test found. */
export type PairQueued =
  | { readonly reason: 'unwitnessed'; readonly position: UnwitnessedPosition }
  | { readonly reason: Exclude<PairReviewReason, 'unwitnessed'> };
type PairRefusal = Extract<PairReviewReason, 'gate_refused' | 'simbad_refused'>;

/** What named the pair's owner entry. see README.md#connected-is-not-unique--the-pair-rule */
export type PairWitness =
  | { readonly by: 'gaia'; readonly sourceId: string }
  | { readonly by: 'position'; readonly separations: readonly WitnessSeparation[] };

export const PAIR_MOVE_TARGETS = ['entry', 'record'] as const;
export type PairMoveTarget = (typeof PAIR_MOVE_TARGETS)[number];
/** see README.md#disposing-a-queued-pair */
export const PAIR_DISPOSED_TARGETS = ['stays', 'addition', ...PAIR_MOVE_TARGETS] as const;
export type PairDisposedTarget = (typeof PAIR_DISPOSED_TARGETS)[number];
/** Whether the rule's witnesses named an owner entry the disposition decides in place of. */
export const PAIR_DISPOSED_OWNERS = ['unnamed', 'named'] as const;
export type PairDisposedOwner = (typeof PAIR_DISPOSED_OWNERS)[number];
/** What `applyPairRule` decided on a row the Gaia test would move, or a disposition settled. */
export type PairDecision = Extract<PairDivergence, { kind: 'pair-moves' | 'pair-review' | 'pair-disposed' }>;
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

/** see README.md#applying-the-pair-rule */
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

/** The pair rule's verdict on a spine row whose HIP Tycho-2 gives to two or
 *  more entries, and the HIP the row's other cells derive from. */
export function pairVerdict(row: SpineRow, spineHip: number | null, m: PairLinks): {
  divergence: PairDivergence | null;
  hip: number | null;
} {
  const tycho2Hip = row.tyc === '' ? null : m.links.tycHip.get(row.tyc) ?? null;
  const hip = spineHip ?? tycho2Hip;
  const entries = hip === null ? [] : m.hipEntries.get(hip) ?? [];
  if (hip === null || entries.length < 2 || !entries.includes(row.tyc)) return { divergence: null, hip };
  const verdict = pairOwner(hip, entries, m);
  if (spineHip === null) {
    return { divergence: null, hip: 'owner' in verdict && verdict.owner === row.tyc ? hip : null };
  }
  if ('reason' in verdict) return { divergence: { kind: 'pair-review', hip, entries, ...verdict }, hip };
  return {
    divergence: verdict.owner === row.tyc
      ? { kind: 'pair-confirmed', hip, owner: verdict.owner, witness: verdict.witness }
      : { kind: 'pair-moves', hip, owner: verdict.owner, witness: verdict.witness, onto: 'entry' },
    hip,
  };
}

type PairMove = Extract<PairDivergence, { kind: 'pair-moves' }>;
type PairRuleResult = {
  rows: SpineRow[];
  decided: ReadonlyMap<number, PairDecision>;
  /** Rows a HIP moved onto from another spine record. */
  received: ReadonlySet<number>;
  /** HIPs a disposition settled. */
  disposed: ReadonlySet<number>;
};

/** see README.md#disposing-a-queued-pair */
function requireDispositionsUsed(dispositions: ReadonlyMap<number, PairDisposition>, disposed: ReadonlySet<number>): void {
  const unused = [...dispositions.keys()].filter((hip) => !disposed.has(hip));
  if (unused.length > 0) throw new Error(`pair-review dispositions change nothing the pair rule does: ${unused.join(', ')}`);
}

/** Whether a move of the rule's own can make a disposition redundant: `final` where its refusals are known, `provisional`
 *  where they are not (the astrometry request's arrangement). see README.md#disposing-a-queued-pair */
type MoveStanding = 'final' | 'provisional';

function applyMoves(
  kept: readonly SpineRow[],
  m: PairLinks,
  dispositions: ReadonlyMap<number, PairDisposition>,
  standing: MoveStanding,
  refusal: (move: PairMove, receiver: SpineRow) => PairRefusal | null,
): PairRuleResult {
  const rows = [...kept];
  const byTyc = rowIndexByTyc(kept);
  const decided = new Map<number, PairDecision>();
  const received = new Set<number>();
  const owners = new Set<string>();
  const disposed = new Set<number>();
  const receiverOf = (row: SpineRow, hip: number, owner: string): { j: number | undefined; receiver: SpineRow } => {
    const j = byTyc.get(owner);
    if (j !== undefined && kept[j].hip !== '') {
      throw new Error(`pair rule: HIP ${hip} moves onto ${owner}, whose spine record carries HIP ${kept[j].hip}`);
    }
    return { j, receiver: j === undefined ? { ...row, tyc: owner } : { ...kept[j], hip: String(hip) } };
  };
  const claim = (owner: string): void => {
    if (owners.has(owner)) throw new Error(`pair rule: two HIPs move onto Tycho-2 entry ${owner}`);
    owners.add(owner);
  };
  const moveTarget = (entry: string): PairMoveTarget => (byTyc.has(entry) ? 'record' : 'entry');
  const place = (i: number, owner: string, { j, receiver }: ReturnType<typeof receiverOf>): void => {
    claim(owner);
    if (j === undefined) {
      rows[i] = receiver;
      return;
    }
    rows[i] = { ...rows[i], hip: '' };
    rows[j] = receiver;
    received.add(j);
  };
  const isOwnHdStar = (row: SpineRow, entry: string): boolean => {
    const rowHds = m.links.tycHd.get(row.tyc) ?? new Set<number>();
    const entryHds = m.links.tycHd.get(entry) ?? new Set<number>();
    return !byTyc.has(entry) && rowHds.size > 0 && entryHds.size > 0 && [...entryHds].every((hd) => !rowHds.has(hd));
  };
  const disposedTarget = (row: SpineRow, keep: string): PairDisposedTarget => {
    if (keep === row.tyc) return 'stays';
    return isOwnHdStar(row, keep) ? 'addition' : moveTarget(keep);
  };
  const dispose = (i: number, hip: number, d: PairDisposition, onto: PairDisposedTarget, owner: PairDisposedOwner): void => {
    disposed.add(hip);
    if (onto === 'addition') {
      claim(d.keepEntry);
      rows[i] = { ...rows[i], hip: '' };
    } else if (onto !== 'stays') place(i, d.keepEntry, receiverOf(kept[i], hip, d.keepEntry));
    decided.set(i, { kind: 'pair-disposed', owner, hip, keep: d.keepEntry, basis: d.basis, onto });
  };
  kept.forEach((row, i) => {
    const verdict = pairVerdict(row, spineIds(row).hip, m).divergence;
    if (verdict?.kind !== 'pair-moves' && verdict?.kind !== 'pair-review' && verdict?.kind !== 'pair-confirmed') return;
    const { hip } = verdict;
    const entries = m.hipEntries.get(hip)!;
    const refused = verdict.kind === 'pair-moves' ? refusal(verdict, receiverOf(row, hip, verdict.owner).receiver) : null;
    const d = dispositions.get(hip);
    if (d !== undefined) {
      if ([...d.entries].sort().join('|') !== entries.join('|')) {
        throw new Error(`pair-review disposition for HIP ${hip} restates ${d.entries.join('|')}, but the pair is ${entries.join('|')}: review it again`);
      }
      const onto = disposedTarget(row, d.keepEntry);
      const redundant = verdict.kind === 'pair-confirmed' ? onto === 'stays'
        : verdict.kind === 'pair-moves' && refused === null && standing === 'final'
          && d.keepEntry === verdict.owner && onto === moveTarget(verdict.owner);
      if (!redundant) {
        dispose(i, hip, d, onto, verdict.kind === 'pair-review' || refused !== null ? 'unnamed' : 'named');
        return;
      }
    }
    if (verdict.kind !== 'pair-moves') return;
    if (refused !== null) {
      decided.set(i, { kind: 'pair-review', hip, entries, reason: refused });
      return;
    }
    place(i, verdict.owner, receiverOf(row, hip, verdict.owner));
    decided.set(i, { ...verdict, onto: moveTarget(verdict.owner) });
  });
  return { rows, decided, received, disposed };
}

/** The HIPs a disposition took off a spine record for the kept entry's addition. see README.md#disposing-a-queued-pair */
export function hipsForAdditions(decided: ReadonlyMap<number, PairDecision>): Set<number> {
  return new Set([...decided.values()].flatMap((d) => (d.kind === 'pair-disposed' && d.onto === 'addition' ? [d.hip] : [])));
}

/** One pass of the pair rule; a disposition it leaves unused is `settlePairRule`'s to refuse.
 *  see README.md#applying-the-pair-rule */
export function applyPairRule(
  kept: readonly SpineRow[],
  m: PairLinks,
  binds: (row: SpineRow) => string | null,
  refused: ReadonlySet<number>,
  dispositions: ReadonlyMap<number, PairDisposition>,
): PairRuleResult {
  return applyMoves(kept, m, dispositions, 'final', (move, receiver) => {
    if (move.witness.by === 'gaia' && binds(receiver) !== move.witness.sourceId) return 'gate_refused';
    return refused.has(move.hip) ? 'simbad_refused' : null;
  });
}

/** `requested`: the TYCs SIMBAD's TYC→HD pull asks whatever the manifest holds. see README.md#applying-the-pair-rule */
export function requestedTycHds(
  pull: ReadonlyMap<string, SimbadTycHdRow>, requested: Iterable<string>,
): (tyc: string) => readonly number[] {
  const asked = new Set(requested);
  return (tyc) => {
    if (!asked.has(tyc)) {
      throw new Error(`pair rule: owner entry ${tyc} is neither an IV/25 entry nor a pair's, so SIMBAD's TYC→HD pull need not have asked for it`);
    }
    const row = pull.get(tyc);
    return row === undefined ? [] : hdNumbers(row);
  };
}

/** see README.md#applying-the-pair-rule */
export function simbadRefusedMoves(
  rows: readonly SpineRow[],
  decided: ReadonlyMap<number, PairDecision>,
  shippedHd: (row: number) => number | null,
  tycHds: (tyc: string) => readonly number[],
): Set<number> {
  const byTyc = rowIndexByTyc(rows);
  const out = new Set<number>();
  for (const d of decided.values()) {
    if (d.kind !== 'pair-moves') continue;
    const hd = shippedHd(byTyc.get(d.owner)!);
    const named = tycHds(d.owner);
    if (hd !== null && named.length > 0 && !named.includes(hd)) out.add(d.hip);
  }
  return out;
}

/** The pair rule to its fixed point under the SIMBAD check: `downstream` carries one pass's rows to the HDs they ship.
 *  see README.md#applying-the-pair-rule */
export function settlePairRule<T>(
  kept: readonly SpineRow[],
  m: PairLinks,
  binds: (row: SpineRow) => string | null,
  dispositions: ReadonlyMap<number, PairDisposition>,
  tycHds: (tyc: string) => readonly number[],
  downstream: (pair: PairRuleResult) => { value: T; shippedHd: (row: number) => number | null },
): PairRuleResult & { value: T } {
  const refused = new Set<number>();
  for (;;) {
    const pair = applyPairRule(kept, m, binds, refused, dispositions);
    const { value, shippedHd } = downstream(pair);
    const newlyRefused = simbadRefusedMoves(pair.rows, pair.decided, shippedHd, tycHds);
    if (newlyRefused.size === 0) {
      requireDispositionsUsed(dispositions, pair.disposed);
      return { ...pair, value };
    }
    for (const hip of newlyRefused) refused.add(hip);
  }
}

/** see README.md#applying-the-pair-rule */
export function applyEveryPairMove(
  kept: readonly SpineRow[], m: PairLinks, dispositions: ReadonlyMap<number, PairDisposition>,
): SpineRow[] {
  const { rows, disposed } = applyMoves(kept, m, dispositions, 'provisional', () => null);
  requireDispositionsUsed(dispositions, disposed);
  return rows;
}
