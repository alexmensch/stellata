// The spine side's rows, one per roster line, seeded from the primaries. See README.md.

import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import type { ClosePairWitnesses } from '../../simbad/close-pair-hd-pure';
import type { PrimaryIndex, PrimaryTables } from '../../spine/primaries-audit-pure';
import type { SpineRow } from '../../spine/inherited-spine-pure';
import { nullableCell } from '../../../util/tsv/artifact-pure';
import type { CellDisposition } from '../merge-derivation/cell-dispositions-pure';
import type { PairQueued, PairWitness } from '../merge-derivation/pair-rule/pair-rule-pure';
import type { KeyedOutcome } from '../membership-lineage-pure';
import type { WitnessSeparation } from '../positional-witness/positional-witness-pure';
import type { PairDisposition } from '../pair-review-dispositions-pure';
import { entryOf, placeHips, type BindsUnderGates, type HipPlacement } from './hip-placement-pure';
import {
  hdHolders, rosterSeeds, seedGls, seedHds, seedPlaces, seedRulings, type SeededGl, type SeededHd, type SeedLinks, type SeedRulings,
} from './seed-records-pure';
import { requireRulingsHold, type SeedLabels } from './ruling-checks-pure';
import type { SpineRoster } from './spine-roster-pure';

/** A record's cells before its binding and the label merge. */
export type SeedRow = Pick<SpineRow, 'tyc' | 'hip' | 'hd' | 'hr' | 'gl' | 'flam'> & { readonly sun: boolean };

export interface SeededRow {
  readonly line: number;
  readonly row: SeedRow;
  readonly placement: HipPlacement | null;
  readonly gl: SeededGl | null;
  readonly hdReasons: readonly SeededHd[];
}

export interface SeededRows {
  readonly rows: readonly SeededRow[];
  /** Lines whose one GJ another line's record carries, to that record's line. */
  readonly folds: ReadonlyMap<number, number>;
  /** The HIPs whose record is no roster line's. */
  readonly hipsElsewhere: ReadonlySet<number>;
}

const EMPTY: SeedRow = { tyc: '', hip: '', hd: '', hr: '', gl: '', flam: '', sun: false };

export function seedRows(input: {
  tables: PrimaryTables;
  idx: Pick<PrimaryIndex, 'tycToHds' | 'hdToTycs'>;
  links: SeedLinks;
  roster: SpineRoster;
  pairDispositions: ReadonlyMap<number, PairDisposition>;
  cellDispositions: Iterable<CellDisposition>;
  simbadTycHd: ClosePairWitnesses['simbadTycHd'];
  binds: BindsUnderGates;
}): SeededRows {
  const { tables, idx, links, roster } = input;
  const dispositions = [...input.cellDispositions];
  const rulings = seedRulings(dispositions);
  const placed = placeHips(tables.hipI239, links, input.pairDispositions, rulings.blends, input.binds);
  const places = rosterSeeds(seedPlaces(idx.tycToHds.keys(), placed), roster, placed, links.links.tycHd);
  const holderOf = hdHolders(places.values(), links, input, idx);
  const labelled = ({ hd, gl }: Pick<SeedRulings, 'hd' | 'gl'>): Map<number, SeedLabels & { readonly reasons: readonly SeededHd[] }> => {
    const withHds = new Map([...places].map(([line, place]) => [line, { place, ...seedHds(place, links, input, holderOf, hd) }]));
    const gls = seedGls(withHds, tables, links, gl);
    return new Map([...withHds].map(([line, seed]) => [line, { ...seed, gl: gls.get(line) ?? null }]));
  };
  const seeds = labelled(rulings);
  requireRulingsHold(dispositions, { placed, links: links.links, ruled: seeds.values(), unruled: labelled(seedRulings([])).values() });

  const rows: SeededRow[] = [...seeds].map(([line, { place, hds, gl, reasons }]) => {
    const hr = hds.flatMap((hd) => links.hdHr.get(hd) ?? [])[0] ?? null;
    return {
      line, gl, hdReasons: reasons, placement: place.hip === null ? null : placed.get(place.hip)!,
      row: {
        ...EMPTY, tyc: place.tyc ?? '', hip: nullableCell(place.hip), hd: nullableCell(hds[0] ?? null), hr: nullableCell(hr),
        gl: gl?.gl ?? '', flam: nullableCell(roster.flamOf(line)),
      },
    };
  });
  const lineOfGl = new Map([...seeds].flatMap(([line, { gl }]) => (gl === null ? [] : [[normaliseGjKey(gl.gl)!, line] as const])));
  const folds = new Map<number, number>();
  for (const [gl, line] of roster.gls) {
    if (seeds.has(line)) continue;
    const holder = lineOfGl.get(normaliseGjKey(gl)!);
    if (holder !== undefined) folds.set(line, holder);
    else rows.push({ line, placement: null, hdReasons: [], gl: { gl, by: 'v70a-row' }, row: { ...EMPTY, gl, flam: nullableCell(roster.flamOf(line)) } });
  }
  rows.push({ line: roster.sun, placement: null, hdReasons: [], gl: null, row: { ...EMPTY, sun: true } });
  requireEveryLine(rows, folds, roster);
  const carried = new Set([...places.values()].map(({ hip }) => hip));
  return {
    rows: rows.sort((a, b) => a.line - b.line), folds,
    hipsElsewhere: new Set([...placed].flatMap(([hip, p]) => (entryOf(p) !== null && !carried.has(hip) ? [hip] : []))),
  };
}

/** No line may drop out unsaid: /docs/catalog-driver.md#61-record-parity. */
function requireEveryLine(rows: readonly SeededRow[], folds: ReadonlyMap<number, number>, roster: SpineRoster): void {
  const seen = new Set([...rows.map(({ line }) => line), ...folds.keys()]);
  const missing = Array.from({ length: roster.lines }, (_, line) => line).filter((line) => !seen.has(line));
  if (missing.length > 0) throw new Error(`seeding: ${missing.length} spine lines reach no primary: ${missing.slice(0, 20).join(', ')}`);
}

const witnessEvidence = (w: PairWitness): string => (w.by === 'gaia' ? w.sourceId : separations(w.separations));
const separations = (all: readonly WitnessSeparation[]): string => all.map((s) => `${s.tyc} ${s.separationArcsec.toFixed(3)}"`).join('|');

function queuedEvidence(q: PairQueued): string {
  if (q.reason !== 'unwitnessed') return q.reason;
  return q.position.kind === 'no-hip2-position' ? q.position.kind : `${q.position.kind}; ${separations(q.position.separations)}`;
}

/** What Tycho-2 alone does not say of a seeded row: how its HIP reached its entry, and its HD and GJ the record. */
export function seedOutcomes({ placement, gl, hdReasons }: SeededRow, key: string): KeyedOutcome[] {
  const hip = (by: 'position' | 'gaia' | 'disposed' | 'ruled', entry: string, evidence: string): KeyedOutcome =>
    ({ key, outcome: { kind: 'seed-hip', by, entry, evidence } });
  const out: KeyedOutcome[] = hdReasons.map((r) => ({ key, outcome: { kind: 'seed-hd', ...r } }));
  if (gl !== null) out.push({ key, outcome: { kind: 'seed-gl', ...gl } });
  switch (placement?.kind) {
    case 'witnessed': return [hip(placement.witness.by, placement.entry, witnessEvidence(placement.witness)), ...out];
    case 'disposed': return [hip('disposed', placement.entry, placement.disposition.basis), ...out];
    case 'ruled': return [hip('ruled', placement.entry, 'cell-dispositions.tsv'), ...out];
    case 'queued': return [{ key, outcome: {
      kind: 'seed-hip-queued', reason: placement.queued.reason, entries: placement.entries, evidence: queuedEvidence(placement.queued),
    } }, ...out];
    default: return out;
  }
}
