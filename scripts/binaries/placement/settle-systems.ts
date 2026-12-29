// Stages 4 and 5 run at a placement, and the placement read off the pairs they keep, until they keep the same ones. See README.md#settling.

import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { pairLabel } from '../build-log-pure';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import { attachStage5, type Stage5Reads, type Stage5Result } from '../optical/attach-optical';
import { keeps, type Judgement } from '../optical/witnesses-pure';
import { attachStage4, type Stage4Result } from '../orbits/attach-orbits';
import type { OrbitDecision } from '../orbits/select-orbit-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { sidePlacements, type PairReadings, type SystemReads, type SystemPlacement } from './placement-pure';
import { closerSides, pairReadings, placeSystems, primaryPlacement, systemStars, type SystemStars } from './place-systems-pure';

export const MAX_ROUNDS = 8;

export interface Round extends SystemReads {
  readonly placement: SystemPlacement;
}

export interface Settled<V> extends Round {
  /** Each pair's verdict, made at this placement. */
  readonly verdicts: ReadonlyMap<DecomposedPair, V>;
  readonly rounds: number;
}

/** `judge` gives each pair it is handed, always whole systems, a verdict that rests on nothing outside that pair's system. */
export function settle<V>(
  systems: ReadonlyMap<string, SystemStars>, judge: (round: Round, pairs: readonly DecomposedPair[]) => ReadonlyMap<DecomposedPair, V>, keepsAt: (verdict: V) => boolean,
): Settled<V> {
  const seed = primaryPlacement(systems);
  const readingsOf = (p: DecomposedPair): PairReadings => pairReadings(systems.get(p.pair.wdsId)!, p);
  const pairsOf = (wdsIds: Iterable<string>): DecomposedPair[] => [...wdsIds].flatMap((wdsId) => systems.get(wdsId)!.pairs);
  const verdicts = new Map<DecomposedPair, V>();
  let round: Round = { placement: seed, readingsOf, closerSides: (p) => sidePlacements(seed, p) };
  let open = pairsOf(systems.keys());
  for (let rounds = 1; ; rounds++) {
    const judged = judge(round, open);
    const flipped = open.filter((p) => !verdicts.has(p) || keepsAt(verdicts.get(p)!) !== keepsAt(judged.get(p)!));
    for (const p of open) verdicts.set(p, judged.get(p)!);
    if (flipped.length === 0) return Object.freeze({ ...round, verdicts, rounds });
    if (rounds === MAX_ROUNDS) {
      throw new Error(`system placement did not settle in ${MAX_ROUNDS} rounds, still flipping ${flipped.slice(0, 20).map(pairLabel).join(', ')}`);
    }
    const kept = new Set([...verdicts].filter(([, v]) => keepsAt(v)).map(([p]) => p));
    const keepsPair = (p: DecomposedPair): boolean => kept.has(p);
    round = { placement: placeSystems(systems, keepsPair), readingsOf, closerSides: (p) => closerSides(systems.get(p.pair.wdsId)!, keepsPair, p) };
    open = pairsOf(new Set(flipped.map((p) => p.pair.wdsId)));
  }
}

export interface SettledStages extends Round {
  readonly orbits: Stage4Result;
  readonly optical: Stage5Result;
  readonly rounds: number;
}

export function settleSystems(stage3: Stage3Result, reference: ReferenceCatalogs, reads: Stage5Reads, bailerJones: BailerJonesIndex): SettledStages {
  interface Verdict { readonly orbit: OrbitDecision; readonly judgement: Judgement }
  const { verdicts, ...settled } = settle<Verdict>(systemStars(stage3, reference.indices, bailerJones), (round, pairs) => {
    const open = { ...stage3, pairs };
    const orbits = attachStage4(open, reference, round.placement);
    const { optical } = attachStage5(open, orbits, round, reads);
    return new Map(pairs.map((p) => [p, { orbit: orbits.decisions.get(p)!, judgement: optical.get(p)! }]));
  }, ({ judgement }) => keeps(judgement));
  return {
    ...settled,
    orbits: Object.freeze({ decisions: new Map(stage3.pairs.map((p) => [p, verdicts.get(p)!.orbit])) }),
    optical: Object.freeze({ optical: new Map(stage3.pairs.map((p) => [p, verdicts.get(p)!.judgement])) }),
  };
}
