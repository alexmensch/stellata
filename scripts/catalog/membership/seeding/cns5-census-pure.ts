// The stars CNS5 numbers that no other seed is: which of its rows found a record, and the record each other one's star is. See README.md#the-cns5-census.

import { glDesignation } from '../../../sid/sid-pure';
import { cns5Gl, type Cns5Row } from '../../classic-ids/classic-ids-parse';
import { lookupGliese } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import { bareGjKey, CNS5_SUN, cns5RowFor, type PrimaryIndex, type PrimaryTables } from '../../spine/primaries-audit-pure';
import type { RowDeriver } from '../binding/binding-outcomes-pure';
import { glNumbers, underPrintedPrefix, type SeedPlace } from './seed-records-pure';
import { placeBinding, type Places, type V70aCohort } from './v70a-cohort-pure';

/** A CNS5 row whose star is on a record that does not ship its number, or ships it off another CNS5 row, and a designation of that record. */
export interface CensusOnRecord { readonly row: Cns5Row; readonly of: string }

export interface Cns5Census {
  /** The GJ of each star seeded, as CNS5 numbers it. */
  readonly gls: readonly string[];
  readonly onRecord: readonly CensusOnRecord[];
}

export function cns5Census({ tables, idx, placeGls, systemGls, cohort, places, designationOf, derive }: {
  readonly tables: Pick<PrimaryTables, 'cns5' | 'gliese' | 'glAliases'>;
  readonly idx: Pick<PrimaryIndex, 'cns5ByOwnKey'>;
  /** Each GJ a place's record carries. */
  readonly placeGls: readonly string[];
  /** Those of them on a record with a Tycho-2 entry, each of which holds the whole of a system V/70A numbers. */
  readonly systemGls: readonly string[];
  readonly cohort: Pick<V70aCohort, 'gls' | 'onSource' | 'covered'>;
  readonly places: Places;
  /** A designation of the record a place's star is on. */
  readonly designationOf: (place: SeedPlace) => string;
  readonly derive: RowDeriver;
}): Cns5Census {
  const systemsHeld = new Set(systemGls.filter((gl) => lookupGliese(tables.gliese, gl) !== null).map((gl) => bareGjKey(normaliseGjKey(gl)!)));
  const covered = new Set(cohort.covered.map(({ row }) => row.cns5));
  const shipped = [...placeGls, ...cohort.gls];
  const held = new Set(shipped.map((gl) => normaliseGjKey(gl)!));
  const ownRows = new Set(shipped.map((gl) => cns5RowFor(gl, idx.cns5ByOwnKey, tables.glAliases)));
  const printedAsGl = glNumbers(tables.gliese);
  const seeded = new Set<string>();
  const onSource = new Map(cohort.onSource);
  const gls: string[] = [];
  const onRecord: CensusOnRecord[] = [];
  for (const row of tables.cns5) {
    if (row.cns5 === CNS5_SUN || covered.has(row.cns5)) continue;
    const gl = underPrintedPrefix(cns5Gl(row), printedAsGl);
    const key = normaliseGjKey(gl)!;
    if (systemsHeld.has(bareGjKey(key)) || held.has(key) || ownRows.has(row)) continue;
    const { sourceId } = derive({ tyc: '', hip: '', gl }).derived;
    const same = seeded.has(key) ? gl : onSource.get(sourceId ?? '');
    const place = same !== undefined ? null : placeBinding(sourceId, places, derive);
    if (same !== undefined) onRecord.push({ row, of: glDesignation(same) });
    else if (row.hip !== null && places.hips.has(row.hip)) onRecord.push({ row, of: `hip:${row.hip}` });
    else if (place !== null) onRecord.push({ row, of: designationOf(place) });
    else {
      gls.push(gl);
      seeded.add(key);
      if (sourceId !== null) onSource.set(sourceId, gl);
    }
  }
  return { gls, onRecord };
}
