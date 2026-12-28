// Stages 4 and 5 run at a placement, and the placement read off the pairs they keep, until they keep the same ones. See README.md#settling.

import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { pairLabel } from '../build-log-pure';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import { attachStage5, type Stage5Reads, type Stage5Result } from '../optical/attach-optical';
import { keeps } from '../optical/witnesses-pure';
import { attachStage4, type Stage4Result } from '../orbits/attach-orbits';
import type { DecomposedPair } from '../resolve/components-pure';
import { sidePlacements, type PairReadings, type SystemReads, type SystemPlacement } from './placement-pure';
import { closerSides, pairReadings, placeSystems, primaryPlacement, systemStars, type SystemStars } from './place-systems-pure';

export const MAX_ROUNDS = 8;

export interface Round extends SystemReads {
  readonly placement: SystemPlacement;
}

export interface Settled<J> extends Round {
  /** Made at this placement, and keeping the pairs it is read off. */
  readonly judged: J;
  readonly rounds: number;
}

/** The pairs exactly one of two sets holds. */
function differing(a: ReadonlySet<DecomposedPair>, b: ReadonlySet<DecomposedPair>): DecomposedPair[] {
  return [...a].filter((p) => !b.has(p)).concat([...b].filter((p) => !a.has(p)));
}

/** `judge` returns what it decided and the pairs it keeps, the one thing a round hands the next. */
export function settle<J extends { readonly kept: ReadonlySet<DecomposedPair> }>(
  systems: ReadonlyMap<string, SystemStars>, judge: (round: Round) => J,
): Settled<J> {
  const seed = primaryPlacement(systems);
  const readingsOf = (p: DecomposedPair): PairReadings => pairReadings(systems.get(p.pair.wdsId)!, p);
  let round: Round = { placement: seed, readingsOf, closerSides: (p) => sidePlacements(seed, p) };
  let before: ReadonlySet<DecomposedPair> | null = null;
  for (let rounds = 1; ; rounds++) {
    const judged = judge(round);
    const { kept } = judged;
    const flipped = before === null ? null : differing(before, kept);
    if (flipped?.length === 0) return Object.freeze({ ...round, judged, rounds });
    if (rounds === MAX_ROUNDS) {
      throw new Error(`system placement did not settle in ${MAX_ROUNDS} rounds, still flipping ${flipped!.slice(0, 20).map(pairLabel).join(', ')}`);
    }
    before = kept;
    const keepsPair = (p: DecomposedPair): boolean => kept.has(p);
    round = { placement: placeSystems(systems, keepsPair), readingsOf, closerSides: (p) => closerSides(systems.get(p.pair.wdsId)!, keepsPair, p) };
  }
}

export interface StagesAtPlacement {
  readonly orbits: Stage4Result;
  readonly optical: Stage5Result;
  readonly kept: ReadonlySet<DecomposedPair>;
}

export function settleSystems(stage3: Stage3Result, reference: ReferenceCatalogs, reads: Stage5Reads, bailerJones: BailerJonesIndex): Settled<StagesAtPlacement> {
  return settle(systemStars(stage3, reference.indices, bailerJones), (round) => {
    const orbits = attachStage4(stage3, reference, round.placement);
    const optical = attachStage5(stage3, orbits, round, reads);
    return { orbits, optical, kept: new Set(stage3.pairs.filter((p) => keeps(optical.optical.get(p)!))) };
  });
}
