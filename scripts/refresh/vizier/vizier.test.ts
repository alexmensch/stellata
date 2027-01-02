import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { assertTablesFit, batchQueries, describePull, type Pull } from '../pull/pull';
import { rowOrder } from '../pull/columns-pure';
import { committedRows, recordedTableCases, type RecordedAsu } from '../pull/recorded-reply';
import { VIZIER } from '../pull/tap/tap-pure';
import { REPO_ROOT, lfsContentReadable } from '../../util/paths';
import { CLASSIC_IDS_PULL, GLIESE_PULL, HENRY_DRAPER_PULL, HIP2_PULL, HIP_VMAG_PULL, MSC_PULL, SB9_PULL } from './vizier';
import {
  BSC5, CNS5, CROSS_INDEX, GLIESE, HENRY_DRAPER, HIP2, HIP_MAIN_VMAG, MSC_COMPONENTS, MSC_ORBITS, MSC_SYSTEMS, SB9_ALIAS, SB9_MAIN, SB9_ORBITS, TYC2_HD, type VizierTable,
} from './vizier-pure';

const TABLES = [
  { name: 'tyc2Hd', file: DATA_FILES.tyc2Hd, table: TYC2_HD },
  { name: 'crossIndex', file: DATA_FILES.crossIndex, table: CROSS_INDEX },
  { name: 'bsc5', file: DATA_FILES.bsc5, table: BSC5 },
  { name: 'cns5', file: DATA_FILES.cns5, table: CNS5 },
  { name: 'hipMainVmag', file: DATA_FILES.hipMainVmag, table: HIP_MAIN_VMAG },
  { name: 'hip2', file: DATA_FILES.hip2, table: HIP2 },
  { name: 'gliese', file: DATA_FILES.gliese, table: GLIESE },
  { name: 'henryDraper', file: DATA_FILES.henryDraper, table: HENRY_DRAPER },
  { name: 'systems', file: DATA_FILES.mscSystems, table: MSC_SYSTEMS },
  { name: 'orbits', file: DATA_FILES.mscOrbits, table: MSC_ORBITS },
  { name: 'components', file: DATA_FILES.mscComponents, table: MSC_COMPONENTS },
  { name: 'sb9Main', file: DATA_FILES.sb9Main, table: SB9_MAIN },
  { name: 'sb9Orbits', file: DATA_FILES.sb9Orbits, table: SB9_ORBITS },
  { name: 'sb9Alias', file: DATA_FILES.sb9Alias, table: SB9_ALIAS },
] as const;

const FOLDER = join(REPO_ROOT, 'scripts/refresh/vizier');

/** The one `<name>.<mirror>` a mirror's replies are recorded under, a few rows each (README.md#replies). */
const recordedStem = (name: string): string => {
  const found = readdirSync(FOLDER).filter((file) => file.startsWith(`${name}.`) && file.endsWith('.fits'));
  if (found.length !== 1) throw new Error(`${name} has ${found.length} recorded FITS replies, not one: ${found.join(', ')}`);
  return join(FOLDER, found[0].slice(0, -'.fits'.length));
};

const recorded = (name: string, table: VizierTable): RecordedAsu => {
  if (table.scope.kind !== 'whole-table' || table.scope.asu === undefined) throw new Error(`${name} has no ASU form`);
  return { stem: recordedStem(name), asu: table.scope.asu };
};

describe.each(TABLES)('$name', ({ name, file, table }) => {
  recordedTableCases(name, file, table, recorded(name, table));
});

describe.each(TABLES)('$name', ({ name, file, table }) => {
  it.skipIf(!lfsContentReadable(join(REPO_ROOT, file)))('ties no two distinct committed lines under its sort', () => {
    const { lines, rows } = committedRows(file);
    const order = rowOrder(table.columns, table.sortBy, name);
    const tied = rows.slice(1).flatMap((row, i) => (order(rows[i], row) === 0 && lines[i] !== lines[i + 1] ? [lines[i + 1]] : []));
    expect(tied).toEqual([]);
  });
});

const PULLS: readonly Pull<string>[] = [CLASSIC_IDS_PULL, HIP_VMAG_PULL, GLIESE_PULL, HENRY_DRAPER_PULL, HIP2_PULL, MSC_PULL, SB9_PULL];

describe('the pulls', () => {
  it('ask each table in one quoted query to CDS, and as the same whole table of its mirrors\' ASU', () => {
    for (const pull of PULLS) {
      for (const table of Object.values(pull.tables)) {
        const queries = batchQueries(table, VIZIER.quote);
        expect(queries).toHaveLength(1);
        expect(queries[0]).toMatch(/ FROM "[^"]+"$/);
      }
      expect(describePull(pull).services).toEqual(VIZIER.mirrors.map((m) => m.name));
    }
    for (const { table } of TABLES) {
      const asu = table.scope.kind === 'whole-table' ? table.scope.asu : undefined;
      expect(asu?.source).toBe(table.vizierId);
      expect(asu?.columns.map((c) => c.name)).toEqual(table.columns.map((c) => c.name));
      expect(asu?.constraints).toEqual({});
    }
  });

  it('order each table totally: its keys, then every other column as text', () => {
    expect(TYC2_HD.sortBy.map((k) => `${k.column}:${k.as}`)).toEqual([
      'tyc1:integer', 'tyc2:integer', 'tyc3:integer', 'hd:text', 'n_hd:text', 'n_tyc:text',
    ]);
    for (const { table } of TABLES) expect(new Set(table.sortBy.map((k) => k.column))).toEqual(new Set(table.columns.map((c) => c.name)));
  });

  it('hold every row within the table cell cap', () => {
    for (const pull of PULLS) expect(() => assertTablesFit(pull)).not.toThrow();
  });
});
