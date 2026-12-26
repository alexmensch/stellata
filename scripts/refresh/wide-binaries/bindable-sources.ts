// Every Gaia source build:binaries Stage 2 can bind: the astrometry request and the magnitude pull. See README.md#the-request-set.

import { MAGNITUDE_PULL } from '../../catalog/membership/magnitude-term/magnitude-pull-source';
import { ASTROMETRY_REQUEST } from '../gaia-request/astrometry-request-source';
import type { WideBinariesInputs } from './wide-binaries-pure';

export const BINDABLE_FROM = [ASTROMETRY_REQUEST, MAGNITUDE_PULL] as const;

export async function readBindableSources(): Promise<WideBinariesInputs> {
  const bindable = new Set<string>(ASTROMETRY_REQUEST.read().map(String));
  let header = true;
  await MAGNITUDE_PULL.read((line) => {
    if (!header && line !== '') bindable.add(line.slice(0, line.indexOf('\t')));
    header = false;
  });
  return { bindable, requestFrom: BINDABLE_FROM.map((source) => source.file) };
}
