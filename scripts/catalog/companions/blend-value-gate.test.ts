// Blend-value gate over the built catalogue: components whose light is withheld for want of their own, and
// lit companions still carrying the system's light brighter than their primary. Both ratchet down
// (README.md#no-light-companions).

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { committedBuildCounts } from '../build-counts';
import { readCatalogColumns, type CatalogColumns } from '../columns/catalog-columns';
import { PHOTOMETRY_VIA_SYSTEM_INHERITED } from './companion-promotion';
import { readMultiplesTsv } from './multiples-row';
import { CATALOG_PAIR_ENDS } from './record-index/catalog-pair-ends-source';
import { publicFile } from '../../util/paths';
import { BUILD_FILES } from '../../../src/catalog-format/pipeline-outputs/build-files';
import {
  CATALOG_MANIFEST_FILENAME, FLAG_BINARY_COMPANION_ONLY, recordHasLight,
} from '../../../src/catalog-format/record/catalog-pure';

const skip = !existsSync(publicFile(CATALOG_MANIFEST_FILENAME)) || !existsSync(BUILD_FILES.catalogPairEnds);

let columns: CatalogColumns<'flags' | 'absmag' | 'ci' | 'physRadius'>;

describe.skipIf(skip)('blend-value gate', () => {
  beforeAll(async () => {
    columns = await readCatalogColumns(['flags', 'absmag', 'ci', 'physRadius']);
  }, 120000);

  const noLight = (): number[] => Array.from({ length: columns.count }, (_, i) => i)
    .filter((i) => !recordHasLight(columns.flags[i]));

  it('withholds light from 529 components, every one a promoted companion carrying no measurement', () => {
    const dark = noLight();
    expect(dark).toHaveLength(529);
    expect(dark.length).toBe(committedBuildCounts()['promotion.brightness.no-light']);
    for (const i of dark) {
      expect(columns.flags[i] & FLAG_BINARY_COMPANION_ONLY).toBe(FLAG_BINARY_COMPANION_ONLY);
      expect([columns.absmag[i], columns.ci[i], columns.physRadius[i]].every(Number.isNaN)).toBe(true);
    }
  });

  it('gives every lit record a measured magnitude', () => {
    const lit = Array.from({ length: columns.count }, (_, i) => i).filter((i) => recordHasLight(columns.flags[i]));
    expect(lit.filter((i) => !Number.isFinite(columns.absmag[i]))).toEqual([]);
  });

  it('anchors no pair on a no-light record', () => {
    expect(committedBuildCounts().companionAnchorNoLight).toBe(0);
  });

  it('ships 707 lit system-inherited companions brighter than their primary', () => {
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    const brighter = readMultiplesTsv()
      .filter((row) => row.orbitRole === 'secondary' && row.photometryVia === PHOTOMETRY_VIA_SYSTEM_INHERITED)
      .map((row) => ends.get(row.systemId))
      .filter((e) => e !== undefined && e.primary !== null && e.secondary !== null && e.primary !== e.secondary
        && recordHasLight(columns.flags[e.primary]) && recordHasLight(columns.flags[e.secondary])
        && columns.absmag[e.secondary] < columns.absmag[e.primary]);
    expect(brighter).toHaveLength(707);
  });
});
