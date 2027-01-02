// The edges the position check's two limits sit between, over the committed manifest. See README.md#the-position-check.

import { beforeAll, describe, expect, it } from 'vitest';

import { artifactRows } from '../../../util/sources/source';
import { emptyDirectionSources } from '../../distance/direction-cascade';
import { calibrateGaiaRows } from '../../distance/gaia-calibration/calibrated-row-pure';
import { MEMBERSHIP_MANIFEST } from '../../membership/membership-manifest-tsv';
import { GAIA_ASTROMETRY } from '../../sources/gaia-astrometry-source';
import { HIP2 } from '../../sources/hip2-source';
import { TYCHO2 } from '../../tycho2-source';
import { GAIA_HIP_XMATCH } from '../gaia-hip-xmatch-source';
import { readGcvsIndex, type GcvsElsewhere, type GcvsMatch } from './gcvs-index';

describe('the position check over the manifest', () => {
  let found: (GcvsMatch | GcvsElsewhere)[];
  beforeAll(() => {
    const gcvs = readGcvsIndex(GAIA_HIP_XMATCH.read().sources, {
      ...emptyDirectionSources(), gaiaAstrometry: calibrateGaiaRows(GAIA_ASTROMETRY.read()), hip2: HIP2.read().astrometry, tycho2: TYCHO2.read(),
    });
    found = [...artifactRows(MEMBERSHIP_MANIFEST)].flatMap((record) => gcvs.match(record) ?? []);
  }, 60_000);

  /** The furthest star accepted and the nearest refused, as [name, arcsec]. */
  function edges(byHd: boolean) {
    const sorted = found.filter((m) => (m.by === 'hd') === byHd && m.apartArcsec !== null).sort((a, b) => a.apartArcsec! - b.apartArcsec!);
    const at = (m: GcvsMatch | GcvsElsewhere | undefined) => [m?.name, m?.apartArcsec?.toFixed(1)];
    return [at(sorted.filter((m) => m.kind === 'matched').at(-1)), at(sorted.find((m) => m.kind === 'elsewhere'))];
  }

  it('keeps xi UMa B and refuses V807 Cen where the HD names the star', () => {
    expect(edges(true)).toEqual([['ksi UMa', '11.7'], ['V0807 Cen', '13.1']]);
  });

  it('keeps GS Leo and refuses V1165 Aql where the HIP does', () => {
    expect(edges(false)).toEqual([['GS Leo', '13.9'], ['V1165 Aql', '51.2']]);
  });

  it('refuses 75 of the manifest\'s rows', () => {
    expect(found.filter((m) => m.kind === 'elsewhere')).toHaveLength(75);
  });
});
