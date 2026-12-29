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
import { placedSources, sourceMotion, type SourceMotion } from '../positional-witness/positional-witness-pure';
import type { Tycho2Row } from '../../tycho2-parse';
import { pushTo } from '../../../util/map-buckets-pure';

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
  const gaiaAstrometry = GAIA_ASTROMETRY.read();
  const wdsXids = parseSimbadWdsXidsTsv(SIMBAD_WDS_XIDS.read());
  const sourceGMag = new Map<string, number>();
  for (const [sourceId, row] of gaiaAstrometry) {
    if (row.gMag !== null) sourceGMag.set(sourceId, row.gMag);
  }
  return { evidence: bindingEvidence(sourceGMag, wdsXids, printedV, gaiaAstrometry), gaiaAstrometry, wdsXids };
}

const motionOf = (row: GaiaAstrometryRow): SourceMotion | null => sourceMotion(row.pmraMasyr, row.pmdecMasyr);

/** The proper motions Tycho-2 measured for the entries it names each HIP on. */
function tycho2Motions(tycho2: ReadonlyMap<string, Tycho2Row>): Map<number, SourceMotion[]> {
  const byHip = new Map<number, SourceMotion[]>();
  for (const { hip, pmRaMasyr, pmDecMasyr } of tycho2.values()) {
    const motion = sourceMotion(pmRaMasyr, pmDecMasyr);
    if (hip !== null && motion !== null) pushTo(byHip, hip, motion);
  }
  return byHip;
}

/** HIP2's J1991.25 positions, Gaia's, Gaia's HIP cross-match, and the source each HIP's position names. */
export function measuredPositions(
  gaiaAstrometry: ReadonlyMap<string, GaiaAstrometryRow>,
  hip2: ReadonlyMap<number, Hip2AstrometryRow>,
  tycho2: ReadonlyMap<string, Tycho2Row>,
  hipToSource: ReadonlyMap<number, string>,
): MeasuredPositions {
  const placed = placedSources(gaiaAstrometry, hip2, tycho2Motions(tycho2));
  return {
    placed: (hip) => placed.get(hip) ?? null,
    hipparcos: (hip) => hip2.get(hip) ?? null,
    hipCrossMatch: (hip) => hipToSource.get(hip) ?? null,
    gaia: (sourceId) => {
      const row = gaiaAstrometry.get(sourceId);
      const motion = row === undefined ? null : motionOf(row);
      if (row === undefined || motion === null) return null;
      return { raDeg: row.raDeg, decDeg: row.decDeg, refEpoch: row.refEpoch, ...motion };
    },
  };
}
