// @reads-build

// Blend-value gate over the built catalogue: components whose light is withheld for want of their own, and lit
// companions brighter than their primary whose row states no magnitude of their own. Both ratchet down
// (README.md#no-light-companions).

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { committedBuildCounts } from '../build-counts';
import { readCatalogColumns, type CatalogColumns } from '../columns/catalog-columns';
import { PHOTOMETRY_VIA_IS_OWN } from '../../binaries/multiples-record-pure';
import { readMultiplesTsv } from './multiples-row';
import { CATALOG_PAIR_ENDS } from './record-index/catalog-pair-ends-source';
import { MULTIPLES_ROW_KEY } from '../../binaries/multiples-row-key-pure';
import { hasRenderableOrbit } from '../../../src/catalog-format/binaries/binaries-format';
import { PROMOTION_LINEAGE, stageFile } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import { streamLineageRows } from '../lineage/lineage-io';
import { LINEAGE_LAYOUT } from '../lineage/storage/lineage-layout-pure';
import { rowKeyText } from '../../util/sources/row-ref-pure';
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
  });

  const records = (lit: boolean): number[] => Array.from({ length: columns.count }, (_, i) => i)
    .filter((i) => recordHasLight(columns.flags[i]) === lit);

  it('withholds light from 741 components, every one a promoted companion carrying no measurement', () => {
    const dark = records(false);
    expect(dark).toHaveLength(741);
    expect(dark.length).toBe(committedBuildCounts()['promotion.brightness.unlit']);
    for (const i of dark) {
      expect(columns.flags[i] & FLAG_BINARY_COMPANION_ONLY).toBe(FLAG_BINARY_COMPANION_ONLY);
      expect([columns.absmag[i], columns.ci[i], columns.physRadius[i]].every(Number.isNaN)).toBe(true);
    }
  });

  it('keeps a no-light record only as an end of a pair of two records', () => {
    const addressed = new Set([...CATALOG_PAIR_ENDS.read().pairs.values()]
      .flatMap(({ primary, secondary }) => (primary === null || secondary === null || primary === secondary ? [] : [primary, secondary])));
    expect(records(false).filter((i) => !addressed.has(i))).toEqual([]);
  });

  it('drops a companion with a drawable orbit for want of light only where its primary is no record', () => {
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    const dropped = new Set([...streamLineageRows(stageFile(LINEAGE_LAYOUT.current, PROMOTION_LINEAGE.stage))].filter((r) => r.code === 'promotion.dropped.no-absmag').map((r) => r.key));
    const wrong = readMultiplesTsv().filter((row) => row.orbitRole === 'secondary' && hasRenderableOrbit(row)
      && dropped.has(rowKeyText(MULTIPLES_ROW_KEY, row)) && ends.get(row.systemId)?.primary != null);
    expect(wrong.map((row) => row.systemId)).toEqual([]);
  });

  it('gives every lit record a measured magnitude', () => {
    expect(records(true).filter((i) => !Number.isFinite(columns.absmag[i]))).toEqual([]);
  });

  it('anchors no pair on a no-light record', () => {
    expect(committedBuildCounts().companionAnchorNoLight).toBe(0);
  });

  it('ships 434 lit companions brighter than their primary with no magnitude of their own', () => {
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    const brighter = readMultiplesTsv()
      .filter((row) => row.orbitRole === 'secondary' && !PHOTOMETRY_VIA_IS_OWN[row.photometryVia])
      .map((row) => ends.get(row.systemId))
      .filter((e) => e !== undefined && e.primary !== null && e.secondary !== null && e.primary !== e.secondary
        && recordHasLight(columns.flags[e.primary]) && recordHasLight(columns.flags[e.secondary])
        && columns.absmag[e.secondary] < columns.absmag[e.primary]);
    expect(brighter).toHaveLength(434);
  });
});
