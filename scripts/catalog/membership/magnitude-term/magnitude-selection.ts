// The floor's selection over the magnitude pull, streamed. See README.md#files-in-this-area.

import { MAGNITUDE_PULL } from './magnitude-pull-source';
import { MAGNITUDE_FLOOR_V, magnitudeTermAccumulator, type MagnitudeTermSelection } from './magnitude-term-pure';
import type { HipReadings } from '../positional-witness/positional-witness-pure';

export async function readMagnitudeTerm(floorV: number, readings: HipReadings): Promise<MagnitudeTermSelection> {
  const acc = magnitudeTermAccumulator(floorV, readings, MAGNITUDE_PULL);
  await MAGNITUDE_PULL.read(acc.line);
  return acc.result();
}

/** The shipped floor's selection, with each HIP's nearby kept sources; null while the floor is off. */
export async function readFloorSelection(readings: HipReadings): Promise<MagnitudeTermSelection | null> {
  return MAGNITUDE_FLOOR_V === null ? null : readMagnitudeTerm(MAGNITUDE_FLOOR_V, readings);
}
