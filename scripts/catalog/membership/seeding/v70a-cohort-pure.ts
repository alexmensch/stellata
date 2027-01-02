// The stars V/70A names and no Tycho-2 entry or HIP seeds: which of its rows found a record, and why each other one does not. See README.md#the-v70a-cohort.

import { compareCodeUnits } from '../../../../src/astro-core/order-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import { cns5Gl, type Cns5Row } from '../../classic-ids/classic-ids-parse';
import type { GlieseRow } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import type { SimbadXids } from '../../spectral/spectral-resolve';
import { bareGjKey, type PrimaryIndex, type PrimaryTables } from '../../primaries/primaries-index-pure';
import type { RowDeriver } from '../binding/binding-outcomes-pure';
import type { BindingDispositionRow } from '../binding/binding-review-dispositions-pure';
import { bindingReviewKey, type V70aListedReason } from '../ledger-rows-pure';
import { placeCells, printedGl, v70aRowsByNumber, type SeedPlace } from './seed-records-pure';

/** A V/70A row that founds no record. `evidence` is the designation or source the reason rests on, empty where nothing names the star. */
export interface V70aListed {
  readonly row: GlieseRow;
  readonly reason: V70aListedReason;
  readonly evidence: string;
}

/** A CNS5 row the cohort answers for. `own`: it is the seeded star's row, by number or by the source it prints. */
export interface CoveredCns5 {
  readonly row: Cns5Row;
  /** The star seeded first under its number. */
  readonly seeded: string;
  readonly own: boolean;
}

export interface V70aCohort {
  /** The GJ of each star seeded, as V/70A prints it. */
  readonly gls: readonly string[];
  /** The seeded star on each Gaia source the cohort takes. */
  readonly onSource: ReadonlyMap<string, string>;
  readonly listed: readonly V70aListed[];
  /** The CNS5 rows under a seeded number that found no record of their own. */
  readonly covered: readonly CoveredCns5[];
}

/** The Tycho-2 entries and HIPs that found a record. */
export interface Places {
  readonly tycs: ReadonlySet<string>;
  readonly hips: ReadonlySet<number>;
  readonly hds: ReadonlySet<number>;
  /** The place a Gaia cross-match, or SIMBAD's object for it, gives each source to. */
  readonly onSource: ReadonlyMap<string, FoundingSeed>;
}

/** A seeded place, and the HDs its record takes. */
export interface FoundingSeed { readonly place: SeedPlace; readonly hds: readonly number[] }

export function placesOf(seeds: Iterable<FoundingSeed>, { hdToTycs }: Pick<PrimaryIndex, 'hdToTycs'>, { i239HipHd, tycToSource, hipToSource, simbadBySourceId }: Pick<PrimaryTables, 'i239HipHd' | 'tycToSource' | 'hipToSource' | 'simbadBySourceId'>): Places {
  const onSource = new Map<string, FoundingSeed>();
  const ofTyc = new Map<string, FoundingSeed>();
  const ofHip = new Map<number, FoundingSeed>();
  for (const seed of seeds) {
    const { tyc, hip } = seed.place;
    if (tyc !== null) ofTyc.set(tyc, seed);
    if (hip !== null) ofHip.set(hip, seed);
    for (const id of [tyc === null ? null : tycToSource.get(tyc), hip === null ? null : hipToSource.get(hip)]) if (id) onSource.set(id, seed);
  }
  for (const [sourceId, { tyc, hip }] of simbadBySourceId) {
    const seed = (hip === null ? undefined : ofHip.get(hip)) ?? (tyc === null ? undefined : ofTyc.get(tyc));
    if (seed !== undefined && !onSource.has(sourceId)) onSource.set(sourceId, seed);
  }
  return { tycs: new Set(ofTyc.keys()), hips: new Set(ofHip.keys()), hds: new Set([...hdToTycs.keys(), ...i239HipHd.values()]), onSource };
}

/** The seed whose own binding is the source. */
export function seedBinding(sourceId: string | null, { onSource }: Places, derive: RowDeriver): FoundingSeed | null {
  const seed = sourceId === null ? undefined : onSource.get(sourceId);
  return seed !== undefined && derive(placeCells(seed.place)).derived.sourceId === sourceId ? seed : null;
}

const letterOf = (gl: string): string => normaliseGjKey(gl)!.slice(bareGjKey(normaliseGjKey(gl)!).length);
const glCells = (gl: string) => ({ tyc: '', hip: '', hd: '', gl });

interface Context {
  readonly tables: PrimaryTables;
  readonly idx: Pick<PrimaryIndex, 'cns5ByOwnKey'>;
  readonly places: Places;
  readonly derive: RowDeriver;
  readonly dispositions: ReadonlyMap<string, BindingDispositionRow>;
  /** SIMBAD's objects by the GJ each carries. */
  readonly objectsOf: ReadonlyMap<string, readonly SimbadXids[]>;
}

/** What one number's rows are judged beside. */
interface Beside {
  /** The GJ of the place carrying the number. */
  readonly holder: string | undefined;
  readonly census: readonly Cns5Row[];
  /** The first star seeded under the number. */
  readonly first: string | null;
  /** The seeded star on each Gaia source taken so far. */
  readonly seededOn: ReadonlyMap<string, string>;
}

type Verdict =
  | { readonly kind: 'seeds'; readonly sources: readonly string[] }
  | { readonly kind: 'listed'; readonly reason: V70aListedReason; readonly evidence: string };

const listedAs = (reason: V70aListedReason, evidence: string): Verdict => ({ kind: 'listed', reason, evidence });

/** see README.md#the-v70a-cohort */
function judge(row: GlieseRow, gl: string, { holder, census, first, seededOn }: Beside, ctx: Context): Verdict {
  const { tables, places } = ctx;
  if (holder !== undefined && letterOf(gl) >= letterOf(holder)) return listedAs('component', holder);
  if (row.hd !== null && places.hds.has(row.hd)) return listedAs('hd_on_record', `HD ${row.hd}`);
  const key = normaliseGjKey(gl)!;
  const { derived } = ctx.derive({ tyc: '', hip: '', gl });
  const own = ctx.idx.cns5ByOwnKey.get(key);
  const objects = [
    ...derived.ranked.flatMap(({ sourceId }) => tables.simbadBySourceId.get(sourceId) ?? []), ...ctx.objectsOf.get(key) ?? [],
  ];
  const hip = [...objects.map((o) => o.hip), own?.hip ?? null].find((h) => h !== null && places.hips.has(h)) ?? null;
  if (hip !== null) return listedAs('star_on_record', `HIP ${hip}`);
  const tyc = objects.map((o) => o.tyc).find((t) => t !== null && places.tycs.has(t)) ?? null;
  if (tyc !== null) return listedAs('star_on_record', `TYC ${tyc}`);
  const placed = seedBinding(derived.sourceId, places, ctx.derive)?.place;
  if (placed !== undefined) return listedAs('star_on_record', placed.hip !== null ? `HIP ${placed.hip}` : `TYC ${placed.tyc}`);
  const disposition = ctx.dispositions.get(bindingReviewKey(glCells(gl)));
  const sources = [derived.sourceId, disposition?.keep_source_id].filter((id): id is string => Boolean(id));
  const taken = sources.flatMap((id) => seededOn.get(id) ?? [])[0];
  if (taken !== undefined) return listedAs('component', taken);
  if (disposition !== undefined || sources.length > 0) return { kind: 'seeds', sources };
  if (first !== null) return listedAs('component', first);
  if (derived.ranked.length > 0 || own !== undefined) return { kind: 'seeds', sources };
  if (census.some((r) => r.gaiaSourceId !== null)) return listedAs('cns5_components', census.map((r) => cns5Gl(r)).join('|'));
  return objects.length > 0 ? { kind: 'seeds', sources } : listedAs('unidentified', '');
}

export function v70aCohort(input: Omit<Context, 'objectsOf'> & {
  /** Each GJ a seeded place carries. */
  readonly placeGls: Iterable<string>;
}): V70aCohort {
  const { tables, idx } = input;
  const holderOf = new Map<string, string>();
  for (const gl of [...input.placeGls].sort(compareCodeUnits).reverse()) holderOf.set(bareGjKey(normaliseGjKey(gl)!), gl);
  const objectsOf = new Map<string, SimbadXids[]>();
  for (const o of [...tables.simbadBySourceId.values(), ...tables.simbadSourceless]) {
    const key = normaliseGjKey(o.gj);
    if (key !== null) pushTo(objectsOf, key, o);
  }
  const cns5Of = new Map<string, Cns5Row[]>();
  for (const r of tables.cns5) {
    const key = normaliseGjKey(r.gj);
    if (key !== null) pushTo(cns5Of, key, r);
  }

  const gls: string[] = [];
  const listed: V70aListed[] = [];
  const covered: CoveredCns5[] = [];
  const seededOn = new Map<string, string>();
  for (const [number, rows] of v70aRowsByNumber(tables.gliese)) {
    const census = cns5Of.get(number) ?? [];
    let first: string | null = null;
    const ownRows = new Set<Cns5Row>();
    for (const row of rows) {
      const gl = printedGl(row);
      const verdict = judge(row, gl, { holder: holderOf.get(number), census, first, seededOn }, { ...input, objectsOf });
      if (verdict.kind === 'listed') {
        listed.push({ row, reason: verdict.reason, evidence: verdict.evidence });
        continue;
      }
      for (const id of verdict.sources) seededOn.set(id, gl);
      first ??= gl;
      gls.push(gl);
      const own = idx.cns5ByOwnKey.get(normaliseGjKey(gl)!);
      if (own !== undefined) ownRows.add(own);
    }
    if (first === null) continue;
    for (const r of census) {
      const { sourceId } = input.derive({ tyc: '', hip: '', gl: cns5Gl(r) }).derived;
      const own = ownRows.has(r) || (r.gaiaSourceId !== null && seededOn.has(r.gaiaSourceId));
      if (own || sourceId === null || seededOn.has(sourceId)) covered.push({ row: r, seeded: first, own });
    }
  }
  return { gls, onSource: seededOn, listed, covered };
}
