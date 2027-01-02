// Loads the binding gate's evidence tables — Gaia G per source, the V
// cascade's three printed tiers, SIMBAD's WDS component cross-IDs.
// See ../../classic-ids/README.md#the-gates-evidence-has-to-be-pulled.

import type { GaiaAstrometryRow } from '../../sources/gaia-astrometry-source';
import { GAIA_ASTROMETRY } from '../../sources/gaia-astrometry-source';
import { HIP_PHOTOMETRY } from '../../photometry/hip-photometry-source';
import type { PrintedHipValue } from '../../photometry/hip-photometry-parse-pure';
import type { PrintedVLookups } from '../../photometry/v-magnitude-pure';
import {
  bindingEvidence, parseSimbadWdsXidsTsv, type BindingEvidence, type MeasuredPositions, type SimbadWdsXidIndex,
} from './binding-gate-pure';
import { SIMBAD_WDS_XIDS } from './simbad-wds-xids-source';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';
import { isMoving, type MeasuredPosition } from '../../measured-position/measured-position-pure';
import { gaiaPosition, hip2Position } from '../../measured-position/source-positions-pure';
import { placedSources, type HipReadings } from '../positional-witness/positional-witness-pure';

export function loadHipVMag(): Map<number, PrintedHipValue> {
  return HIP_PHOTOMETRY.read().vmag;
}

/** The printed-V lookups come from the caller, built over the tables it
 *  already parsed, so a build reads each printed table once. Every other
 *  table is required: without it a join would key labels, or a manifest a
 *  binding, on sources the record build refuses. */
export function loadBindingEvidence(printedV: PrintedVLookups): {
  evidence: BindingEvidence;
  gaiaAstrometry: Map<string, GaiaAstrometryRow>;
  wdsXids: SimbadWdsXidIndex;
} {
  const gaiaAstrometry = new Map(GAIA_ASTROMETRY.read());
  const wdsXids = parseSimbadWdsXidsTsv(SIMBAD_WDS_XIDS.read());
  const sourceGMag = new Map<string, number>();
  for (const [sourceId, row] of gaiaAstrometry) {
    if (row.gMag !== null) sourceGMag.set(sourceId, row.gMag);
  }
  return { evidence: bindingEvidence(sourceGMag, wdsXids, printedV, gaiaAstrometry), gaiaAstrometry, wdsXids };
}

/** Built one at a time: a map of them beside the rows is 132 MiB in a step near its heap cap. */
function* gaiaPositions(rows: ReadonlyMap<string, GaiaAstrometryRow>): Generator<[string, MeasuredPosition]> {
  for (const [sourceId, row] of rows) yield [sourceId, gaiaPosition(row)];
}

/** HIP2's J1991.25 positions, Gaia's, Gaia's HIP cross-match, and the source each HIP's position names. */
export function measuredPositions(
  gaiaAstrometry: ReadonlyMap<string, GaiaAstrometryRow>,
  hip2: ReadonlyMap<number, Hip2AstrometryRow>,
  readings: HipReadings,
  hipToSource: ReadonlyMap<number, string>,
): MeasuredPositions {
  const placed = placedSources(gaiaPositions(gaiaAstrometry), readings);
  return {
    placed: (hip) => placed.get(hip) ?? null,
    hipparcos: (hip) => {
      const row = hip2.get(hip);
      return row === undefined ? null : hip2Position(row);
    },
    hipCrossMatch: (hip) => hipToSource.get(hip) ?? null,
    gaia: (sourceId) => {
      const row = gaiaAstrometry.get(sourceId);
      const source = row === undefined ? null : gaiaPosition(row);
      return source !== null && isMoving(source) ? source : null;
    },
  };
}
