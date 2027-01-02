// @reads-build

// The built catalogue against README.md#system-motion.

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { ownStarGaia, ownStarHip } from '../../../binaries/identifier-stars/identifier-stars-pure';
import { addTo } from '../../../util/map-buckets-pure';
import { publicFile } from '../../../util/paths';
import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { CATALOG_MANIFEST_FILENAME, CATALOG_SCENE_EPOCH } from '../../../../src/catalog-format/record/catalog-pure';
import { AU_PER_PC } from '../../../../src/astro-core/astronomy-constants';
import { CLOCK_MAX_JYEAR, CLOCK_MIN_JYEAR } from '../../../../src/astro-core/clock-window';
import { readCatalogColumns, type CatalogColumns } from '../../columns/catalog-columns';
import { resolveMultiplesIdx, type CatalogRowIndexMap } from '../record-index/catalog-row-index-map-pure';
import { CATALOG_ROW_INDEX_MAP } from '../record-index/catalog-row-index-map-source';
import { UNLENT_ROWS } from '../promotion-lineage/promotion-lineage-pure';
import { OPTICAL_DOUBLE_MIN_SEP_PC } from '../../multiplicity/binary-flags-pure';
import { systemRows } from '../identity/system-members-pure';
import { readMultiplesTsv } from '../multiples-row';

const skip = !existsSync(publicFile(CATALOG_MANIFEST_FILENAME)) || !existsSync(BUILD_FILES.catalogRowIndexMap);

describe.skipIf(skip)('system motion gate', () => {
  let c: CatalogColumns<'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>;
  let map: CatalogRowIndexMap;
  beforeAll(async () => {
    c = await readCatalogColumns(['x', 'y', 'z', 'vx', 'vy', 'vz']);
    map = CATALOG_ROW_INDEX_MAP.read();
  });

  const isStill = (i: number): boolean => c.vx[i] === 0 && c.vy[i] === 0 && c.vz[i] === 0;

  it('ships no member still within the tidal limit of one that moves, and the named records alone beyond it', () => {
    const members = new Map<number, Set<number>>();
    for (const { row, synthKey, system } of systemRows(readMultiplesTsv())) {
      const idx = resolveMultiplesIdx(ownStarGaia(row), ownStarHip(row), synthKey, map);
      if (idx !== null) addTo(members, system, idx);
    }
    const apartPc = (a: number, b: number): number => Math.hypot(c.x[a] - c.x[b], c.y[a] - c.y[b], c.z[a] - c.z[b]);
    const nearestMoverPc = new Map<number, number>();
    for (const of of members.values()) {
      const movers = [...of].filter((i) => !isStill(i));
      if (movers.length === 0) continue;
      for (const i of of) if (isStill(i)) nearestMoverPc.set(i, Math.min(nearestMoverPc.get(i) ?? Infinity, ...movers.map((m) => apartPc(i, m))));
    }
    expect(members.size).toBeGreaterThan(10_000);
    expect([...nearestMoverPc].filter(([, pc]) => pc <= OPTICAL_DOUBLE_MIN_SEP_PC)).toEqual([]);
    expect(nearestMoverPc.size).toBe(UNLENT_ROWS.size);
  });

  it('keeps HIP 111293 and its companion 4.7 AU apart, where their orbit puts them, at both ends of the clock', () => {
    const a = map.byHip['111293'];
    const b = map.byGaia['2003261399275540480'];
    const apartAu = (years: number): number => AU_PER_PC * Math.hypot(...(['x', 'y', 'z'] as const).map((k) => (
      c[k][a] - c[k][b] + (c[`v${k}`][a] - c[`v${k}`][b]) * years
    )));
    for (const jyear of [CATALOG_SCENE_EPOCH, CLOCK_MIN_JYEAR, CLOCK_MAX_JYEAR]) expect(apartAu(jyear - CATALOG_SCENE_EPOCH)).toBeCloseTo(4.67, 1);
  });
});
