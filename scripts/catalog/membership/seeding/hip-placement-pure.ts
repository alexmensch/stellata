// Which Tycho-2 entry each I/239 HIP sits on, from the primaries alone. See README.md#placing-a-hip.

import { pushTo } from '../../../util/map-buckets-pure';
import type { PairDisposition } from '../pair-review-dispositions-pure';
import { pairOwner, type PairLinks, type PairQueued, type PairWitness } from '../merge-derivation/pair-rule/pair-rule-pure';

export type HipPlacement =
  | { readonly kind: 'sole'; readonly entry: string }
  | { readonly kind: 'witnessed'; readonly entry: string; readonly witness: PairWitness }
  | { readonly kind: 'disposed'; readonly entry: string; readonly disposition: PairDisposition }
  /** One HIP on two or more entries, and nothing names which: the HIP seeds a record on no entry. */
  | { readonly kind: 'queued'; readonly entries: readonly string[]; readonly queued: PairQueued }
  /** Tycho-2 names the HIP on no entry, and a reviewed cell disposition does. */
  | { readonly kind: 'ruled'; readonly entry: string }
  /** Tycho-2 names the HIP on no entry, and it and this entry bind one Gaia source. */
  | { readonly kind: 'same-source'; readonly entry: string; readonly sourceId: string }
  | { readonly kind: 'no-entry' };

/** Whether a record of this entry and HIP binds the source under the gates. */
export type BindsUnderGates = (tyc: string, hip: number, sourceId: string) => boolean;

export const entryOf = (p: HipPlacement): string | null => ('entry' in p ? p.entry : null);

function placeHip(
  hip: number, m: PairLinks, disposition: PairDisposition | undefined, ruled: ReadonlyMap<number, string>, binds: BindsUnderGates,
): HipPlacement {
  const entries = m.hipEntries.get(hip) ?? [];
  if (disposition !== undefined) {
    if ([...disposition.entries].sort().join('|') !== entries.join('|')) {
      throw new Error(`pair-review disposition for HIP ${hip} restates ${disposition.entries.join('|')}, but the pair is ${entries.join('|')}: review it again`);
    }
    return { kind: 'disposed', entry: disposition.keepEntry, disposition };
  }
  if (entries.length === 0) {
    const entry = ruled.get(hip);
    return entry === undefined ? { kind: 'no-entry' } : { kind: 'ruled', entry };
  }
  if (entries.length === 1) return { kind: 'sole', entry: entries[0] };
  const verdict = pairOwner(hip, entries, m);
  if (!('owner' in verdict)) return { kind: 'queued', entries, queued: verdict };
  const { owner, witness } = verdict;
  if (witness.by === 'gaia' && !binds(owner, hip, witness.sourceId)) return { kind: 'queued', entries, queued: { reason: 'gate_refused' } };
  return { kind: 'witnessed', entry: owner, witness };
}

export function placeHips(
  hips: Iterable<number>, m: PairLinks, dispositions: ReadonlyMap<number, PairDisposition>, ruled: ReadonlyMap<number, string>,
  binds: BindsUnderGates,
): Map<number, HipPlacement> {
  const placed = new Map<number, HipPlacement>();
  const holder = new Map<string, number>();
  for (const hip of hips) {
    const placement = placeHip(hip, m, dispositions.get(hip), ruled, binds);
    placed.set(hip, placement);
    const entry = entryOf(placement);
    if (entry === null) continue;
    const other = holder.get(entry);
    if (other !== undefined) throw new Error(`seeding: HIP ${other} and HIP ${hip} both sit on Tycho-2 entry ${entry}`);
    holder.set(entry, hip);
  }
  const unread = [...dispositions.keys()].filter((hip) => !placed.has(hip));
  if (unread.length > 0) throw new Error(`pair-review dispositions name HIPs I/239 does not list: ${unread.join(', ')}`);
  return placed;
}

/** The Gaia source a HIP on no entry, or an entry with no HIP, binds on its own. */
export interface BoundAlone {
  hip(hip: number): string | null;
  entry(tyc: string): string | null;
}

/** Puts each HIP on no entry on the one entry with no HIP that binds its Gaia source: README.md#placing-a-hip */
export function joinBySource(
  placed: ReadonlyMap<number, HipPlacement>, entriesNear: (sourceId: string) => Iterable<string>, bound: BoundAlone,
): Map<number, HipPlacement> {
  const held = new Set([...placed.values()].map(entryOf));
  const bySource = new Map<string, number[]>();
  for (const [hip, p] of placed) {
    const sourceId = p.kind === 'no-entry' ? bound.hip(hip) : null;
    if (sourceId !== null) pushTo(bySource, sourceId, hip);
  }
  const out = new Map(placed);
  for (const [sourceId, hips] of bySource) {
    const entries = [...new Set(entriesNear(sourceId))].filter((tyc) => !held.has(tyc) && bound.entry(tyc) === sourceId);
    if (hips.length === 1 && entries.length === 1) out.set(hips[0], { kind: 'same-source', entry: entries[0], sourceId });
  }
  return out;
}
