// refresh:sb9 — the Ninth Catalogue of Spectroscopic Binary Orbits, its three tables. See README.md.

import type { PullDescription } from '../../util/emit-artifacts';
import { describePull, runPull } from '../pull/pull';
import { SB9_PULL } from './vizier';

export const describe = (): PullDescription => describePull(SB9_PULL);
export const main = (): Promise<void> => runPull(SB9_PULL);
