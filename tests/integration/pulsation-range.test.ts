// A pulsating star's shipped record, drawn by the viewer's own pulse, runs between the two magnitudes GCVS prints.

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { loadCatalog, type Catalog } from '../../scripts/catalog/catalog-lookup';
import { avSolToStar, type DustGrid } from '../../scripts/catalog/distance/dust/dust-deextinction-pure';
import { DUST_GRID } from '../../scripts/catalog/distance/dust/dust-grid-source';
import { publicFile } from '../../scripts/util/paths';
import { apparentMagnitude } from '../../src/astro-core/perceptual-magnitude';
import { CATALOG_MANIFEST_FILENAME } from '../../src/catalog-format/record/catalog-pure';
import { pulsationMag } from '../../src/client/star-pipeline/pulsation/pulsation-phase-pure';

describe.skipIf(!existsSync(publicFile(CATALOG_MANIFEST_FILENAME)))('a pulsating star\'s range, as shipped', () => {
  let catalog: Catalog;
  let dust: DustGrid;
  beforeAll(async () => {
    catalog = await loadCatalog();
    dust = DUST_GRID.read();
  });

  /** V from Sol at maximum and minimum light, dust included. */
  function drawnRange(hip: number): [number, number] {
    for (const r of catalog.records()) {
      if (r.hip !== hip) continue;
      const level = apparentMagnitude(r.absmag, Math.hypot(r.x, r.y, r.z)) + avSolToStar(dust, r.x, r.y, r.z);
      const at = (cos: number) => level + pulsationMag({ amp: r.amplitudeMag, cos });
      return [at(1), at(-1)];
    }
    throw new Error(`no record for HIP ${hip}`);
  }

  it.each([
    ['R Leo', 48036, 4.4, 11.3],
    ['Mira', 10826, 1.9, 10.4],
  ])('%s is drawn between the V maximum and minimum GCVS prints', (_, hip, max, min) => {
    const [brightest, faintest] = drawnRange(hip);
    expect(brightest).toBeCloseTo(max, 2);
    expect(faintest).toBeCloseTo(min, 2);
  });
});
