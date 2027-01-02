// Test-only: PrimaryTables with every table empty but the ones a case states.

import { flamsteedIndex } from '../flamsteed/flamsteed-pure';
import { catalogueFixture } from '../flamsteed/flamsteed-fixture';
import { glieseTsv } from '../gliese-fixture';
import { parseGlieseTsv } from '../gliese-parse-pure';
import { GLIESE } from '../gliese-source';
import type { PrimaryTables } from './primaries-index-pure';

export function primaryTables(over: Partial<PrimaryTables> = {}): PrimaryTables {
  return {
    iv25: [],
    v50: [],
    iv27a: [],
    cns5: [],
    gliese: parseGlieseTsv(glieseTsv(), GLIESE),
    hipI239: new Set(),
    hdI239: new Set(),
    i239HipHd: new Map(),
    glAliases: new Map(),
    hip2: { hips: new Set(), astrometry: new Map() },
    tycho2: new Map(),
    flamsteed: flamsteedIndex({ catalogue: catalogueFixture({}), wgsn: [], iv27a: [], simbad: [] }),
    tycToSource: new Map(),
    hipToSource: new Map(),
    simbadBySourceId: new Map(),
    simbadSourceless: [],
    ...over,
  };
}
