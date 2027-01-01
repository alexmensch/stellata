// The stars V/70A names and no Tycho-2 entry or HIP seeds: which of its rows found a record, and why each other one does not. See README.md#the-v70a-cohort.

import { compareCodeUnits } from '../../../../src/astro-core/order-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import type { GlieseRow } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import type { SimbadXids } from '../../spectral/spectral-resolve';
import { bareGjKey, type PrimaryIndex, type PrimaryTables } from '../../spine/primaries-audit-pure';
import { cns5Gl } from '../additions/addition-items-pure';
import type { RowDeriver } from '../binding/binding-outcomes-pure';
import type { BindingDispositionRow } from '../binding/binding-review-dispositions-pure';
import { bindingReviewKey, type V70aListedReason } from '../ledger-rows-pure';
import { printedGl, type SeedPlace } from './seed-records-pure';

/** A V/70A row that founds no record. `evidence` is the designation or source the reason rests on, empty where nothing names the star. */
export interface V70aListed {
  readonly row: GlieseRow;
  readonly reason: V70aListedReason;
  readonly evidence: string;
}

export interface V70aCohort {
  /** The GJ of each star seeded, as V/70A prints it. */
  readonly gls: readonly string[];
  readonly listed: readonly V70aListed[];
  /** The `cns5` numbers of the rows under a seeded number that found no record of their own: one reaching a seeded star's Gaia source, or none. */
  readonly coveredCns5: ReadonlySet<number>;
}

/** A Tycho-2 entry or a HIP that seeds a record of its own, on the roster or not. */
export interface Places {
  readonly tycs: ReadonlySet<string>;
  readonly hips: ReadonlySet<number>;
  readonly hds: ReadonlySet<number>;
}

export function placesOf(places: Iterable<SeedPlace>, { hdToTycs }: Pick<PrimaryIndex, 'hdToTycs'>, { i239HipHd }: Pick<PrimaryTables, 'i239HipHd'>): Places {
  const tycs = new Set<string>();
  const hips = new Set<number>();
  for (const { tyc, hip } of places) {
    if (tyc !== null) tycs.add(tyc);
    if (hip !== null) hips.add(hip);
  }
  return { tycs, hips, hds: new Set([...hdToTycs.keys(), ...i239HipHd.values()]) };
}

const letterOf = (gl: string): string => normaliseGjKey(gl)!.slice(bareGjKey(normaliseGjKey(gl)!).length);
const glCells = (gl: string) => ({ tyc: '', hip: '', hd: '', gl });

/** V/70A's rows of stars, by bare number, each number's in component order. */
function rowsByNumber(tables: Pick<PrimaryTables, 'gliese'>): Map<string, GlieseRow[]> {
  const out = new Map<string, GlieseRow[]>();
  const rows = [...new Set(tables.gliese.byKey.values())].sort((a, b) => compareCodeUnits(a.ref.row, b.ref.row));
  for (const row of rows) {
    const key = normaliseGjKey(printedGl(row));
    if (key !== null) pushTo(out, bareGjKey(key), row);
  }
  return out;
}

export function v70aCohort(input: {
  tables: PrimaryTables;
  idx: Pick<PrimaryIndex, 'cns5ByOwnKey'>;
  /** Each GJ a seeded place carries. */
  placeGls: Iterable<string>;
  places: Places;
  derive: RowDeriver;
  dispositions: ReadonlyMap<string, BindingDispositionRow>;
}): V70aCohort {
  const { tables, idx, places } = input;
  const holderOf = new Map<string, string>();
  for (const gl of [...input.placeGls].sort(compareCodeUnits).reverse()) holderOf.set(bareGjKey(normaliseGjKey(gl)!), gl);
  const objectsOf = new Map<string, SimbadXids[]>();
  for (const o of [...tables.simbadBySourceId.values(), ...tables.simbadSourceless]) {
    const key = normaliseGjKey(o.gj);
    if (key !== null) pushTo(objectsOf, key, o);
  }
  const cns5Of = new Map<string, typeof tables.cns5[number][]>();
  for (const r of tables.cns5) {
    const key = normaliseGjKey(r.gj);
    if (key !== null) pushTo(cns5Of, key, r);
  }

  const gls: string[] = [];
  const listed: V70aListed[] = [];
  const coveredCns5 = new Set<number>();
  const seededOn = new Map<string, string>();
  for (const [number, rows] of rowsByNumber(tables)) {
    const holder = holderOf.get(number);
    const census = cns5Of.get(number) ?? [];
    let first: string | null = null;
    for (const row of rows) {
      const gl = printedGl(row);
      const list = (reason: V70aListedReason, evidence: string): void => { listed.push({ row, reason, evidence }); };
      if (holder !== undefined && letterOf(gl) >= letterOf(holder)) {
        list('component', holder);
        continue;
      }
      if (row.hd !== null && places.hds.has(row.hd)) {
        list('hd_on_record', `HD ${row.hd}`);
        continue;
      }
      const key = normaliseGjKey(gl)!;
      const { derived } = input.derive({ tyc: '', hip: '', gl });
      const own = idx.cns5ByOwnKey.get(key);
      const objects = [
        ...derived.ranked.flatMap(({ sourceId }) => tables.simbadBySourceId.get(sourceId) ?? []), ...objectsOf.get(key) ?? [],
      ];
      const hip = [...objects.map((o) => o.hip), own?.hip ?? null].find((h) => h !== null && places.hips.has(h)) ?? null;
      const tyc = objects.map((o) => o.tyc).find((t) => t !== null && places.tycs.has(t)) ?? null;
      if (hip !== null || tyc !== null) {
        list('star_on_record', hip !== null ? `HIP ${hip}` : `TYC ${tyc}`);
        continue;
      }
      const disposition = input.dispositions.get(bindingReviewKey(glCells(gl)));
      if (disposition === undefined && derived.ranked.length === 0 && own === undefined) {
        if (census.some((r) => r.gaiaSourceId !== null)) {
          list('cns5_components', census.map((r) => `GJ ${r.gj}${r.gjComp ?? ''}`).join('|'));
          continue;
        }
        if (objects.length === 0) {
          list('unidentified', '');
          continue;
        }
      }
      const sources = [derived.sourceId, disposition?.keep_source_id].filter((id): id is string => Boolean(id));
      const other = sources.flatMap((id) => seededOn.get(id) ?? [])[0] ?? (sources.length === 0 && disposition === undefined ? first : null);
      if (other !== null) {
        list('component', other);
        continue;
      }
      for (const id of sources) seededOn.set(id, gl);
      first ??= gl;
      gls.push(gl);
      if (own !== undefined) coveredCns5.add(own.cns5);
    }
    if (first === null) continue;
    for (const r of census) {
      const { sourceId } = input.derive({ tyc: '', hip: '', gl: cns5Gl(r)! }).derived;
      if (sourceId === null || seededOn.has(sourceId)) coveredCns5.add(r.cns5);
    }
  }
  return { gls, listed, coveredCns5 };
}
