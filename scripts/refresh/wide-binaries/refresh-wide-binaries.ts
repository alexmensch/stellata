// refresh:wide-binaries — El-Badry 2021's candidate pairs whose two sources build:binaries can bind, each with its chance-alignment ratio. See README.md.

import type { PullDescription } from '../../util/emit-artifacts';
import { describePhasedPull, runPhasedPull } from '../pull/pull';
import { readBindableSources } from './bindable-sources';
import { WIDE_BINARIES_OUTPUTS } from './wide-binaries-outputs';
import { wideBinariesPull } from './wide-binaries-pure';

const pull = async () => wideBinariesPull(WIDE_BINARIES_OUTPUTS, await readBindableSources());

export const describe = async (): Promise<PullDescription> => describePhasedPull(await pull());
export const main = async (): Promise<void> => runPhasedPull(await pull());
