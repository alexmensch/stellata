// The record build's streaming reads over the Gaia magnitude pull and the term's manifest rows. See README.md.

import { streamArtifact } from '../../../util/sources/source';
import { calibrateGaiaRow, calibrateGaiaRows, type CalibratedGaiaRow } from '../../distance/gaia-calibration/calibrated-row-pure';
import { GAIA_ASTROMETRY, gaiaAstrometryLineReader, type GaiaAstrometryRow } from '../../sources/gaia-astrometry-source';
import { MEMBERSHIP_MANIFEST } from '../membership-manifest-tsv';
import { MAGNITUDE_PULL } from './magnitude-pull-source';
import { MAGNITUDE_FLOOR_V, magnitudeTermSourceId } from './magnitude-term-pure';

/** The term's own manifest rows, streamed: the record build needs this keep-set
 *  before it walks the manifest, and the file runs to tens of megabytes. Reads nothing with the floor off. */
export async function readMagnitudeTermSourceIds(): Promise<Set<string>> {
  const out = new Set<string>();
  if (MAGNITUDE_FLOOR_V === null) return out;
  await streamArtifact(MEMBERSHIP_MANIFEST, (row) => {
    const sourceId = magnitudeTermSourceId(row);
    if (sourceId !== null) out.add(sourceId);
  });
  return out;
}

async function streamMagnitudeTermAstrometry(
  keep: ReadonlySet<string>, onRow: (sourceId: string, row: GaiaAstrometryRow) => void,
): Promise<void> {
  if (keep.size > 0) await MAGNITUDE_PULL.read(gaiaAstrometryLineReader(MAGNITUDE_PULL, onRow, keep));
}

/** The pull's 5p astrometry for `keep`, as published: README.md#the-astrometry-comes-with-it */
export async function readMagnitudeTermAstrometry(keep: ReadonlySet<string>): Promise<Map<string, GaiaAstrometryRow>> {
  const rows = new Map<string, GaiaAstrometryRow>();
  await streamMagnitudeTermAstrometry(keep, (sourceId, row) => rows.set(sourceId, row));
  return rows;
}

/** Every Gaia row a build reads: the catalogue file's, then the pull's for each of `keep` that file lacks. README.md#one-calibrated-gaia-map */
export async function readCalibratedAstrometry(keep: ReadonlySet<string>): Promise<{
  readonly astrometry: Map<string, CalibratedGaiaRow>; readonly added: number;
}> {
  const astrometry = calibrateGaiaRows(GAIA_ASTROMETRY.read());
  let added = 0;
  await streamMagnitudeTermAstrometry(keep, (sourceId, row) => {
    if (astrometry.has(sourceId)) return;
    astrometry.set(sourceId, calibrateGaiaRow(row));
    added++;
  });
  return { astrometry, added };
}
