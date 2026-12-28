// What the MSC states of the masses in one drawn orbit, its row found by period. See README.md#which-msc-row-describes-an-orbit.

import { tokenLetters } from '../component-tokens-pure';
import type { MscMassRow, MscPairMasses, MscSystemMasses } from '../load/msc-pure';
import type { VelocityAmplitudes } from '../load/velocity-amplitudes-pure';
import { pickBestMsc } from '../orbits/catalog-elements-pure';

/** The drawn orbit: its pair's WDS tokens and its period. */
export interface DrawnOrbit {
  readonly primary: string;
  readonly secondary: string;
  readonly pDays: number | null;
}

export interface MscMassEvidence {
  readonly velocities: VelocityAmplitudes | null;
  readonly mscMasses: MscPairMasses | null;
}

/** Both ratios: README.md#which-msc-row-describes-an-orbit */
export const SAME_ORBIT_PERIOD_RATIO = 1.1;
export const NESTED_ORBIT_PERIOD_RATIO = 4.7;

interface Match<T> {
  readonly row: MscMassRow<T>;
  readonly ratio: number;
  readonly swapped: boolean;
}

/** The rows describing `orbit`: its own label's within the same-orbit ratio, else
 *  another label's on its branch, else its own within the nesting ratio. */
function describing<T>(rows: readonly MscMassRow<T>[], { primary, secondary, pDays }: DrawnOrbit): Match<T>[] {
  if (pDays === null) return [];
  const branch = tokenLetters(primary + secondary);
  const own: Match<T>[] = [];
  const other: Match<T>[] = [];
  for (const row of rows) {
    if (row.periodDays === null) continue;
    const [p, s] = row.sides;
    const swapped = p === secondary && s === primary;
    const ratio = Math.max(row.periodDays / pDays, pDays / row.periodDays);
    if (swapped || (p === primary && s === secondary)) own.push({ row, ratio, swapped });
    else if ([...tokenLetters(p + s)].some((l) => branch.has(l))) other.push({ row, ratio, swapped });
  }
  const within = (matches: Match<T>[], limit: number) => matches.filter((m) => m.ratio <= limit);
  for (const found of [within(own, SAME_ORBIT_PERIOD_RATIO), within(other, SAME_ORBIT_PERIOD_RATIO), within(own, NESTED_ORBIT_PERIOD_RATIO)]) {
    if (found.length > 0) return found;
  }
  return [];
}

/** Velocities from the best edition describing the orbit, masses from the row nearest its period. */
export function mscMassEvidence(system: MscSystemMasses | undefined, orbit: DrawnOrbit): MscMassEvidence {
  const spectroscopic = describing(system?.velocities ?? [], orbit);
  const estimated = describing(system?.masses ?? [], orbit);
  return { velocities: bestVelocities(spectroscopic), mscMasses: nearestMasses(estimated) };
}

function bestVelocities(matches: readonly Match<MscSystemMasses['velocities'][number]['states']>[]): VelocityAmplitudes | null {
  if (matches.length === 0) return null;
  const best = pickBestMsc(matches.map((m) => m.row.states));
  const { row, swapped } = matches.find((m) => m.row.states === best)!;
  const { k1Kms, k2Kms } = row.states.velocities;
  return swapped ? { k1Kms: k2Kms, k2Kms: k1Kms } : { k1Kms, k2Kms };
}

function nearestMasses(matches: readonly Match<MscPairMasses>[]): MscPairMasses | null {
  if (matches.length === 0) return null;
  const { row, swapped } = matches.reduce((best, m) => (m.ratio < best.ratio ? m : best));
  const { priMsun, secMsun } = row.states;
  return swapped ? { priMsun: secMsun, secMsun: priMsun } : { priMsun, secMsun };
}
