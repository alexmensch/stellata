// Where each component of each WDS system sits in depth: the one placement Stages 4, 5 and 6 read. See README.md.

import type { StatedProperMotion, UnitVector } from '../../../src/astro-core/equatorial-basis';
import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import { measuredParallax, type Parallax } from '../astrometry/parallax-pure';
import { sceneDirection, type ComponentAstrometry } from '../astrometry/routes-pure';
import { canonicalCompLetter, componentKey, type ComponentKey } from '../component-tokens-pure';
import { chosenGaiaSource, distanceAlone, type PlacedDistance } from './distance-alone-pure';
import type { ParallaxReading } from './star-measurements-pure';
import type { DecomposedPair } from '../resolve/components-pure';

/** A pair tilted at random lies deeper than this many times its sky separation 2 % of the time. */
export const REAL_DEPTH_RATIO_MAX = 5.0;
/** A star starts its system's distance only within this many times the primary's own: README.md#one-distance */
export const START_DISTANCE_RATIO_MAX = 1.5;
/** The σ at which the primary's own parallax is measured well enough to hold the others to it. */
export const PRIMARY_PARALLAX_SN_MIN = 5.0;

export interface ComponentPlacement {
  /** What was measured, for a test of agreement; `distPc` is where it is drawn. */
  readonly parallax: Parallax;
  readonly distPc: number;
  /** Whether a sound parallax is among those it rests on, or only disturbed Gaia fits and borrowed ones. */
  readonly basis: 'sound' | 'unsound';
  /** The motion a component with none of its own takes. */
  readonly pm: StatedProperMotion | null;
  /** Where a component with no parallax of its own is drawn: its group's primary, at the scene epoch. */
  readonly direction: UnitVector;
}

/** A measurement set against its group's distance and left out of it. */
export interface RefusedMeasurement {
  readonly component: string;
  readonly parallax: Parallax;
  readonly ref: AnySourceRowRef;
}

export const UNPLACED_REASONS = ['primary_unmeasured', 'nothing_measured'] as const;
export type UnplacedReason = (typeof UNPLACED_REASONS)[number];

/** Components drawn at one distance; `apart` when measured depth sets them off from their system's. */
export interface PlacedGroup {
  readonly wdsId: string;
  /** Most canonical first. */
  readonly components: readonly string[];
  readonly outcome:
    | {
      readonly kind: 'placed' | 'apart';
      readonly parallax: Parallax;
      readonly distance: PlacedDistance;
      readonly from: readonly [AnySourceRowRef, ...AnySourceRowRef[]];
      readonly refused: readonly RefusedMeasurement[];
    }
    | { readonly kind: 'unplaced'; readonly reason: UnplacedReason };
}

export interface SystemPlacement {
  /** Every component a pair row names; null for one with no distance to stand behind. */
  readonly components: ReadonlyMap<ComponentKey, ComponentPlacement | null>;
  /** Each system's primary's placement, for a component no pair row names. */
  readonly systems: ReadonlyMap<string, ComponentPlacement>;
  /** Every group of two components or more, and every one set apart. */
  readonly groups: readonly PlacedGroup[];
}

/** A pair's two components on their canonical letters. */
export function pairTokens({ primary, secondary }: DecomposedPair): readonly [string, string] {
  return [primary.component, canonicalCompLetter(primary.component, secondary.component)];
}

/** Each side's placement. */
export function sidePlacements({ components }: SystemPlacement, p: DecomposedPair): PairSides {
  const [primary, secondary] = pairTokens(p);
  const at = (token: string) => components.get(componentKey(p.pair.wdsId, token)) ?? null;
  return { primary: at(primary), secondary: at(secondary) };
}

/** Where a component no kept pair emits sits: its group's distance, else its own, else, where no pair row names it, its system's primary's. */
export function standalonePlacement(
  { components, systems }: SystemPlacement, { wdsId, component }: { readonly wdsId: string; readonly component: string }, a: ComponentAstrometry, bailerJones: BailerJonesIndex,
): Pick<ComponentPlacement, 'distPc' | 'direction'> | null {
  const named = components.get(componentKey(wdsId, component));
  if (named != null) return named;
  const own = measuredParallax(a);
  if (own !== null && a.astrometryVia !== 'unresolved') return { distPc: distanceAlone(a, own, chosenGaiaSource(a), bailerJones).distPc, direction: sceneDirection(a) };
  return named === undefined ? systems.get(wdsId) ?? null : null;
}

export interface PairSides {
  readonly primary: ComponentPlacement | null;
  readonly secondary: ComponentPlacement | null;
}

/** Each side's best parallax, whichever pair row of its system states it. */
export interface PairReadings {
  readonly primary: ParallaxReading | null;
  readonly secondary: ParallaxReading | null;
}

/** What Stage 5 reads of a pair's system. */
export interface SystemReads {
  /** Where the kept pairs closer than a pair put its two sides: README.md#settling */
  readonly closerSides: (p: DecomposedPair) => PairSides;
  readonly readingsOf: (p: DecomposedPair) => PairReadings;
}
