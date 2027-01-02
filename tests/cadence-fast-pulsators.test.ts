// @reads-build

// See /src/client/star-pipeline/pulsation/README.md#the-redraw-rate.

import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { loadCatalog } from '../scripts/catalog/catalog-lookup';
import { canOutpaceCap } from '../src/client/star-pipeline/pulsation/pulsation-rate-pure';
import { buildPulsationSuppressMask } from '../src/client/star-pipeline/pulsation/pulsation-suppress-pure';
import { publicFile } from '../scripts/util/paths';
import { ascending } from '../src/astro-core/order-pure';
import { CATALOG_MANIFEST_FILENAME } from '../src/catalog-format/record/catalog-pure';

describe.skipIf(!existsSync(publicFile(CATALOG_MANIFEST_FILENAME)))('pulsators faster than the cadence cap', () => {
  it('the per-frame walk covers four stars', async () => {
    const fast: number[] = [];
    for (const r of (await loadCatalog()).records()) {
      const [suppressed] = buildPulsationSuppressMask(Uint8Array.of(r.varType));
      if (suppressed < 0.5 && canOutpaceCap(r.amplitudeMag, r.periodDays)) fast.push(Number(r.periodDays.toFixed(5)));
    }
    // gam Equ, SX Phe, KZ Hya, CY Aqr.
    expect(fast.sort(ascending)).toEqual([0.00868, 0.05496, 0.05951, 0.06104]);
  });
});
