// @reads-build

// The built file's eclipsing pairs against their own geometry. See README.md#the-geometry-check; self-skips without built artifacts.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { FLAG_ECLIPSES, decodeBinaries } from '../../../../src/catalog-format/binaries/binaries-format';
import { keplerRelationParams } from '../../../../src/catalog-format/binaries/kepler-relation';
import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { PUBLIC_FILES } from '../../../../src/catalog-format/public-artifacts/public-artifacts';
import { CATALOG_MANIFEST_FILENAME, recordHasLight } from '../../../../src/catalog-format/record/catalog-pure';
import { figurePins } from '../../../doc-figures/figure-pins';
import { publicFile } from '../../../util/paths';
import { loadCatalog } from '../../catalog-lookup';
import { CATALOG_PAIR_ENDS } from '../record-index/catalog-pair-ends-source';
import { eclipseGeometry, type EclipseGeometry } from './eclipse-geometry-pure';

const BINARIES = publicFile(PUBLIC_FILES.binaries);
const skip = ![BINARIES, publicFile(CATALOG_MANIFEST_FILENAME), BUILD_FILES.catalogPairEnds].every(existsSync);

/** The eclipsing pairs whose own tilt and radii, as shipped, bring neither star in front of the other. */
const DO_NOT_LINE_UP: Readonly<Record<string, Exclude<EclipseGeometry, 'eclipses'>>> = {
  '06328-1110-AB': 'misses unless the companion is large',
  '15169-6057-Aa1,Aa2': 'misses unless the companion is large',
  '18098-1533-AB': 'misses',
  '19217-1557-AB': 'misses',
};

const figures = figurePins(fileURLToPath(new URL('./eclipse-geometry-expected.json', import.meta.url)));

describe.skipIf(skip)('eclipsing pairs of the built file', () => {
  afterAll(() => figures.write());

  it('line up as seen from Sol wherever their tilt is known, but for those named', async () => {
    const catalog = await loadCatalog();
    const { pairs, eclipsing } = CATALOG_PAIR_ENDS.read();
    const bytes = readFileSync(BINARIES);
    const relations = decodeBinaries(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const flagged = new Map(relations.filter((r) => (r.flags & (FLAG_ECLIPSES.primary | FLAG_ECLIPSES.secondary)) !== 0).map((r) => [`${r.primaryIdx},${r.secondaryIdx}`, r]));
    expect(flagged.size).toBe(eclipsing.size);
    let withoutTilt = 0;
    const found = [...eclipsing.keys()].flatMap((systemId) => {
      const { primary, secondary } = pairs.get(systemId)!;
      const params = keplerRelationParams(flagged.get(`${primary},${secondary}`)!)!;
      if (params.tier === 2) {
        withoutTilt++;
        return [];
      }
      const companion = catalog.record(secondary!);
      const geometry = eclipseGeometry(
        params.elements, catalog.record(primary!).physicalRadius, recordHasLight(companion.flags) ? companion.physicalRadius : null,
      );
      return geometry === 'eclipses' ? [] : [[systemId, geometry] as const];
    });
    expect(Object.fromEntries(found)).toEqual(DO_NOT_LINE_UP);
    figures.pin('withoutTilt', withoutTilt);
  });

  it('pins every figure the snapshot carries', () => {
    expect(figures.unpinned()).toEqual([]);
  });
});
