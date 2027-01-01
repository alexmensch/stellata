// Every primaries record, seeded from the primaries' own links: the places, the V/70A cohort, the CNS5 census and the Sun. See README.md.

import type { ClosePairWitnesses } from '../../simbad/close-pair-hd-pure';
import type { PrimaryIndex, PrimaryTables } from '../../spine/primaries-audit-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import type { Cns5Row } from '../../classic-ids/classic-ids-parse';
import { nullableCell } from '../../../util/tsv/artifact-pure';
import type { CellDisposition } from '../merge-derivation/cell-dispositions-pure';
import type { PairQueued, PairWitness } from '../merge-derivation/pair-rule/pair-rule-pure';
import type { KeyedOutcome } from '../membership-lineage-pure';
import type { WitnessSeparation } from '../positional-witness/positional-witness-pure';
import type { PairDisposition } from '../pair-review-dispositions-pure';
import type { RowDeriver } from '../binding/binding-outcomes-pure';
import type { BindingDispositionRow } from '../binding/binding-review-dispositions-pure';
import { joinBySource, placeHips, type HipPlacement } from './hip-placement-pure';
import {
  hdHolders, placeCells, seedGls, seedHds, seedPlaces, seedRulings, splitComponents,
  type EntryRank, type SeedAdmitter, type SeededGl, type SeededHd, type SeedLinks, type SeedPlace, type SeedRulings,
} from './seed-records-pure';
import { requireRulingsHold } from './ruling-checks-pure';
import { cns5Census } from './cns5-census-pure';
import { placesOf, v70aCohort, type V70aCohort } from './v70a-cohort-pure';

/** A record's cells before its binding and the label merge. */
export type SeedRow = Readonly<Record<'tyc' | 'hip' | 'hd' | 'hr' | 'gl', string>> & { readonly by: SeedAdmitter };

export interface SeededRow {
  readonly row: SeedRow;
  readonly placement: HipPlacement | null;
  readonly gl: SeededGl | null;
  readonly hdReasons: readonly SeededHd[];
}

/** A primary's row whose star is on a record under other numbers: a Tycho-2 entry, or a CNS5 row. */
export type SeededComponent =
  | { readonly kind: 'entry'; readonly tyc: string; readonly hds: readonly number[]; readonly of: string }
  | { readonly kind: 'cns5'; readonly row: Cns5Row; readonly of: string };

export interface SeededRows {
  /** The places', then the V/70A cohort's, then the CNS5 census's, then the Sun's. */
  readonly rows: readonly SeededRow[];
  readonly cohort: V70aCohort;
  readonly components: readonly SeededComponent[];
}

const EMPTY = { tyc: '', hip: '', hd: '', hr: '', gl: '' };
const ofGl = (rung: 'v70a-cohort' | 'cns5-census', by: SeedAdmitter) => (gl: string): SeededRow => (
  { placement: null, hdReasons: [], gl: { gl, by: rung }, row: { ...EMPTY, gl, by } });

/** The Tycho-2 entry each HIP sits on: README.md#placing-a-hip */
function placedHips(
  { tables, idx, links, derive, pairDispositions }: Pick<SeedInput, 'tables' | 'idx' | 'links' | 'derive' | 'pairDispositions'>, blends: SeedRulings['blends'],
): ReadonlyMap<number, HipPlacement> {
  const sourceOf = (place: SeedPlace): string | null => derive(placeCells(place)).derived.sourceId;
  const entriesOf = new Map<string, string[]>();
  for (const tyc of idx.tycToHds.keys()) {
    const sourceId = tables.tycToSource.get(tyc);
    if (sourceId !== undefined) pushTo(entriesOf, sourceId, tyc);
  }
  for (const [sourceId, { tyc }] of tables.simbadBySourceId) if (tyc !== null && idx.tycToHds.has(tyc)) pushTo(entriesOf, sourceId, tyc);
  return joinBySource(
    placeHips(tables.hipI239, links, pairDispositions, blends, (tyc, hip, sourceId) => sourceOf({ tyc, hip }) === sourceId),
    (sourceId) => entriesOf.get(sourceId) ?? [],
    { hip: (hip) => sourceOf({ tyc: null, hip }), entry: (tyc) => sourceOf({ tyc, hip: null }) },
  );
}

interface SeedInput {
  tables: PrimaryTables;
  idx: Pick<PrimaryIndex, 'tycToHds' | 'hdToTycs' | 'cns5ByOwnKey'>;
  links: SeedLinks;
  pairDispositions: ReadonlyMap<number, PairDisposition>;
  cellDispositions: Iterable<CellDisposition>;
  simbadTycHd: ClosePairWitnesses['simbadTycHd'];
  derive: RowDeriver;
  dispositions: ReadonlyMap<string, BindingDispositionRow>;
  /** Whether the pulled astrometry gives this source a parallax: README.md#an-entry-that-is-a-component */
  publishesGaiaParallax: (sourceId: string) => boolean;
}

export function seedRows(input: SeedInput): SeededRows {
  const { tables, idx, links, derive } = input;
  const dispositions = [...input.cellDispositions];
  const rulings = seedRulings(dispositions);
  const placements = placedHips(input, rulings.blends);
  const places = seedPlaces(idx.tycToHds.keys(), placements);
  const holderOf = hdHolders(places, links, input);
  const rankOf: EntryRank = (tyc) => {
    const { sourceId } = derive(placeCells({ tyc, hip: null })).derived;
    return sourceId === null ? 2 : input.publishesGaiaParallax(sourceId) ? 0 : 1;
  };
  const labelled = ({ hd, gl }: Pick<SeedRulings, 'hd' | 'gl'>) => {
    const { seeds, components } = splitComponents(places.map((place) => ({ place, ...seedHds(place, links, input, holderOf, hd) })), rankOf);
    const gls = seedGls(new Map(seeds.map((seed, i) => [i, seed])), tables, links, gl);
    return { seeds: seeds.map((seed, i) => ({ ...seed, gl: gls.get(i) ?? null })), components };
  };
  const { seeds, components } = labelled(rulings);
  requireRulingsHold(dispositions, { placed: placements, links: links.links, ruled: seeds, unruled: labelled(seedRulings([])).seeds });

  const rows: SeededRow[] = seeds.map(({ place, hds, gl, reasons }) => {
    const hr = hds.flatMap((hd) => links.hdHr.get(hd) ?? [])[0] ?? null;
    return {
      gl, hdReasons: reasons, placement: place.hip === null ? null : placements.get(place.hip)!,
      row: {
        by: place.tyc === null ? 'i239' : 'tycho2', tyc: place.tyc ?? '', hip: nullableCell(place.hip), hd: nullableCell(hds[0] ?? null), hr: nullableCell(hr),
        gl: gl?.gl ?? '',
      },
    };
  });
  const placeGls = rows.flatMap(({ gl }) => gl?.gl ?? []);
  const listed = placesOf(places, idx, tables);
  const cohort = v70aCohort({ tables, idx, placeGls, places: listed, derive, dispositions: input.dispositions });
  const census = cns5Census({
    tables, idx, placeGls, systemGls: rows.flatMap(({ row, gl }) => (row.tyc === '' ? [] : gl?.gl ?? [])), cohort, places: listed, derive,
    designationOf: ({ tyc, hip }) => (hip === null ? `hd:${idx.tycToHds.get(tyc!)![0].hd}` : `hip:${hip}`),
  });
  rows.push(
    ...cohort.gls.map(ofGl('v70a-cohort', 'v70a-cohort')), ...census.gls.map(ofGl('cns5-census', 'cns5')),
    { placement: null, hdReasons: [], gl: null, row: { ...EMPTY, by: 'sun' } },
  );
  return {
    rows, cohort,
    components: [
      ...components.map(({ place, hds }) => ({ kind: 'entry' as const, tyc: place.tyc!, hds, of: `hd:${hds[0]}` })),
      ...census.onRecord.map((c) => ({ kind: 'cns5' as const, ...c })),
    ],
  };
}

const witnessEvidence = (w: PairWitness): string => (w.by === 'gaia' ? w.sourceId : separations(w.separations));
const separations = (all: readonly WitnessSeparation[]): string => all.map((s) => `${s.tyc} ${s.separationArcsec.toFixed(3)}"`).join('|');

function queuedEvidence(q: PairQueued): string {
  if (q.reason !== 'unwitnessed') return q.reason;
  return q.position.kind === 'no-hip2-position' ? q.position.kind : `${q.position.kind}; ${separations(q.position.separations)}`;
}

/** What Tycho-2 alone does not say of a seeded row: how its HIP reached its entry, and its HD and GJ the record. */
export function seedOutcomes({ placement, gl, hdReasons }: SeededRow, key: string): KeyedOutcome[] {
  const hip = (by: 'position' | 'gaia' | 'disposed' | 'ruled' | 'same-source', entry: string, evidence: string): KeyedOutcome =>
    ({ key, outcome: { kind: 'seed-hip', by, entry, evidence } });
  const out: KeyedOutcome[] = hdReasons.map((r) => ({ key, outcome: { kind: 'seed-hd', ...r } }));
  if (gl !== null) out.push({ key, outcome: { kind: 'seed-gl', ...gl } });
  switch (placement?.kind) {
    case 'witnessed': return [hip(placement.witness.by, placement.entry, witnessEvidence(placement.witness)), ...out];
    case 'disposed': return [hip('disposed', placement.entry, placement.disposition.basis), ...out];
    case 'ruled': return [hip('ruled', placement.entry, 'cell-dispositions.tsv'), ...out];
    case 'same-source': return [hip('same-source', placement.entry, placement.sourceId), ...out];
    case 'queued': return [{ key, outcome: {
      kind: 'seed-hip-queued', reason: placement.queued.reason, entries: placement.entries, evidence: queuedEvidence(placement.queued),
    } }, ...out];
    default: return out;
  }
}
