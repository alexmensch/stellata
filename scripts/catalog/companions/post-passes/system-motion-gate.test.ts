// The built catalogue against README.md#system-motion.

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { ownStarGaia, ownStarHip } from '../../../binaries/identifier-stars/identifier-stars-pure';
import { rowSyntheticId, wdsRootOf } from '../../../binaries/component-tokens-pure';
import { addTo } from '../../../util/map-buckets-pure';
import { publicFile } from '../../../util/paths';
import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { CATALOG_MANIFEST_FILENAME } from '../../../../src/catalog-format/record/catalog-pure';
import { AU_PER_PC } from '../../../../src/astro-core/astronomy-constants';
import { readCatalogColumns, type CatalogColumns } from '../../columns/catalog-columns';
import { resolveMultiplesIdx, type CatalogRowIndexMap } from '../record-index/catalog-row-index-map-pure';
import { CATALOG_ROW_INDEX_MAP } from '../record-index/catalog-row-index-map-source';
import { UNLENT_ROWS } from '../promotion-lineage/promotion-lineage-pure';
import { readMultiplesTsv } from '../multiples-row';

const skip = !existsSync(publicFile(CATALOG_MANIFEST_FILENAME)) || !existsSync(BUILD_FILES.catalogRowIndexMap);

/** The clock's reach either side of the scene epoch. */
const CLOCK_REACH_YEARS = [-5016, 984];

describe.skipIf(skip)('system motion gate', () => {
  let c: CatalogColumns<'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>;
  let map: CatalogRowIndexMap;
  beforeAll(async () => {
    c = await readCatalogColumns(['x', 'y', 'z', 'vx', 'vy', 'vz']);
    map = CATALOG_ROW_INDEX_MAP.read();
  }, 120000);

  const isStill = (i: number): boolean => c.vx[i] === 0 && c.vy[i] === 0 && c.vz[i] === 0;

  it('ships no member at its system\'s distance still while another of its members moves, but the rows named', () => {
    const rows = readMultiplesTsv();
    const primaryOf = new Map(rows.flatMap((r) => (r.orbitRole === 'primary' ? [[r.systemId, r.comp] as const] : [])));
    const members = new Map<string, Set<number>>();
    for (const row of rows) {
      if (row.distPc === null) continue;
      const synthKey = rowSyntheticId(row, primaryOf.get(row.systemId) ?? null);
      const idx = resolveMultiplesIdx(ownStarGaia(row), ownStarHip(row), synthKey, map);
      if (idx !== null) addTo(members, `${wdsRootOf(row.systemId)} ${row.distPc}`, idx);
    }
    const still = [...members].filter(([, of]) => [...of].some(isStill) && ![...of].every(isStill)).map(([system]) => system.split(' ')[0]);
    expect(members.size).toBeGreaterThan(10_000);
    expect(still.sort()).toEqual([...UNLENT_ROWS.keys()].map((key) => key.slice('multiples:'.length, key.lastIndexOf('-'))));
  });

  it('keeps HIP 111293 and its companion about 8 AU apart at both ends of the clock', () => {
    const a = map.byHip['111293'];
    const b = map.byGaia['2003261399275540480'];
    const apartAu = (years: number): number => AU_PER_PC * Math.hypot(...(['x', 'y', 'z'] as const).map((k) => (
      c[k][a] - c[k][b] + (c[`v${k}`][a] - c[`v${k}`][b]) * years
    )));
    for (const years of [0, ...CLOCK_REACH_YEARS]) expect(apartAu(years)).toBeCloseTo(8.2, 0);
  });
});
