// What one pair's witnesses may read, and what a witness may answer. See README.md#what-each-pair-is-classified-on.

import type { PairAstrometry } from '../astrometry/routes-pure';
import type { StatedProperMotion } from '../../../src/astro-core/equatorial-basis';
import type { Parallax } from '../astrometry/parallax-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { PairOrbit } from '../orbits/select-orbit-pure';
import type { ComponentPlacement, PairReadings } from '../placement/placement-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import type { SubPairMotion } from './pm-budget-pure';
import type { WideBinaries } from './wide-binary-pure';

export const ANSWERS = ['physical', 'optical'] as const;
export type Answer = (typeof ANSWERS)[number];
/** `silent`: no data, or data too weak to say. */
export type Testimony = Answer | 'silent';

/** How the primary moves: `system` where it states no motion and is lent its group's. */
export interface PrimaryMotion {
  readonly pm: StatedProperMotion;
  readonly of: 'primary' | 'system';
}

export interface PairEvidence {
  readonly pair: DecomposedPair;
  readonly orbit: PairOrbit;
  readonly astrometry: PairAstrometry;
  /** Each side's parallax as the system placement holds it. */
  readonly readings: PairReadings;
  /** Where closer pairs put the pair: its primary's parallax, else its secondary's. */
  readonly systemParallax: Parallax | null;
  /** The distance closer pairs give the one side that measures no parallax. */
  readonly lent: Pick<ComponentPlacement, 'parallax' | 'basis'> | null;
  readonly primaryMotion: PrimaryMotion | null;
  /** The secondary's Gaia source is its own star's alone, not one it copies or its primary copies from it. */
  readonly secondaryOnOwnSource: boolean;
  readonly totalMassMsun: number;
  readonly subPairMotion: SubPairMotion;
  readonly curatedRejection: boolean;
  readonly wideBinaries: WideBinaries;
  readonly indices: IdentifierIndices;
}
