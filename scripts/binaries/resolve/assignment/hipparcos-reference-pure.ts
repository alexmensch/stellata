// The WDS letter Hipparcos's own separation and angle name as the component its entry refers to. See README.md#who-owns-a-hip.

import { pyMod } from '../../../../src/astro-core/angles';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../../src/astro-core/astronomy-constants';
import { jdOfJulianYear } from '../../../../src/astro-core/precession';
import { pairComponentTokens, pairRowKey, type PairRowKey } from '../../component-tokens-pure';
import type { HipparcosReference } from '../../load/indices-pure';
import { ORB6_VISUAL_GRADES, orb6OffsetAt, pickBestOrb6 } from '../../orbits/catalog-elements-pure';
import type { MeasuredOffset, Orb6Entry, WdsPair } from '../../../wds/wds-pure';
import { isSingleLetterToken } from './letters-pure';
import { offsetSense } from './system-geometry-pure';

/** A pair row's offset at Hipparcos's epoch: its best visual ORB6 orbit, else
 *  WDS's first and last measures interpolated (clamped to their span). */
function offsetAtHipparcosEpoch(row: WdsPair, orb6: readonly Orb6Entry[]): MeasuredOffset | null {
  const visual = orb6.filter((e) => ORB6_VISUAL_GRADES.has(e.grade));
  if (visual.length > 0) {
    const fromOrbit = orb6OffsetAt(pickBestOrb6(visual), jdOfJulianYear(HIPPARCOS_EPOCH_JYEAR));
    if (fromOrbit !== null) return fromOrbit;
  }
  const { dateFirst, dateLast, rhoFirst, rhoLast, thetaFirst, thetaLast } = row;
  if (rhoLast === null || thetaLast === null || rhoLast <= 0) return null;
  if (dateFirst === null || dateLast === null || rhoFirst === null || thetaFirst === null || dateLast <= dateFirst) {
    return { rhoArcsec: rhoLast, thetaDeg: thetaLast };
  }
  const f = Math.min(Math.max((HIPPARCOS_EPOCH_JYEAR - dateFirst) / (dateLast - dateFirst), 0), 1);
  const turn = pyMod(thetaLast - thetaFirst + 180, 360) - 180;
  return { rhoArcsec: rhoFirst + (rhoLast - rhoFirst) * f, thetaDeg: pyMod(thetaFirst + turn * f, 360) };
}

/** README.md#who-owns-a-hip, `hipparcos_geometry`. */
export function referenceByGeometry(
  hip: HipparcosReference, rows: readonly WdsPair[], orb6ByRow: ReadonlyMap<PairRowKey, readonly Orb6Entry[]>,
): string | null {
  if (hip.offset === null) return null;
  const named = new Set<string>();
  for (const row of rows) {
    const tokens = pairComponentTokens(row.components);
    if (tokens === null || !tokens.every(isSingleLetterToken)) continue;
    const at = offsetAtHipparcosEpoch(row, orb6ByRow.get(pairRowKey(row.wdsId, row.components)) ?? []);
    if (at === null) continue;
    const sense = offsetSense(hip.offset, at);
    if (sense !== null) named.add(sense === 'straight' ? tokens[0] : tokens[1]);
  }
  return named.size === 1 ? [...named][0] : null;
}
