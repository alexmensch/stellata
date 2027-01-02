// refresh:gaia-gspc — Gaia DR3 GSPC Johnson B and V for the astrometry request. See README.md.

import type { PullDescription } from '../../util/emit-artifacts';
import { describePull, runPull, type Pull } from '../pull/pull';
import { GAIA, GAIA_DR3_RELEASE } from '../pull/tap/tap-pure';
import { ASTROMETRY_REQUEST } from './astrometry-request-source';
import { GAIA_GSPC_OUTPUTS } from './gaia-request-outputs';
import { gspcTable } from './gaia-request-pure';

export const pull = (): Pull<'gspc'> => ({
  archive: GAIA,
  outputs: GAIA_GSPC_OUTPUTS,
  release: GAIA_DR3_RELEASE,
  tables: { gspc: gspcTable(ASTROMETRY_REQUEST.read()) },
  incremental: { table: 'gspc' },
});

export const describe = (): PullDescription => describePull(pull());
export const main = (): Promise<void> => runPull(pull());
