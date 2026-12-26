// The WDS first and last measures against the primary's proper motion: did the companion move with it, or stay on the sky. See README.md#what-each-witness-decides.

import { polarToTangent } from '../../../src/astro-core/equatorial-basis';
import type { WdsPair } from '../../wds/wds-pure';
import type { ComponentAstrometry } from '../astrometry/routes-pure';
import type { PmAnchor } from '../astrometry/system-anchors-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import type { PairEvidence, Testimony } from './evidence-pure';

export const CPM_SLIP_MIN_ARCSEC = 10.0;
export const CPM_DRIFT_REJECT_FRACTION = 0.5;
export const CPM_DRIFT_KEEP_FLOOR_ARCSEC = 2.0;

/** A side with no independent parallax: one nothing measures, or one that binds no source or HIP and so borrows its place. */
function borrowsItsPlace(c: ResolvedComponent, a: ComponentAstrometry): boolean {
  return a.astrometryVia === 'unresolved' || a.astrometryVia === 'athyg_position' || (c.gaia === null && c.hip === null);
}

/** The primary's own proper motion, or the system anchor's where it has none. */
function primaryPm({ astrometry: { primary }, systemPm }: PairEvidence): PmAnchor | null {
  if (primary.astrometryVia === 'unresolved' || (primary.pmraMasyr === null && primary.pmdecMasyr === null)) return systemPm;
  const { pmraMasyr, pmdecMasyr } = primary;
  return pmraMasyr === null || pmdecMasyr === null ? null : { pmraMasyr, pmdecMasyr };
}

export function movedApart(pair: WdsPair, pm: PmAnchor | null): Testimony {
  const { dateFirst, dateLast, rhoFirst, rhoLast, thetaFirst, thetaLast } = pair;
  if (
    dateFirst === null || dateLast === null || rhoFirst === null || rhoLast === null
    || thetaFirst === null || thetaLast === null || pm === null
  ) return 'silent';
  const dtYr = dateLast - dateFirst;
  if (dtYr <= 0) return 'silent';
  const predictedSlip = (Math.hypot(pm.pmraMasyr, pm.pmdecMasyr) / 1000.0) * dtYr;
  if (predictedSlip < CPM_SLIP_MIN_ARCSEC) return 'silent';
  const first = polarToTangent(rhoFirst, thetaFirst);
  const last = polarToTangent(rhoLast, thetaLast);
  const observedDrift = Math.hypot(last.eastArcsec - first.eastArcsec, last.northArcsec - first.northArcsec);
  if (observedDrift >= CPM_DRIFT_REJECT_FRACTION * predictedSlip) return 'optical';
  return observedDrift <= CPM_DRIFT_KEEP_FLOOR_ARCSEC ? 'physical' : 'silent';
}

export function movedApartTestimony(e: PairEvidence): Testimony {
  return borrowsItsPlace(e.pair.secondary, e.astrometry.secondary) ? movedApart(e.pair.pair, primaryPm(e)) : 'silent';
}
