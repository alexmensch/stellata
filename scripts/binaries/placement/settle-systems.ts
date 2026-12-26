// Stages 4 and 5 run at a placement, and the placement read off their verdicts, until neither moves the other. See README.md#settling.

import type { Stage3Result } from '../astrometry/attach-astrometry';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import { attachStage5, type Stage5Reads, type Stage5Result } from '../optical/attach-optical';
import { keeps } from '../optical/witnesses-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { attachStage4, type Stage4Result } from '../orbits/attach-orbits';
import { sidePlacements, type ComponentPlacement, type CloserSides, type SystemPlacement } from './placement-pure';
import { closerSides, placeSystems, primaryPlacement, systemStars } from './place-systems-pure';

export const MAX_ROUNDS = 8;

interface Round {
  readonly placement: SystemPlacement;
  readonly closer: CloserSides;
}

export interface SettledSystems {
  readonly placement: SystemPlacement;
  readonly orbits: Stage4Result;
  readonly optical: Stage5Result;
  readonly closerSides: CloserSides;
  readonly rounds: number;
}

function sameAt(a: ComponentPlacement | null, b: ComponentPlacement | null): boolean {
  if (a === null || b === null) return a === b;
  return a.parallax.parallaxMas === b.parallax.parallaxMas && a.parallax.parallaxErrorMas === b.parallax.parallaxErrorMas
    && a.pm?.pmraMasyr === b.pm?.pmraMasyr && a.pm?.pmdecMasyr === b.pm?.pmdecMasyr;
}

/** The components two placements put at different distances or motions. */
function moved(a: SystemPlacement, b: SystemPlacement): string[] {
  return [...new Set([...a.components.keys(), ...b.components.keys()])].filter((key) => !sameAt(a.components.get(key) ?? null, b.components.get(key) ?? null));
}

export function settleSystems(stage3: Stage3Result, reference: ReferenceCatalogs, reads: Stage5Reads): SettledSystems {
  const systems = systemStars(stage3, reference.indices);
  const seed = primaryPlacement(systems);
  let round: Round = { placement: seed, closer: (p) => sidePlacements(seed, p) };
  let unsettled: string[] = [];
  for (let rounds = 1; rounds <= MAX_ROUNDS; rounds++) {
    const orbits = attachStage4(stage3, reference, round.placement);
    const optical = attachStage5(stage3, orbits, round.closer, reads);
    const kept = (p: DecomposedPair): boolean => keeps(optical.optical.get(p)!);
    const next = placeSystems(systems, kept);
    unsettled = moved(round.placement, next);
    if (unsettled.length === 0) return Object.freeze({ placement: next, orbits, optical, closerSides: round.closer, rounds });
    round = { placement: next, closer: (p) => closerSides(systems.get(p.pair.wdsId)!, kept, p) };
  }
  throw new Error(`system placement did not settle in ${MAX_ROUNDS} rounds: ${unsettled.slice(0, 20).map((k) => k.replace('\t', ' ')).join(', ')}`);
}
