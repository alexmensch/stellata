// The built pair ends hold README.md#the-sidecar-and-how-a-component-resolves; self-skips without a built catalogue.

import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { canonicalCompLetter, composeSyntheticId } from '../../../binaries/component-tokens-pure';
import { copiesAnotherStar } from '../../../binaries/multiples-record-pure';
import { readMultiplesTsv } from '../multiples-row';
import { CATALOG_PAIR_ENDS } from './catalog-pair-ends-source';
import { CATALOG_ROW_INDEX_MAP } from './catalog-row-index-map-source';

const skip = !existsSync(BUILD_FILES.catalogPairEnds) || !existsSync(BUILD_FILES.catalogRowIndexMap);

describe.skipIf(skip)('built pair ends', () => {
  it('reach no companion through another star\'s Gaia source or HIP', () => {
    const { byGaia, byHip, bySynth } = CATALOG_ROW_INDEX_MAP.read();
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    const rows = readMultiplesTsv();
    const primaryComp = new Map(rows.filter((r) => r.orbitRole === 'primary').map((r) => [r.systemId, r.comp]));
    let copies = 0;
    const wrong = rows.filter((r) => {
      if (r.orbitRole !== 'secondary') return false;
      const comp = canonicalCompLetter(primaryComp.get(r.systemId)!, r.comp);
      const donors = [
        copiesAnotherStar(r.gaiaOrigin, comp) ? byGaia[r.gaiaSourceId!] : undefined,
        copiesAnotherStar(r.hipOrigin, comp) ? byHip[`${r.hip}`] : undefined,
      ].filter((i) => i !== undefined);
      copies += donors.length;
      const end = ends.get(r.systemId)?.secondary ?? null;
      return end !== null && donors.includes(end) && bySynth[composeSyntheticId(r.systemId, comp)] !== end;
    });
    expect(copies).toBeGreaterThan(0);
    expect(wrong.map((r) => r.systemId)).toEqual([]);
  });
});
