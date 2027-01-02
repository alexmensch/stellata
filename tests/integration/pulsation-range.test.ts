// A pulsating star's shipped record, drawn by the viewer's own pulse, runs between the two magnitudes GCVS prints.

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { loadCatalog, type Catalog, type CatalogRecord } from '../../scripts/catalog/catalog-lookup';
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

  function byHip(hip: number): CatalogRecord {
    for (const r of catalog.records()) if (r.hip === hip) return r;
    throw new Error(`no record for HIP ${hip}`);
  }

  const levelFromSol = (r: CatalogRecord) => apparentMagnitude(r.absmag, Math.hypot(r.x, r.y, r.z)) + avSolToStar(dust, r.x, r.y, r.z);

  /** V from Sol at maximum and minimum light, dust included. */
  function drawnRange(r: CatalogRecord): [number, number] {
    const at = (cos: number) => levelFromSol(r) + pulsationMag({ amp: r.amplitudeMag, cos });
    return [at(1), at(-1)];
  }

  it.each([
    ['R Leo', 48036, 4.4, 11.3],
    ['Mira', 10826, 1.9, 10.4],
  ])('%s is drawn between the V maximum and minimum GCVS prints', (_, hip, max, min) => {
    const [brightest, faintest] = drawnRange(byHip(hip));
    expect(brightest).toBeCloseTo(max, 2);
    expect(faintest).toBeCloseTo(min, 2);
  });

  it('S Mus and the companion GCVS saw with it are together drawn between its V maximum and minimum', () => {
    const star = byHip(59551);
    const near = [...catalog.records()].filter((r) => r.i !== star.i && Math.hypot(r.x - star.x, r.y - star.y, r.z - star.z) < 0.01);
    expect(near).toHaveLength(1);
    const together = (mag: number) => -2.5 * Math.log10(10 ** (-0.4 * mag) + 10 ** (-0.4 * levelFromSol(near[0])));
    const [brightest, faintest] = drawnRange(star).map(together);
    expect(brightest).toBeCloseTo(5.89, 2);
    expect(faintest).toBeCloseTo(6.49, 2);
  });
});
