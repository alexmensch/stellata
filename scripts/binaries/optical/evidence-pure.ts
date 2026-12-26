// What one pair's witnesses may read, and what a witness may answer. See README.md#what-each-pair-is-classified-on.

import type { PairAstrometry } from '../astrometry/routes-pure';
import type { Parallax, PmAnchor } from '../astrometry/system-anchors-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { OrbitVia } from '../multiples-record-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import type { WideBinaries } from './wide-binary-pure';

export type Answer = 'physical' | 'optical';
/** `silent`: no data, or data too weak to say. */
export type Testimony = Answer | 'silent';

export interface PairEvidence {
  readonly pair: DecomposedPair;
  readonly orbitVia: OrbitVia;
  readonly astrometry: PairAstrometry;
  readonly systemParallax: Parallax | null;
  readonly systemPm: PmAnchor | null;
  readonly totalMassMsun: number;
  readonly orbitalPmBudgetKmS: number;
  readonly curatedRejection: boolean;
  readonly wideBinaries: WideBinaries;
  readonly indices: IdentifierIndices;
}
