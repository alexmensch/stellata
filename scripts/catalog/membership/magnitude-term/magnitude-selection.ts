// The floor's selection over the magnitude pull, streamed. See README.md#files-in-this-area.

import { MAGNITUDE_PULL } from './magnitude-pull-source';
import { MAGNITUDE_FLOOR_V, magnitudeTermAccumulator, type MagnitudeTermSelection } from './magnitude-term-pure';
import { hip2Near, type HipsNear } from '../positional-witness/positional-witness-pure';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';

export async function readMagnitudeTerm(floorV: number, near: HipsNear): Promise<MagnitudeTermSelection> {
  const acc = magnitudeTermAccumulator(floorV, near, MAGNITUDE_PULL);
  await MAGNITUDE_PULL.read(acc.line);
  return acc.result();
}

/** The shipped floor's selection, with each HIP's nearby kept sources; null while the floor is off. */
export async function readFloorSelection(
  hip2: ReadonlyMap<number, Hip2AstrometryRow>,
): Promise<MagnitudeTermSelection | null> {
  return MAGNITUDE_FLOOR_V === null ? null : readMagnitudeTerm(MAGNITUDE_FLOOR_V, hip2Near(hip2));
}
