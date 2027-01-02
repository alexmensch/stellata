// refresh:henry-draper — the Henry Draper catalogue and its first extension. See README.md.

import type { PullDescription } from '../../util/emit-artifacts';
import { describePull, runPull } from '../pull/pull';
import { HENRY_DRAPER_PULL } from './vizier';

export const describe = (): PullDescription => describePull(HENRY_DRAPER_PULL);
export const main = (): Promise<void> => runPull(HENRY_DRAPER_PULL);
