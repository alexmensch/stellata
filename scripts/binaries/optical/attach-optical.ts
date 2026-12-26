// Stage 5: every pair classified physical or optical, keyed by DecomposedPair, and the counts it completes. See README.md.

import { fold, share, sumOf, type Share } from '../../util/counts/tally-pure';
import { groupBy } from '../../util/map-buckets-pure';
import { measuredParallax } from '../astrometry/parallax-pure';
import type { PairAstrometry } from '../astrometry/routes-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { pairRowKey, type PairRowKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { orbitOf, type Stage4Result } from '../orbits/attach-orbits';
import type { CloserSides, PairSides } from '../placement/placement-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import type { PairEvidence } from './evidence-pure';
import { subPairMotion } from './pm-budget-pure';
import type { WideBinaries } from './wide-binary-pure';
import { judgePair, OPTICAL_REJECT_VIA, OPTICAL_VIA, tagOf, type Judgement, type OpticalVia } from './witnesses-pure';

export interface Stage5Result {
  /** One per Stage 3 pair. */
  readonly optical: ReadonlyMap<DecomposedPair, Judgement>;
}

/** What Stage 5 reads besides the stages before it. */
export interface Stage5Reads {
  readonly indices: IdentifierIndices;
  /** Each pair's total mass in M☉ (`../masses/`). */
  readonly masses: ReadonlyMap<DecomposedPair, number>;
  readonly rejections: ReadonlyMap<PairRowKey, string>;
  readonly wideBinaries: WideBinaries;
}

/** What the closer pairs lend this one: a parallax to the one side with none of its own, a motion to a primary with none. */
function lentToPair({ primary, secondary }: PairAstrometry, at: PairSides): Pick<PairEvidence, 'lentParallax' | 'systemPm'> {
  const [p, s] = [measuredParallax(primary), measuredParallax(secondary)];
  const parallaxBorrower = p === null && s !== null ? 'primary' : p !== null && s === null ? 'secondary' : null;
  const primaryMoves = primary.astrometryVia !== 'unresolved' && (primary.pmraMasyr !== null || primary.pmdecMasyr !== null);
  if (parallaxBorrower === null && primaryMoves) return { lentParallax: null, systemPm: null };
  return {
    lentParallax: parallaxBorrower === null ? null : at[parallaxBorrower]?.parallax ?? null,
    systemPm: primaryMoves ? null : at.primary?.pm ?? null,
  };
}

/** Everything the witnesses read of each Stage 3 pair, in pair order. */
export function* stage5Evidence(
  stage3: Stage3Result, stage4: Stage4Result, closerSides: CloserSides, { indices, masses, rejections, wideBinaries }: Stage5Reads,
): Generator<PairEvidence> {
  const bySystem = groupBy(stage3.pairs, (p) => p.pair.wdsId);
  for (const p of stage3.pairs) {
    const wdsId = p.pair.wdsId;
    const astrometry = stage3.astrometry.get(p)!;
    const at = closerSides(p);
    const systemParallax = (at.primary ?? at.secondary)?.parallax ?? null;
    yield {
      pair: p,
      orbit: orbitOf(stage4, p),
      astrometry,
      systemParallax,
      ...lentToPair(astrometry, at),
      totalMassMsun: masses.get(p)!,
      subPairMotion: subPairMotion(p, bySystem.get(wdsId)!, (q) => orbitOf(stage4, q), masses, systemParallax?.parallaxMas ?? null),
      curatedRejection: rejections.has(pairRowKey(wdsId, p.pair.components)),
      wideBinaries,
      indices,
    };
  }
}

export function attachStage5(stage3: Stage3Result, stage4: Stage4Result, closerSides: CloserSides, reads: Stage5Reads): Stage5Result {
  const optical = new Map<DecomposedPair, Judgement>();
  for (const e of stage5Evidence(stage3, stage4, closerSides, reads)) optical.set(e.pair, judgePair(e));
  return Object.freeze({ optical });
}

export function opticalTally(result: Stage5Result): Record<OpticalVia, number> {
  return fold(OPTICAL_VIA, result.optical.values(), (j) => tagOf(j.decider));
}

export function opticalRejected(tally: Record<OpticalVia, number>): number {
  return sumOf<'', OpticalVia>(tally, '', OPTICAL_REJECT_VIA);
}

/** The share of pairs Stage 5 rejected. */
export function stage5Rates(tally: Record<OpticalVia, number>): Record<'optical_rejected_rate', Share> {
  return { optical_rejected_rate: share(opticalRejected(tally), sumOf<'', OpticalVia>(tally, '', OPTICAL_VIA)) };
}
