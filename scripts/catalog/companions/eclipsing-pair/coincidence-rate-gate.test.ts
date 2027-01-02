// @reads-build

// What each coincidence rate costs, measured on the built catalogue. See README.md#the-coincidence-rate; self-skips without built artifacts.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { CATALOG_MANIFEST_FILENAME } from '../../../../src/catalog-format/record/catalog-pure';
import { MSC_SYSTEMS } from '../../../binaries/load/msc-systems-source';
import { pairsFromRows } from '../../../binaries/pairs-pure';
import { figurePins } from '../../../doc-figures/figure-pins';
import { publicFile } from '../../../util/paths';
import { loadCatalog } from '../../catalog-lookup';
import { readMultiplesTsv } from '../multiples-row';
import { CATALOG_PAIR_ENDS } from '../record-index/catalog-pair-ends-source';
import { COINCIDENCE_RATE, coincidenceOdds, type DrawnOrbit, type EclipsingStar } from './eclipsing-pair-pure';
import { decideEclipsingPairs, drawnOrbits, eclipsingStars, listedPairs } from './eclipsing-pairs';

const skip = !existsSync(publicFile(CATALOG_MANIFEST_FILENAME)) || !existsSync(BUILD_FILES.catalogPairEnds);

const RATES = [0.003, COINCIDENCE_RATE, 0.01, 0.05] as const;
/** An unrelated orbit this short is the likeliest to pass for an eclipsing pair. */
const SHORT_PERIOD_DAYS = 30;

const figures = figurePins(fileURLToPath(new URL('./coincidence-rate-expected.json', import.meta.url)));

describe.skipIf(skip)('the coincidence rate on the built catalogue', () => {
  let stars: readonly EclipsingStar[];
  let orbits: readonly DrawnOrbit[];

  afterAll(() => figures.write());

  beforeAll(async () => {
    const catalog = await loadCatalog();
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    const rows = readMultiplesTsv();
    stars = eclipsingStars([...catalog.records()]);
    orbits = drawnOrbits(pairsFromRows(rows).map((pair) => {
      const rendered = ends.get(pair.systemId);
      if (rendered === undefined) throw new Error(`${pair.systemId} has no entry in ${BUILD_FILES.catalogPairEnds}`);
      return { pair, rendered };
    }), rows);
  });

  /** The percentage of unrelated short orbits each rate lets through, over a sample of the eclipse periods. */
  function shortPassing(): readonly number[] {
    const short = orbits.filter((o) => o.periodDays < SHORT_PERIOD_DAYS);
    const every = 10;
    const odds = stars.filter((_, i) => i % every === 0)
      .flatMap((s) => short.map((o) => coincidenceOdds(o, s.periodDays, 1, orbits)));
    return RATES.map((rate) => (100 * odds.filter((p) => p < rate).length) / odds.length);
  }

  it('pins what each rate lets through and names', () => {
    const listed = listedPairs(MSC_SYSTEMS.read());
    const passing = shortPassing();
    RATES.forEach((rate, i) => {
      const { counts } = decideEclipsingPairs(stars, orbits, listed, rate);
      const pin = (figure: string, value: number) => figures.pin(`${100 * rate}pct.${figure}`, value);
      pin('shortPassingPct', passing[i]);
      pin('namedByFlag', counts.eclipsingNamedByMsc + counts.eclipsingNamedByGaia);
      pin('disagrees', counts.eclipsingPeriodDisagrees);
      pin('namedByPeriod', counts.eclipsingNamedByPeriod);
    });
  });

  it('pins every figure the snapshot carries', () => {
    expect(figures.unpinned()).toEqual([]);
  });
});
