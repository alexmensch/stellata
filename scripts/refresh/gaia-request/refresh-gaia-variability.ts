// refresh:gaia-variability — Gaia DR3 periods and light ranges of the variables in the catalogue's deep population. See README.md#variability.

import { MAGNITUDE_PULL } from '../../catalog/membership/magnitude-term/magnitude-pull-source';
import type { PullDescription } from '../../util/emit-artifacts';
import { describePhasedPull, runPhasedPull } from '../pull/pull';
import { ASTROMETRY_REQUEST } from './astrometry-request-source';
import { variabilityPull } from './gaia-variability-pure';

/** The magnitude table's first column, its header line left out. */
async function magnitudeSources(): Promise<string[]> {
  const ids: string[] = [];
  await MAGNITUDE_PULL.read((line) => { ids.push(line.slice(0, line.indexOf('\t'))); });
  return ids.slice(1);
}

export const pull = () => variabilityPull({ magnitude: magnitudeSources, request: ASTROMETRY_REQUEST.read() });
export const describe = (): PullDescription => describePhasedPull(pull());
export const main = (): Promise<void> => runPhasedPull(pull());
