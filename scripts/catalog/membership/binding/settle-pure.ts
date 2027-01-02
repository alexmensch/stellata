// Each record's binding settled: the derivation, the rule for a source two records reach, the review queue and the dispositions that settle it. See README.md#what-the-derivation-cannot-settle-alone.

import { pushTo } from '../../../util/map-buckets-pure';
import type { PrimaryTables } from '../../primaries/primaries-index-pure';
import type { SeedRow } from '../seeding/seed-rows-pure';
import {
  BINDING_SOURCES,
  type DerivedBinding,
  type RowGateEvidence,
} from './binding-derivation-pure';
import type {
  BindingEvidence, SimbadWdsXidIndex,
} from './binding-gate-pure';
import {
  bindingReviewCells,
  identityQueueCandidate,
  type IdentityQueueCandidate,
  boundOutcome,
  heldMoreThanOnce,
  derivationOutcomes,
  contestedBy,
  requireNoPositionCollision,
  reviewLetters,
  unshippedCandidates,
  unweighedCandidates,
  type RowDeriver,
  type UnshippedCandidate,
} from './binding-outcomes-pure';
import { bindingReviewKey } from '../ledger-rows-pure';
import { dispositionOf, type BindingDispositionRow } from './binding-review-dispositions-pure';
import {
  CONTESTED_LEADS,
  isQueuedOutcome,
  LED_OUTCOMES,
  withLead,
  type KeyedOutcome,
  type MembershipOutcome,
  type PrimariesBindingClass,
} from '../membership-lineage-pure';

type BindingOutcome = 'bound' | 'refused' | 'contested' | 'position-disputed' | 'collision' | 'sol';

/** What the derivation reached for one record. The Sun derives nothing. */
export type RecordBinding =
  | { outcome: 'sol' }
  | DerivedRecordBinding;

interface DerivedRecordBinding {
  outcome: Exclude<BindingOutcome, 'sol'>;
  derived: DerivedBinding;
  gate: RowGateEvidence;
  /** The sources it gave up, each with the record that ended up holding it, if one did. */
  yielded: readonly { readonly sourceId: string; readonly to: number | null }[];
}

/** The value a record ships and on what basis. */
export interface SettledBinding {
  value: string | null;
  binding: PrimariesBindingClass;
}

export interface SettledRecord {
  binding: RecordBinding;
  ships: SettledBinding;
}

export interface Settlement {
  /** Per record, in order. */
  rows: SettledRecord[];
  outcomes: KeyedOutcome[];
  unshipped: UnshippedCandidate[];
  identityQueue: IdentityQueueCandidate[];
}

function bindingOutcome(derived: DerivedBinding, withheld: boolean): Exclude<BindingOutcome, 'sol'> {
  if (withheld) return 'collision';
  if (derived.sourceId === null) return 'refused';
  const contested = contestedBy(derived);
  return contested === null ? 'bound' : contested === 'position' ? 'position-disputed' : 'contested';
}

/** How the record's HIP names the source its derivation reached, strongest first; `HIP_SILENT` where it does not. */
const HIP_SILENT = 3;
/** Ahead of every HIP: a review gave the record the source. */
const REVIEWED = -1;
function hipWitness({ derived, gate }: Pick<DerivedRecordBinding, 'derived' | 'gate'>): number {
  const { sourceId } = derived;
  if (gate.placed?.sourceId === sourceId || derived.boundBy === 'position') return 0;
  if (derived.ranked.some((c) => c.sourceId === sourceId && c.via.includes('hip'))) return 1;
  return gate.identity?.sourceId === sourceId ? 2 : HIP_SILENT;
}

/** see README.md#a-source-two-records-reach */
function deriveBindings(
  records: readonly SeedRow[], derive: RowDeriver, dispositionOfRecord: (record: SeedRow) => BindingDispositionRow | undefined,
): RecordBinding[] {
  const disposed = records.map(dispositionOfRecord);
  const reached = records.map((row) => (row.by === 'sun' ? null : { ...derive(row), yielded: new Set<string>() }));
  for (;;) {
    const holders = new Map<string, number[]>();
    reached.forEach((r, i) => {
      const claims = r !== null && r.derived.sourceId !== null && (disposed[i]?.keep_source_id ?? r.derived.sourceId) === r.derived.sourceId;
      if (claims) pushTo(holders, r.derived.sourceId!, i);
    });
    const shared = [...holders].filter(([, at]) => at.length > 1);
    let moved = false;
    for (const [sourceId, at] of shared) {
      const witness = at.map((i) => (disposed[i] === undefined ? hipWitness(reached[i]!) : REVIEWED));
      const best = Math.min(...witness);
      const owners = at.filter((_, n) => witness[n] === best);
      if (best === HIP_SILENT || owners.length > 1) continue;
      for (const i of at) {
        if (i === owners[0]) continue;
        const yielded = new Set([...reached[i]!.yielded, sourceId]);
        reached[i] = { ...derive(records[i], yielded), yielded };
        moved = true;
      }
    }
    if (moved) continue;
    const collisions = new Set(shared.map(([sourceId]) => sourceId));
    requireNoPositionCollision(reached.map((r, i) => (disposed[i] === undefined ? r?.derived ?? null : null)), collisions, 'bindings');
    return reached.map((r): RecordBinding => (r === null ? { outcome: 'sol' } : {
      ...r,
      yielded: [...r.yielded].map((sourceId) => ({ sourceId, to: holders.get(sourceId)?.[0] ?? null })),
      outcome: bindingOutcome(r.derived, r.derived.sourceId !== null && collisions.has(r.derived.sourceId)),
    }));
  }
}

function recordBindingOutcome(
  row: SeedRow, b: RecordBinding, tables: PrimaryTables, xids: SimbadWdsXidIndex | null,
): MembershipOutcome {
  const { sourceLetters, hipLetters } = reviewLetters(b.outcome === 'sol' ? null : b.derived.sourceId, row.hip, xids);
  if (b.outcome === 'sol') {
    return {
      kind: 'binding', ...withLead('sol', LED_OUTCOMES, [], BINDING_SOURCES),
      sourceId: '', via: '', sourceLetters: '', hipLetters,
    };
  }
  const { derived } = b;
  const letters = { sourceLetters, hipLetters };
  if (isQueuedOutcome(b.outcome)) {
    return {
      kind: 'binding-queued', ...withLead(b.outcome, LED_OUTCOMES, derived.via, CONTESTED_LEADS),
      review: bindingReviewCells(row, b.derived, b.gate, tables), ...letters,
    };
  }
  return {
    kind: 'binding',
    ...withLead(b.outcome === 'bound' ? boundOutcome(derived) : b.outcome, LED_OUTCOMES, derived.via, BINDING_SOURCES),
    sourceId: derived.sourceId ?? '',
    via: derived.via.join('+'),
    ...letters,
  };
}

/** See README.md. */
function settleBinding(
  b: DerivedRecordBinding, disposition: BindingDispositionRow | undefined, evidence: BindingEvidence,
): SettledBinding & { asserted: boolean } {
  const { derived } = b;
  if (disposition === undefined) {
    const shippable = b.outcome === 'bound' || b.outcome === 'contested' || b.outcome === 'position-disputed';
    return shippable && derived.sourceId !== null
      ? { value: derived.sourceId, binding: derived.binding, asserted: false }
      : { value: null, binding: 'none', asserted: false };
  }
  const key = bindingReviewKey(disposition);
  if (disposition.derived_source_id !== (derived.sourceId ?? '')) {
    throw new Error(
      `binding-review-dispositions.tsv: row ${key} disposes a derivation reaching `
        + `${disposition.derived_source_id || '(nothing)'}, but it now reaches `
        + `${derived.sourceId || '(nothing)'}; re-review it`,
    );
  }
  const keep = disposition.keep_source_id;
  if (keep === '') return { value: null, binding: 'none', asserted: false };
  const asserted = !derived.ranked.some((c) => c.sourceId === keep);
  if (asserted && !evidence.hasPulledRow(keep)) {
    throw new Error(
      `binding-review-dispositions.tsv: row ${key} keeps ${keep}, which no source proposes `
        + 'and the Gaia DR3 astrometry catalogue has no row for; re-check the id',
    );
  }
  return { value: keep, binding: 'reviewed', asserted };
}

/** One derived record's outcomes past its binding verdict, and what it ships. */
function settleRow(
  row: SeedRow, key: string, b: DerivedRecordBinding, keyOf: (record: number) => string,
  disposition: BindingDispositionRow | undefined, evidence: BindingEvidence, tables: PrimaryTables,
): { settled: SettledBinding; outcomes: KeyedOutcome[]; unshipped: UnshippedCandidate[] } {
  const d = b.derived;
  const outcomes: KeyedOutcome[] = [
    ...derivationOutcomes(key, d),
    ...unweighedCandidates(key, d),
    ...b.yielded.map(({ sourceId, to }): KeyedOutcome => ({ key, outcome: { kind: 'yielded', sourceId, to: to === null ? null : keyOf(to) } })),
    ...d.weighedNullGMag.map((c): KeyedOutcome => ({
      key, outcome: { kind: 'weighed-null-g', sourceId: c.sourceId, via: c.via.join('+') },
    })),
  ];
  if (!d.gateable && (d.ranked.length > 0 || d.placement !== null)) outcomes.push({ key, outcome: { kind: 'ungateable' } });
  const { asserted, ...settled } = settleBinding(b, disposition, evidence);
  if (disposition !== undefined) {
    if (asserted) {
      outcomes.push({ key, outcome: { kind: 'asserted', keep: disposition.keep_source_id, basis: disposition.basis } });
    }
    outcomes.push({
      key,
      outcome: {
        kind: 'disposition', outcome: dispositionOf(disposition),
        queue: isQueuedOutcome(b.outcome) ? 'queued' : 'settled',
        keep: disposition.keep_source_id, basis: disposition.basis,
        review: bindingReviewCells(row, b.derived, b.gate, tables),
      },
    });
  }
  if (settled.value !== null && settled.value === d.sourceId && d.via.length > 1) {
    outcomes.push({ key, outcome: { kind: 'consensus' } });
  }
  const withheldAs = disposition?.basis === 'pair_component' ? 'component' : 'withheld';
  return { settled, outcomes, unshipped: unshippedCandidates(key, d, settled.value, withheldAs) };
}

export function settleBindings(input: {
  records: readonly SeedRow[];
  keyOf: (record: number) => string;
  derive: RowDeriver;
  dispositions: ReadonlyMap<string, BindingDispositionRow>;
  evidence: BindingEvidence;
  tables: PrimaryTables;
}): Settlement {
  const { records, keyOf, dispositions, evidence, tables } = input;
  const dispositionOfRecord = (row: SeedRow) => dispositions.get(bindingReviewKey(row));
  const bindings = deriveBindings(records, input.derive, dispositionOfRecord);
  const outcomes: KeyedOutcome[] = [];
  const identityQueue: IdentityQueueCandidate[] = [];
  const unshipped: UnshippedCandidate[] = [];
  const applied = new Set<string>();
  const rows = bindings.map((b, i): SettledRecord => {
    const row = records[i];
    const key = keyOf(i);
    outcomes.push({ key, outcome: recordBindingOutcome(row, b, tables, evidence.wdsXids) });
    let s: SettledBinding = { value: null, binding: 'none' };
    if (b.outcome !== 'sol') {
      const disposition = dispositionOfRecord(row);
      if (disposition !== undefined) applied.add(bindingReviewKey(row));
      const r = settleRow(row, key, b, keyOf, disposition, evidence, tables);
      if (disposition === undefined && r.settled.value === null) {
        identityQueue.push(...identityQueueCandidate(key, row, b.derived, b.gate, tables));
      }
      outcomes.push(...r.outcomes);
      unshipped.push(...r.unshipped);
      s = r.settled;
    }
    outcomes.push({ key, outcome: { kind: 'admit-seeded', by: row.by, binding: s.binding } });
    return { binding: b, ships: s };
  });
  for (const key of dispositions.keys()) {
    if (!applied.has(key)) {
      throw new Error(`binding-review-dispositions.tsv: row ${key} disposes no record; remove it`);
    }
  }
  const duplicated = heldMoreThanOnce(rows.map((r) => r.ships.value));
  if (duplicated.size > 0) {
    throw new Error(`two records bind one Gaia source: ${[...duplicated].join(', ')}`);
  }
  return { rows, outcomes, unshipped, identityQueue };
}
