// Each spine row's merge decision held against what the primaries' own links derive, row by row: the divergences the switch off the spine must settle. See README.md.

import {
  linkTablesFrom, partitionRow, type KeyCell, type LinkTables,
} from '../../spine/association-audit-pure';
import { rowIndexByTyc, spineIds, type SpineIds, type SpineRow } from '../../spine/inherited-spine-pure';
import { bareGjKey, type PrimaryTables } from '../../spine/primaries-audit-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import type { GlieseRow, V70aAstrometry } from '../../gliese-parse-pure';
import type { Tycho2Row } from '../../tycho2-parse';
import {
  hipparcosAstrometry, witnessHipparcos, witnessV70a, type WitnessSeparation, type WitnessVerdict,
} from '../positional-witness/positional-witness-pure';
import { aliasValues, confirmsLabel, formatGlieseDisplay, withAliasValues } from '../../classic-ids/label-merge/label-merge-pure';
import type { ManifestRecord } from '../membership-manifest-tsv';
import {
  closePairHdVerdict, type ClosePairVerdict, type ClosePairWitnesses,
} from '../../simbad/close-pair-hd-pure';
import { cns5Gl } from '../additions/addition-items-pure';
import { hdNumbers, type SimbadTycHdRow } from '../../simbad/simbad-tyc-hd-parse';
import type { PairReviewReason } from '../ledger-rows-pure';
import type { PairDisposition, PairDispositionBasis } from '../pair-review-dispositions-pure';
import {
  DIFFERS_DISPOSED_CELLS, type DiffersDisposedCell, type DiffersDispositionBasis, type DiffersDispositions,
} from './differs-dispositions-pure';

/** The cells a spine row can leave empty that a primary's link fills. */
export const DERIVED_ONLY_CELLS = ['hip', 'hd', 'hr', 'gl'] as const satisfies readonly KeyCell[];
export type DerivedOnlyCell = (typeof DERIVED_ONLY_CELLS)[number];


/** A primary's link from one cell of the row to another: `to` is the cell
 *  it fills, `from` the cell it reads. */
export const DIFFERS_LINKS = [
  { to: 'hip', from: 'tyc', key: 'hip<tyc' },
  { to: 'hd', from: 'tyc', key: 'hd<tyc' },
  { to: 'hd', from: 'hip', key: 'hd<hip' },
  { to: 'hr', from: 'hd', key: 'hr<hd' },
  { to: 'gl', from: 'hip', key: 'gl<hip' },
  { to: 'gl', from: 'hd', key: 'gl<hd' },
] as const satisfies readonly { to: KeyCell; from: KeyCell; key: string }[];
export type DiffersLink = (typeof DIFFERS_LINKS)[number];
type DiffersCell = DiffersLink['to'];

/** What settles a differs cell without review, per cell. see README.md#settling-a-differs-cell */
export const DIFFERS_SETTLEMENTS_BY_CELL = {
  hip: [],
  hd: ['close-pair-uncontested', 'close-pair-refuse'],
  hr: ['v50-pair'],
  gl: ['cns5-source', 'cns5-hip'],
} as const satisfies Record<DiffersCell, readonly string[]>;
export type DiffersSettlement<C extends DiffersCell = DiffersCell> = (typeof DIFFERS_SETTLEMENTS_BY_CELL)[C][number];
type DiffersQueueReason =
  | 'close-pair-unanswered' | 'close-pair-split' | 'close-pair-source-silent' | 'close-pair-ambiguous' | 'close-pair-move' | 'no-rule';
export type DiffersVerdict<C extends DiffersCell = DiffersCell> =
  | { readonly settled: DiffersSettlement<C> }
  | { readonly queued: DiffersQueueReason };

/** A cell no rule settles that a disposition does. see README.md#disposing-a-queued-differs-cell */
export type DiffersDisposed = { readonly disposed: DiffersDispositionBasis; readonly queued: DiffersQueueReason };

/** see README.md#settling-a-derived-only-cell */
export const DERIVED_ONLY_CONFIRMS_BY_CELL = {
  hip: [],
  hd: ['close-pair-uncontested'],
  hr: ['v50-pair'],
  gl: ['cns5-source', 'cns5-hip'],
} as const satisfies { [C in DiffersCell]: readonly DiffersSettlement<C>[] };
export type DerivedOnlyConfirm<C extends DerivedOnlyCell = DerivedOnlyCell> = (typeof DERIVED_ONLY_CONFIRMS_BY_CELL)[C][number];
/** see README.md#settling-a-derived-only-cell */
export const DERIVED_ONLY_MOVES_BY_CELL = {
  hip: [],
  hd: [],
  hr: ['v50-pair'],
  gl: ['cns5-source', 'cns5-hip'],
} as const satisfies { [C in DerivedOnlyCell]: readonly DerivedOnlyConfirm<C>[] };
export type DerivedOnlyMove<C extends DerivedOnlyCell = DerivedOnlyCell> = (typeof DERIVED_ONLY_MOVES_BY_CELL)[C][number];
/** A settlement that decides a differs cell but never confirms a derived-only value. */
type DerivedOnlyRefusal = Exclude<DiffersSettlement, DerivedOnlyConfirm>;
export type DerivedOnlyQueueReason =
  | DiffersQueueReason | DerivedOnlyRefusal | 'close-pair-held' | 'both-confirmed' | 'several-holders' | 'ships-other';
/** `fills`: no other record ships the value and the rule names this record. `holder`: another record ships
 *  it and the rule stands by that record. `moves`: the rule names this record and not the holder.
 *  `refused`: the value is another star's. */
export type DerivedOnlyVerdict<C extends DerivedOnlyCell = DerivedOnlyCell> =
  | { readonly settled: 'shipped' }
  | { readonly fills: DerivedOnlyConfirm<C> }
  | { readonly holder: DiffersSettlement<C> }
  | { readonly moves: DerivedOnlyMove<C>; readonly from: string }
  | (C extends 'gl' ? { readonly refused: 'cns5-other-star' } : never)
  | { readonly queued: DerivedOnlyQueueReason; readonly held: boolean };

type DerivedOnlyOf<C extends DerivedOnlyCell> = {
  readonly kind: 'derived-only';
  readonly cell: C;
  readonly value: string;
  readonly verdict: DerivedOnlyVerdict<C>;
};
type DerivedOnly = { [C in DerivedOnlyCell]: DerivedOnlyOf<C> }[DerivedOnlyCell];

/** A GJ the record ships that CNS5 numbers otherwise for its HIP. see README.md#the-gj-of-a-hip */
export type Renumbered = {
  readonly kind: 'renumbered';
  readonly cell: 'gl';
  readonly ships: string;
  readonly value: string;
  readonly rule: 'cns5-hip';
};

/** What settles an unlinked cell without review, per cell: `not-shipped` where an earlier rule already
 *  moved the spine's value off the record, else the differs rule for that cell, and for a GJ the positional
 *  witness. see README.md#settling-an-unlinked-cell */
export const UNLINKED_SETTLEMENTS_BY_CELL = {
  tyc: ['not-shipped', 'entry-relabelled'],
  hip: ['not-shipped'],
  hd: ['not-shipped', ...DIFFERS_SETTLEMENTS_BY_CELL.hd],
  hr: ['not-shipped', ...DIFFERS_SETTLEMENTS_BY_CELL.hr],
  gl: ['not-shipped', ...DIFFERS_SETTLEMENTS_BY_CELL.gl, 'v70a-position'],
} as const satisfies Record<KeyCell, readonly string[]>;
export type UnlinkedSettlement<C extends KeyCell = KeyCell> = (typeof UNLINKED_SETTLEMENTS_BY_CELL)[C][number];
type V70aQueueReason = 'v70a-none' | 'no-v70a-astrometry' | 'no-tycho2-entry';
export type UnlinkedVerdict<C extends KeyCell = KeyCell> =
  | { readonly settled: UnlinkedSettlement<C> }
  | { readonly queued: DiffersQueueReason | V70aQueueReason };

type UnlinkedOf<C extends KeyCell> = {
  readonly kind: 'unlinked';
  readonly cell: C;
  readonly witnessed: string;
  readonly published: string;
  readonly verdict: UnlinkedVerdict<C>;
  /** The positional witness's separations, nearest first, where it ran. */
  readonly separations: readonly WitnessSeparation[];
};
type Unlinked = { [C in KeyCell]: UnlinkedOf<C> }[KeyCell];

type DiffersOf<L extends DiffersLink> = {
  readonly kind: 'differs';
  readonly link: L;
  /** The value the record ships in the cell; null where a label rule emptied the spine's. */
  readonly ships: string | null;
  readonly derived: readonly string[];
  readonly verdict: DiffersVerdict<L['to']> | (L['to'] extends DiffersDisposedCell ? DiffersDisposed : never);
};
type Differs = { [K in DiffersLink['key']]: DiffersOf<Extract<DiffersLink, { key: K }>> }[DiffersLink['key']];
export type DisposableLink = Extract<DiffersLink, { to: DiffersDisposedCell }>;
type DisposableDiffers = Extract<Differs, { link: DisposableLink }>;

export const isDisposableLink = (link: DiffersLink): link is DisposableLink => (DIFFERS_DISPOSED_CELLS as readonly string[]).includes(link.to);
export const isDisposable = (d: Differs): d is DisposableDiffers => isDisposableLink(d.link);

export type MergeDivergence =
  | Unlinked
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
  }
  | DerivedOnly
  | Renumbered
  | Differs;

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
export type PairDecision = Extract<MergeDivergence, { kind: 'pair-moves' | 'pair-review' | 'pair-disposed' }>;

/** One CNS5 row's GJ, in the record's form, and the Gaia source the row carries. */
export interface Cns5Named { readonly gl: string; readonly sourceId: string | null }

export interface PairLinks {
  links: LinkTables;
  /** Tycho-2's own `hip` column, inverted: every entry naming the HIP. */
  hipEntries: ReadonlyMap<number, readonly string[]>;
  hdHr: ReadonlyMap<number, number>;
  /** CNS5's rows by their `hip`. */
  cns5ByHip: ReadonlyMap<number, readonly Cns5Named[]>;
  /** V/70A's rows by their `HD`, in the record's GJ form. */
  v70aByHd: ReadonlyMap<number, readonly string[]>;
  /** CNS5's rows by their own Gaia source, in the record's GJ form. */
  cns5BySource: ReadonlyMap<string, readonly string[]>;
  /** HIP2's position held against the entries; null where HIP2 gives the HIP no position and proper motion. */
  positionWitness: (hip: number, entries: readonly string[]) => WitnessVerdict | null;
}

export interface MergeLinks extends PairLinks {
  /** Every spine record that answers to the value in the cell, as shipped. */
  holders: (cell: DerivedOnlyCell, value: string) => readonly HolderCells[];
  closePairWitnesses: ClosePairWitnesses;
  differsDispositions: DiffersDispositions;
  positional: {
    v70a: (gl: string) => V70aAstrometry | null;
    tycho2: (tyc: string) => Tycho2Row | undefined;
  };
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

function tycho2HipEntries(tycho2: ReadonlyMap<string, { readonly hip: number | null }>): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const [tyc, r] of tycho2) if (r.hip !== null) push(out, r.hip, tyc);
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
  const links = linkTablesFrom(tables);
  const hipEntries = tycho2HipEntries(tables.tycho2);
  const cns5ByHip = new Map<number, Cns5Named[]>();
  const cns5BySource = new Map<string, string[]>();
  for (const r of tables.cns5) {
    if (r.hip !== null) push(cns5ByHip, r.hip, { gl: cns5Gl(r)!, sourceId: r.gaiaSourceId });
    if (r.gaiaSourceId !== null) push(cns5BySource, r.gaiaSourceId, cns5Gl(r)!);
  }
  const v70aByHd = new Map<number, string[]>();
  for (const r of tables.gliese.byKey.values()) if (r.hd !== null) push(v70aByHd, r.hd, v70aGl(r));
  const entryRow = (tyc: string): Tycho2Row => {
    const row = tables.tycho2.get(tyc);
    if (row === undefined) throw new Error(`pair rule: Tycho-2 entry ${tyc} has no row`);
    return row;
  };
  return {
    links,
    hipEntries,
    hdHr: hdToHr(links.hrHd),
    cns5ByHip,
    v70aByHd,
    cns5BySource,
    positionWitness: (hip, entries) => {
      const row = tables.hip2.astrometry.get(hip);
      const astrometry = row === undefined ? null : hipparcosAstrometry(row);
      return astrometry === null ? null : witnessHipparcos(astrometry, entries.map(entryRow));
    },
  };
}

export function hdToHr(hrHd: ReadonlyMap<number, number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [hr, hd] of hrHd) {
    const other = out.get(hd);
    if (other !== undefined) throw new Error(`V/50 gives HD ${hd} to both HR ${other} and HR ${hr}`);
    out.set(hd, hr);
  }
  return out;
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

/** A V/70A entry in the record's GJ form, whichever of the catalogue's four prefixes it prints (../../gliese-parse-pure.ts). */
function v70aGl(row: GlieseRow): string {
  return formatGlieseDisplay(`${row.name.replace(/^(Gl|GJ|NN|Wo)\s+/i, '')}${row.comp}`.replace(/\s+/g, ''));
}

/** The pair rule's verdict on a spine row whose HIP Tycho-2 gives to two or
 *  more entries, and the HIP the row's other cells derive from. */
function pairVerdict(row: SpineRow, spineHip: number | null, m: PairLinks): {
  divergence: MergeDivergence | null;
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

type PairMove = Extract<MergeDivergence, { kind: 'pair-moves' }>;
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

/** Each cell the spine row leaves empty that a primary's link fills, from the row's derived HIP. */
function derivedOnlyCells(
  row: SpineRow, { hd }: SpineIds, hip: number | null, shipped: HolderCells, m: MergeLinks,
): MergeDivergence[] {
  const out: MergeDivergence[] = [];
  const hds = new Set<number>(row.tyc === '' ? [] : m.links.tycHd.get(row.tyc) ?? []);
  if (hip !== null) for (const d of m.links.hipHd.get(hip) ?? []) hds.add(d);
  if (hd !== null) hds.add(hd);
  const derivedOnly = (cell: DerivedOnlyCell, values: Iterable<string>): void => {
    for (const value of [...new Set(values)].sort()) {
      out.push({ kind: 'derived-only', cell, value, verdict: derivedOnlyVerdict(cell, value, shipped, m) } as DerivedOnly);
    }
  };
  if (row.hip === '' && hip !== null) derivedOnly('hip', [String(hip)]);
  if (hd === null) derivedOnly('hd', [...hds].map(String));
  if (row.hr === '') derivedOnly('hr', [...hds].flatMap((d) => one(m.hdHr.get(d))).map(String));
  if (row.gl === '') {
    const gls = [
      ...(hip === null ? [] : m.cns5ByHip.get(hip) ?? []).map((r) => r.gl),
      ...[...hds].flatMap((d) => m.v70aByHd.get(d) ?? []),
    ];
    const byKey = new Map<string, string>();
    for (const gl of gls) {
      const key = normaliseGjKey(gl);
      if (key !== null && !byKey.has(key)) byKey.set(key, gl);
    }
    derivedOnly('gl', byKey.values());
  }
  return out;
}

const one = <T>(v: T | undefined): T[] => (v === undefined ? [] : [v]);

/** The GJ CNS5 gives the record, and which of its rows says so. see README.md#the-gj-of-a-hip */
function cns5Naming(
  { hip, gaiaSourceId }: Pick<ShippedCells, 'hip' | 'gaiaSourceId'>, m: Pick<PairLinks, 'cns5ByHip' | 'cns5BySource'>,
): { readonly gls: readonly string[]; readonly by: 'cns5-source' | 'cns5-hip' } | null {
  const own = gaiaSourceId === null ? undefined : m.cns5BySource.get(gaiaSourceId);
  if (own !== undefined) return { gls: own, by: 'cns5-source' };
  const rows = hip === null ? [] : m.cns5ByHip.get(hip) ?? [];
  const unsourced = rows.filter((r) => r.sourceId === null);
  const [row, ...others] = unsourced.length > 0 ? unsourced : rows;
  return row === undefined || others.length > 0 ? null : { gls: [row.gl], by: 'cns5-hip' };
}

/** The record as it would ship carrying `value` in `cell`. */
function carrying<R extends LabelCells>(record: R, cell: DerivedOnlyCell, value: string): R {
  return cell === 'gl' ? { ...record, gl: value } : { ...record, [cell]: Number(value) };
}

/** see README.md#settling-a-derived-only-cell */
function derivedOnlyVerdict<C extends DerivedOnlyCell>(
  cell: C, value: string, shipped: HolderCells, m: MergeLinks,
): DerivedOnlyVerdict<C> {
  if (answersTo(shipped)[cell].some((h) => confirmsLabel(cell, value, h))) return { settled: 'shipped' };
  const rule: (s: ShippedCells, m: MergeLinks) => DiffersVerdict<C> = DIFFERS_VERDICT[cell];
  const own = rule(carrying(shipped, cell, value), m);
  const confirms = DERIVED_ONLY_CONFIRMS_BY_CELL[cell] as readonly DiffersSettlement<C>[];
  const ownConfirm = 'settled' in own && confirms.includes(own.settled) ? own.settled as DerivedOnlyConfirm<C> : null;
  const ownQueue: DerivedOnlyQueueReason = 'queued' in own ? own.queued : own.settled as DerivedOnlyRefusal;
  const unconfirmed = (held: boolean): DerivedOnlyVerdict<C> => (cell === 'gl' && isOtherStarsGj(value, shipped, m)
    ? { refused: 'cns5-other-star' } as DerivedOnlyVerdict<C> : { queued: ownQueue, held });
  const holders = m.holders(cell, value).filter((h) => h.originKey !== shipped.originKey);
  if (ownConfirm !== null && answersTo(shipped)[cell].length > 0) return { queued: 'ships-other', held: holders.length > 0 };
  if (holders.length === 0) return ownConfirm === null ? unconfirmed(false) : { fills: ownConfirm };
  if (holders.length > 1) return { queued: 'several-holders', held: true };
  const theirs = rule(carrying(holders[0], cell, value), m);
  if ('settled' in theirs) return ownConfirm === null ? { holder: theirs.settled } : { queued: 'both-confirmed', held: true };
  if (ownConfirm === null) return unconfirmed(true);
  const moves = DERIVED_ONLY_MOVES_BY_CELL[cell] as readonly DerivedOnlyConfirm<C>[];
  return moves.includes(ownConfirm)
    ? { moves: ownConfirm as DerivedOnlyMove<C>, from: holders[0].originKey }
    : { queued: 'close-pair-held', held: true };
}

/** Whether CNS5 prints the GJ against the record's HIP on a row that is not the record's. */
function isOtherStarsGj(gl: string, shipped: ShippedCells, m: PairLinks): boolean {
  const naming = cns5Naming(shipped, m);
  return naming !== null && !naming.gls.includes(gl) && (m.cns5ByHip.get(shipped.hip!) ?? []).some((r) => r.gl === gl);
}

/** One change to one cell of a record: a fill, a move's landing and a renumbering's new value add; a move's departure
 *  and a renumbering's old value remove. */
export interface LabelEdit {
  readonly cell: DerivedOnlyCell;
  readonly change: 'add' | 'remove';
  readonly value: string;
}

/** The identifier cells a derived-only edit reads and writes. */
type LabelCells = Pick<ShippedCells, 'hip' | 'hd' | 'hdAlt' | 'hr' | 'hrAlt' | 'gl'>;

/** see README.md#settling-a-derived-only-cell */
export function derivedLabelEdits(
  verdicts: readonly { readonly key: string; readonly divergence: MergeDivergence }[],
  records: readonly HolderCells[],
): Map<string, LabelEdit[]> {
  const shipped = new Map<string, LabelCells>(records.map((r) => [r.originKey, r]));
  const edits = new Map<string, LabelEdit[]>();
  const edit = (key: string, e: LabelEdit): void => {
    const record = shipped.get(key);
    if (record === undefined) throw new Error(`derived-only: no spine record ${key} to edit`);
    shipped.set(key, applyLabelEdits(record, [e], key));
    edits.set(key, [...(edits.get(key) ?? []), e]);
  };
  const landedOn = new Map<string, string>();
  for (const { key, divergence: d } of verdicts) {
    if (d.kind !== 'renumbered' && (d.kind !== 'derived-only' || !('fills' in d.verdict || 'moves' in d.verdict))) continue;
    const { cell, value } = d;
    const landing = `${cell}:${cell === 'gl' ? normaliseGjKey(value) ?? value : value}`;
    const other = landedOn.get(landing);
    if (other !== undefined && other !== key) throw new Error(`derived-only: ${cell} ${value} lands on both ${other} and ${key}`);
    landedOn.set(landing, key);
    if (d.kind === 'renumbered') edit(key, { cell, change: 'remove', value: d.ships });
    edit(key, { cell, change: 'add', value });
    if (d.kind === 'derived-only' && 'moves' in d.verdict) edit(d.verdict.from, { cell, change: 'remove', value });
  }
  return edits;
}

/** The record with each edit applied in order; throws on an add into a filled cell or a remove of a value it lacks. */
export function applyLabelEdits<R extends LabelCells>(record: R, edits: readonly LabelEdit[], key: string): R {
  return edits.reduce((r, { cell, change, value }) => {
    if (change === 'remove') return without(r, cell, value);
    if (answersTo(r)[cell].length > 0) throw new Error(`derived-only: ${key} takes ${cell} ${value} into a cell it already fills`);
    return carrying(r, cell, value);
  }, record);
}

/** The record with `value` gone from the cell, its first surviving alias promoted into the display cell. */
function without<R extends LabelCells>(record: R, cell: DerivedOnlyCell, value: string): R {
  const kept = answersTo(record)[cell].filter((v) => !confirmsLabel(cell, value, v));
  if (kept.length === answersTo(record)[cell].length) throw new Error(`derived-only: moving ${cell} ${value} off a record that does not ship it`);
  if (cell === 'gl' || cell === 'hip') return { ...record, [cell]: null };
  return withAliasValues(record, cell, kept.map(Number));
}

/** Every shipped record by each value it answers to, for `MergeLinks.holders`. */
export function shippedHolders(records: readonly HolderCells[]): MergeLinks['holders'] {
  const byCell: Record<DerivedOnlyCell, Map<string, HolderCells[]>> = {
    hip: new Map(), hd: new Map(), hr: new Map(), gl: new Map(),
  };
  const glBase = (gl: string): string | null => {
    const key = normaliseGjKey(gl);
    return key === null ? null : bareGjKey(key);
  };
  for (const r of records) {
    const values = answersTo(r);
    for (const cell of ['hip', 'hd', 'hr'] as const) for (const v of values[cell]) push(byCell[cell], v, r);
    for (const gl of values.gl) {
      const base = glBase(gl);
      if (base !== null) push(byCell.gl, base, r);
    }
  }
  return (cell, value) => {
    if (cell !== 'gl') return byCell[cell].get(value) ?? [];
    const base = glBase(value);
    return (base === null ? [] : byCell.gl.get(base) ?? []).filter((r) => confirmsLabel('gl', value, r.gl!));
  };
}

type LinkKey = DiffersLink['key'];

/** The record as the spine side ships it: what `differs` holds the primaries' links against. */
export type ShippedCells = Pick<ManifestRecord, 'tyc' | 'hip' | 'hd' | 'hdAlt' | 'hr' | 'hrAlt' | 'gl' | 'gaiaSourceId'>;
/** A record another's derived-only value may be held by, with the origin key a move names it by. */
export type HolderCells = ShippedCells & Pick<ManifestRecord, 'originKey'>;

const CLOSE_PAIR_QUEUE = {
  unanswered: 'close-pair-unanswered',
  split: 'close-pair-split',
  'source-silent': 'close-pair-source-silent',
  ambiguous: 'close-pair-ambiguous',
  move: 'close-pair-move',
} as const satisfies Partial<Record<ClosePairVerdict['kind'], DiffersQueueReason>>;

/** see README.md#settling-a-differs-cell */
const DIFFERS_VERDICT: { [C in DiffersCell]: (shipped: ShippedCells, m: MergeLinks) => DiffersVerdict<C> } = {
  hd: (shipped, m) => {
    const { kind } = closePairHdVerdict(shipped, m.closePairWitnesses);
    if (kind === 'uncontested') return { settled: 'close-pair-uncontested' };
    if (kind === 'refuse') return { settled: 'close-pair-refuse' };
    return { queued: CLOSE_PAIR_QUEUE[kind] };
  },
  hr: (shipped, m) =>
    shipped.hd !== null && m.hdHr.get(shipped.hd) === shipped.hr ? { settled: 'v50-pair' } : { queued: 'no-rule' },
  gl: (shipped, m) => {
    const naming = cns5Naming(shipped, m);
    const gl = shipped.gl;
    return gl !== null && naming?.gls.some((c) => confirmsLabel('gl', c, gl)) ? { settled: naming.by } : { queued: 'no-rule' };
  },
  hip: () => ({ queued: 'no-rule' }),
};

/** Every value the record answers to in each label cell: display and aliases. */
function answersTo(shipped: LabelCells): Record<DiffersCell, readonly string[]> {
  return {
    hip: shipped.hip === null ? [] : [String(shipped.hip)],
    hd: aliasValues(shipped, 'hd').map(String),
    hr: aliasValues(shipped, 'hr').map(String),
    gl: shipped.gl === null ? [] : [shipped.gl],
  };
}

const NOT_WITNESSED: readonly WitnessSeparation[] = [];

function v70aVerdict(shipped: ShippedCells, m: MergeLinks): Pick<UnlinkedOf<'gl'>, 'verdict' | 'separations'> {
  const entry = shipped.tyc === null ? undefined : m.positional.tycho2(shipped.tyc);
  if (entry === undefined) return { verdict: { queued: 'no-tycho2-entry' }, separations: NOT_WITNESSED };
  const astrometry = shipped.gl === null ? null : m.positional.v70a(shipped.gl);
  if (astrometry === null) return { verdict: { queued: 'no-v70a-astrometry' }, separations: NOT_WITNESSED };
  const witness = witnessV70a(astrometry, [entry]);
  if (witness.kind === 'several') throw new Error(`positional witness: one candidate, ${shipped.tyc}, read as several`);
  return {
    verdict: witness.kind === 'match' ? { settled: 'v70a-position' } : { queued: 'v70a-none' },
    separations: witness.separations,
  };
}

/** see README.md#settling-an-unlinked-cell */
function relabelledOntoEntry(row: SpineRow, shipped: ShippedCells, m: MergeLinks): boolean {
  const entryHds = [...(m.links.tycHd.get(row.tyc) ?? [])];
  const own = { hd: entryHds, hr: entryHds.flatMap((hd) => one(m.hdHr.get(hd))) };
  const held = answersTo(shipped);
  const ships = (cell: 'hd' | 'hr', value: string): boolean => held[cell].some((h) => confirmsLabel(cell, value, h));
  const replaced = (cell: 'hd' | 'hr'): boolean => row[cell] === ''
    || (!ships(cell, row[cell]) && own[cell].some((v) => ships(cell, String(v))));
  return (row.hd !== '' || row.hr !== '') && replaced('hd') && replaced('hr');
}

/** see README.md#settling-an-unlinked-cell */
function unlinkedOf(
  cell: KeyCell, row: SpineRow, partition: { witnessed: string; published: string }, shipped: ShippedCells, m: MergeLinks,
): Unlinked {
  const base = { kind: 'unlinked' as const, ...partition, separations: NOT_WITNESSED };
  const shipsSpineValue = cell === 'tyc'
    ? shipped.tyc === row.tyc
    : answersTo(shipped)[cell].some((h) => confirmsLabel(cell, row[cell], h));
  if (!shipsSpineValue) return { ...base, cell, verdict: { settled: 'not-shipped' } };
  if (cell === 'tyc') {
    return { ...base, cell, verdict: relabelledOntoEntry(row, shipped, m) ? { settled: 'entry-relabelled' } : { queued: 'no-rule' } };
  }
  const judged = carrying(shipped, cell, row[cell]);
  const verdict = DIFFERS_VERDICT[cell](judged, m);
  if (cell === 'gl' && !('settled' in verdict)) return { ...base, cell, ...v70aVerdict(judged, m) };
  return { ...base, cell, verdict } as Unlinked;
}

function differsOf<L extends DiffersLink>(
  link: L, ships: string | null, derived: readonly string[], shipped: ShippedCells, m: MergeLinks,
): DiffersOf<L> {
  const verdict: (s: ShippedCells, m: MergeLinks) => DiffersVerdict<L['to']> = DIFFERS_VERDICT[link.to];
  return { kind: 'differs', link, ships, derived, verdict: verdict(shipped, m) };
}

/** see README.md#disposing-a-queued-differs-cell */
function withDisposition(tyc: string, d: DisposableDiffers, m: MergeLinks): DisposableDiffers {
  if (!('queued' in d.verdict)) return d;
  const { queued } = d.verdict;
  const disposition = m.differsDispositions.of({ tyc, cell: d.link.to, from: d.link.from }, d.ships, d.derived);
  return disposition === null ? d : { ...d, verdict: { disposed: disposition.basis, queued } };
}

/** see README.md#the-divergence-ledger */
function differsCells(
  row: SpineRow, { hip, hd }: SpineIds, shipped: ShippedCells, inPair: boolean, m: MergeLinks,
): MergeDivergence[] {
  const derivedBy = {
    'hip<tyc': () => one(m.links.tycHip.get(row.tyc)),
    'hd<tyc': () => (inPair ? [] : [...(m.links.tycHd.get(row.tyc) ?? [])]),
    'hd<hip': () => [...(m.links.hipHd.get(hip!) ?? [])],
    'hr<hd': () => one(m.hdHr.get(hd!)),
    'gl<hip': () => (m.links.glHip(row.gl) === hip ? [] : (m.cns5ByHip.get(hip!) ?? []).map((r) => r.gl)),
    'gl<hd': () => (m.links.glHd(row.gl) === hd ? [] : m.v70aByHd.get(hd!) ?? []),
  } satisfies Record<LinkKey, () => readonly (number | string)[]>;
  const shippedValues = answersTo(shipped);
  const out: MergeDivergence[] = [];
  for (const link of DIFFERS_LINKS) {
    const held = shippedValues[link.to];
    if (row[link.from] === '' || row[link.to] === '') continue;
    const derived = [...new Set(derivedBy[link.key]().map(String))].sort();
    if (derived.length === 0 || derived.some((d) => held.some((h) => confirmsLabel(link.to, d, h)))) continue;
    const differs = differsOf(link, held[0] ?? null, derived, shipped, m) as Differs;
    out.push(isDisposable(differs) ? withDisposition(row.tyc, differs, m) : differs);
  }
  return out;
}

/** `decided` is `applyPairRule`'s verdict on this row, which `row` already carries;
 *  `received`, whether a HIP moved onto it, whose verdict is on the row it left. */
/** One row's derived-only cells, weighed against the record as the label merge ships it, before any edit. */
export function derivedOnlyDivergences(row: SpineRow, merged: HolderCells, m: MergeLinks): MergeDivergence[] {
  const ids = spineIds(row);
  return derivedOnlyCells(row, ids, pairVerdict(row, ids.hip, m).hip, merged, m);
}

/** The renumbering of a spine row's GJ, weighed against the record as the label merge ships it. see README.md#the-gj-of-a-hip */
export function renumberedDivergences(row: SpineRow, merged: HolderCells, m: MergeLinks): Renumbered[] {
  const { gl: ships } = merged;
  const naming = cns5Naming(merged, m);
  if (row.gl === '' || ships === null || naming?.by !== 'cns5-hip') return [];
  const [value] = naming.gls;
  const held = m.holders('gl', value).some((h) => h.originKey !== merged.originKey);
  return held || confirmsLabel('gl', value, ships) ? [] : [{ kind: 'renumbered', cell: 'gl', ships, value, rule: naming.by }];
}

/** One row's divergences; the unlinked and differs cells are weighed against the record after the edits `editing` makes. */
export function mergeDivergences(
  row: SpineRow, edited: HolderCells, editing: readonly MergeDivergence[], m: MergeLinks,
  decided?: PairDecision, received = false,
): MergeDivergence[] {
  const partition = partitionRow(row, m.links);
  const unlinked: MergeDivergence[] = partition === null ? [] : partition.minority.witnessed.map((cell) => unlinkedOf(
    cell, row, { witnessed: partition.partition.witnessed, published: partition.partition.published }, edited, m,
  ));
  const ids = spineIds(row);
  const pair = pairVerdict(row, ids.hip, m);
  if (!received && decided === undefined && pair.divergence?.kind === 'pair-moves') {
    throw new Error(`pair rule not applied: HIP ${pair.divergence.hip} still on Tycho-2 entry ${row.tyc}`);
  }
  const verdict = received ? null : decided ?? pair.divergence;
  return [
    ...unlinked,
    ...(verdict === null ? [] : [verdict]),
    ...editing,
    ...differsCells(row, ids, edited, received || verdict !== null, m),
  ];
}
