// What each coincidence rate costs, measured on the built catalogue. See README.md#the-coincidence-rate; self-skips without built artifacts.

import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { CATALOG_MANIFEST_FILENAME } from '../../../../src/catalog-format/record/catalog-pure';
import { MSC_SYSTEMS } from '../../../binaries/load/msc-systems-source';
import { pairsFromRows } from '../../../binaries/pairs-pure';
import { publicFile } from '../../../util/paths';
import { loadCatalog } from '../../catalog-lookup';
import { readMultiplesTsv } from '../multiples-row';
import { CATALOG_PAIR_ENDS } from '../record-index/catalog-pair-ends-source';
import {
  COINCIDENCE_RATE, coincidenceOdds, eclipseVerdicts, type DrawnOrbit, type EclipsingStar,
} from './eclipsing-pair-pure';
import { drawnOrbits, eclipsingStars, listedPairs } from './eclipsing-pairs';

const skip = !existsSync(publicFile(CATALOG_MANIFEST_FILENAME)) || !existsSync(BUILD_FILES.catalogPairEnds);

const RATES = [0.003, COINCIDENCE_RATE, 0.01, 0.05] as const;
/** An unrelated orbit this short is the likeliest to pass for an eclipsing pair. */
const SHORT_PERIOD_DAYS = 30;

interface Cost {
  readonly rate: number;
  /** Share of unrelated short orbits that pass, percent. */
  readonly shortPassing: number;
  /** Of the stars a catalogue's flag settles: named as it names them, and named otherwise. */
  readonly flaggedRight: number;
  readonly flaggedWrong: number;
  /** Stars no flag settles that the period names. */
  readonly unflaggedNamed: number;
}

describe.skipIf(skip)('the coincidence rate on the built catalogue', () => {
  let stars: readonly EclipsingStar[];
  let orbits: readonly DrawnOrbit[];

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

  /** Each rate's share, over a sample of the eclipse periods. */
  function shortPassing(): readonly number[] {
    const short = orbits.filter((o) => o.periodDays < SHORT_PERIOD_DAYS);
    const every = 10;
    const odds = stars.filter((_, i) => i % every === 0)
      .flatMap((s) => short.map((o) => coincidenceOdds(o, s.periodDays, 1, orbits)));
    return RATES.map((rate) => Number(((100 * odds.filter((p) => p < rate).length) / odds.length).toFixed(1)));
  }

  it('lets through more short orbits as it rises, and misnames no flagged star', () => {
    const listed = listedPairs(MSC_SYSTEMS.read());
    const passing = shortPassing();
    const costs = RATES.map((rate, i): Cost => {
      const verdicts = eclipseVerdicts(stars, orbits, (wdsId) => listed.get(wdsId) ?? [], rate);
      const flagged = verdicts.filter((v) => v.settledBy !== 'period');
      return {
        rate, shortPassing: passing[i],
        flaggedRight: flagged.filter((v) => v.orbit !== null && v.orbit === v.byPeriod).length,
        flaggedWrong: flagged.filter((v) => v.byPeriod !== null && v.orbit !== v.byPeriod).length,
        unflaggedNamed: verdicts.filter((v) => v.settledBy === 'period' && v.orbit !== null).length,
      };
    });
    expect(costs).toEqual([
      { rate: 0.003, shortPassing: 2.9, flaggedRight: 26, flaggedWrong: 0, unflaggedNamed: 10 },
      { rate: COINCIDENCE_RATE, shortPassing: 4.7, flaggedRight: 26, flaggedWrong: 0, unflaggedNamed: 11 },
      { rate: 0.01, shortPassing: 9.1, flaggedRight: 26, flaggedWrong: 0, unflaggedNamed: 11 },
      { rate: 0.05, shortPassing: 44.6, flaggedRight: 26, flaggedWrong: 0, unflaggedNamed: 12 },
    ]);
  });
});
