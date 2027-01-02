// refresh:gaia-pulsators — Gaia DR3 vari_cepheid and vari_rrlyrae, whole. See README.md.

import type { PullDescription } from '../../util/emit-artifacts';
import { describePull, runPull } from '../pull/pull';
import { PULSATORS_PULL } from './gaia-whole-table';

export const describe = (): PullDescription => describePull(PULSATORS_PULL);
export const main = (): Promise<void> => runPull(PULSATORS_PULL);
