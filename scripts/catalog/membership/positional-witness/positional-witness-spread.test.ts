import { resolve } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { REPO_ROOT, lfsContentReadable } from '../../../util/paths';
import { lookupGliese } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { HIP2 } from '../../sources/hip2-source';
import type { Tycho2Row } from '../../tycho2-parse';
import { TYCHO2 } from '../../tycho2-source';
import { readArtifact } from '../../../util/sources/source';
import { loadPrimaryTables } from '../../spine/primaries-tables';
import { MEMBERSHIP_MANIFEST } from '../membership-manifest-tsv';
import { pairLinksFrom } from '../merge-derivation/pair-rule/pair-rule-pure';
import {
  HIPPARCOS_WITNESS_TOLERANCE_ARCSEC, V70A_WITNESS_TOLERANCE_ARCSEC,
  hipparcosAstrometry, witnessHipparcos, witnessV70a, type WitnessVerdict,
} from './positional-witness-pure';

const readable = [
  DATA_FILES.tycho2Main, DATA_FILES.tycho2Suppl1, DATA_FILES.gliese, DATA_FILES.hip2, MEMBERSHIP_MANIFEST.file,
].every((f) => lfsContentReadable(resolve(REPO_ROOT, f)));

/** The largest separation at or under the tolerance and the smallest above it: the gap the constant sits in. */
function gapAround(separations: readonly number[], toleranceArcsec: number, digits: number): [number, number] {
  const round = (x: number) => Number(x.toFixed(digits));
  return [
    round(Math.max(...separations.filter((x) => x <= toleranceArcsec))),
    round(Math.min(...separations.filter((x) => x > toleranceArcsec))),
  ];
}

function tallyKinds(verdicts: readonly WitnessVerdict[]): Record<WitnessVerdict['kind'], number> {
  const out = { match: 0, none: 0, several: 0 };
  for (const v of verdicts) out[v.kind]++;
  return out;
}

describe.skipIf(!readable)('the witness over the populations it settles (README.md#the-tolerances)', () => {
  let tycho2: ReadonlyMap<string, Tycho2Row>;
  beforeAll(() => { tycho2 = TYCHO2.read(); });
  const candidates = (tycs: readonly string[]): Tycho2Row[] => tycs.map((tyc) => {
    const entry = tycho2.get(tyc);
    if (entry === undefined) throw new Error(`${tyc}: no Tycho-2 row`);
    return entry;
  });

  it("witnesses every pair whose HIP Gaia cross-matches to no source on HIP2's position", async () => {
    const { links, hipEntries } = pairLinksFrom(await loadPrimaryTables());
    const hip2 = HIP2.read().astrometry;
    const pairs = [...hipEntries].filter(([hip, entries]) => entries.length > 1 && links.sourceOf.hip(hip) === null);
    const verdicts = pairs.flatMap(([hipNumber, entries]) => {
      const row = hip2.get(hipNumber);
      const hip = row === undefined ? null : hipparcosAstrometry(row);
      return hip === null ? [] : [witnessHipparcos(hip, candidates(entries))];
    });
    expect([pairs.length, verdicts.length]).toEqual([1051, 1051]);
    expect(tallyKinds(verdicts)).toEqual({ match: 1038, none: 2, several: 11 });
    const nearest = verdicts.map((v) => v.separations[0].separationArcsec);
    expect(gapAround(nearest, HIPPARCOS_WITNESS_TOLERANCE_ARCSEC, 2)).toEqual([0.36, 1.05]);
    const insideV70aTolerance = verdicts.filter(
      (v) => v.separations.filter((s) => s.separationArcsec <= V70A_WITNESS_TOLERANCE_ARCSEC).length > 1,
    );
    expect(insideV70aTolerance.length).toBe(1029);
  }, 120_000);

  it("tests V/70A's position for each GJ it prints no HD for against the record's own TYC", () => {
    const gliese = GLIESE.read();
    const own = readArtifact(MEMBERSHIP_MANIFEST).flatMap(({ tyc, gl }) => {
      const row = tyc === null || gl === null || !tycho2.has(tyc) ? null : lookupGliese(gliese, gl);
      return row === null || row.hd !== null || row.astrometryB1950 === null ? []
        : [witnessV70a(row.astrometryB1950, candidates([tyc!])).separations[0].separationArcsec];
    });
    expect([own.length, own.filter((s) => s <= V70A_WITNESS_TOLERANCE_ARCSEC).length, ...gapAround(own, V70A_WITNESS_TOLERANCE_ARCSEC, 1)]).toEqual([784, 713, 14.5, 15.5]);
  }, 120_000);
});
