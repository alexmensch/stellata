// Whether each reviewed cell disposition still rests on what the primaries print, and still changes a record. See README.md#a-ruling-that-no-longer-holds.

import { ascending } from '../../../../src/astro-core/order-pure';
import type { LinkTables } from '../../spine/association-audit-pure';
import type { CellDisposition, DiffersDisposition } from '../merge-derivation/cell-dispositions-pure';
import type { HipPlacement } from './hip-placement-pure';
import type { SeededGl, SeedPlace } from './seed-records-pure';

/** One seed's labels. */
export interface SeedLabels { readonly place: SeedPlace; readonly hds: readonly number[]; readonly gl: SeededGl | null }

export interface RulingContext {
  readonly placed: ReadonlyMap<number, HipPlacement>;
  readonly links: Pick<LinkTables, 'tycHd' | 'hipHd'>;
  /** The seeds under the rulings, and as they would be without one. */
  readonly ruled: Iterable<SeedLabels>;
  readonly unruled: Iterable<SeedLabels>;
}

interface ByPlace { readonly tyc: ReadonlyMap<string, SeedLabels>; readonly hip: ReadonlyMap<number, SeedLabels> }

function byPlace(seeds: Iterable<SeedLabels>): ByPlace {
  const tyc = new Map<string, SeedLabels>();
  const hip = new Map<number, SeedLabels>();
  for (const s of seeds) {
    if (s.place.tyc !== null) tyc.set(s.place.tyc, s);
    if (s.place.hip !== null) hip.set(s.place.hip, s);
  }
  return { tyc, hip };
}

const NO_EFFECT = 'it changes nothing';
const NO_SEED = 'no roster record is seeded there';
const text = (hds: Iterable<number>): string => [...hds].sort(ascending).join('|');

/** What is wrong with each ruling that no longer holds. */
export function staleRulings(dispositions: Iterable<CellDisposition>, { placed, links, ruled, unruled }: RulingContext): string[] {
  const [on, off] = [byPlace(ruled), byPlace(unruled)];
  const printedFor = (place: SeedPlace, from: DiffersDisposition['from']): ReadonlySet<number> => (
    from === 'tyc' ? links.tycHd.get(place.tyc!) : place.hip === null ? undefined : links.hipHd.get(place.hip)) ?? new Set();
  const sameHds = (tyc: string): boolean => on.tyc.get(tyc)!.hds.join('|') === off.tyc.get(tyc)!.hds.join('|');
  const sameGl = (at: SeedLabels | undefined, before: SeedLabels | undefined): boolean => at?.gl?.gl === before?.gl?.gl;

  const fault = (d: CellDisposition): string | null => {
    if (d.divergence === 'unlinked') {
      if (d.cell === 'hip') return placed.get(Number(d.ships))?.kind === 'ruled' ? null : NO_EFFECT;
      const [at, before] = d.tyc === null ? [on.hip.get(d.hip), off.hip.get(d.hip)] : [on.tyc.get(d.tyc), off.tyc.get(d.tyc)];
      if (at === undefined) return NO_SEED;
      const onto = d.basis === 'other_star' ? d.onto : null;
      return sameGl(at, before) && (onto === null || sameGl(on.tyc.get(onto), off.tyc.get(onto))) ? NO_EFFECT : null;
    }
    if (d.divergence === 'derived_only') {
      if (links.tycHd.get(d.tyc)?.has(Number(d.value)) !== true) return `IV/25 does not give the entry HD ${d.value}`;
      const from = d.basis === 'undecided' ? d.tyc : d.move.leaves;
      if (!on.tyc.has(from)) return `no roster record is seeded on ${from}`;
      return sameHds(from) ? NO_EFFECT : null;
    }
    const seed = on.tyc.get(d.tyc);
    if (seed === undefined) return NO_SEED;
    const [stated, other] = [printedFor(seed.place, d.from), printedFor(seed.place, d.from === 'tyc' ? 'hip' : 'tyc')];
    if (text(stated) !== text(d.derived.map(Number))) return `it was taken over HD ${d.derived.join('|')}, but its ${d.from} link now reads ${text(stated) || 'none'}`;
    if (!other.has(Number(d.ships))) return `neither catalogue gives it HD ${d.ships}`;
    // An undecided row records an open question, so it stands where the default already ships its value.
    return d.basis !== 'undecided' && sameHds(d.tyc) ? NO_EFFECT : null;
  };
  return [...dispositions].flatMap((d) => {
    const wrong = fault(d);
    return wrong === null ? [] : [`${d.tyc ?? `HIP ${d.hip}`} ${d.cell} ${'ships' in d ? d.ships : d.value}: ${wrong}`];
  });
}

export function requireRulingsHold(dispositions: Iterable<CellDisposition>, context: RulingContext): void {
  const stale = staleRulings(dispositions, context);
  if (stale.length > 0) throw new Error(`cell dispositions no longer hold, review them again:\n${stale.join('\n')}`);
}
