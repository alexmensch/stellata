// Stage 3: each component's astrometry, then the NSS inner pairs, keyed by DecomposedPair. See README.md.

import { fold, prefixed, share, type Share } from '../../util/counts/tally-pure';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import { RESOLVE_VIA, type ResolveVia } from '../multiples-record-pure';
import { componentsOf, resolveViaOf, type DecomposedPair } from '../resolve/components-pure';
import type { Stage2Result } from '../resolve/resolve-pairs';
import { NSS_SYNTHESIS_OUTCOMES, synthesizeNssInnerPairs, type NssSynthesisOutcome } from './nss-inner-pairs-pure';
import type { AstrometryCounts } from './astrometry-lineage-pure';
import { ROUTED_VIA, UNRESOLVED_ASTROMETRY, minRhoPerSource, routePairs, type PairAstrometry, type RoutedVia, type SiblingClaimedComponent } from './routes-pure';

export interface Stage3Result {
  /** Stage 2's pairs, then the NSS inner pairs: the list Stage 4 walks. */
  readonly pairs: readonly DecomposedPair[];
  readonly astrometry: ReadonlyMap<DecomposedPair, PairAstrometry>;
  /** Each source's closest companion over every pair, the NSS inner ones at 0″: README.md#what-each-route-decides */
  readonly closestCompanion: ReadonlyMap<string, number>;
  readonly siblingClaimed: readonly SiblingClaimedComponent[];
  /** One per NSS carrier. */
  readonly nssOutcomes: readonly NssSynthesisOutcome[];
}

/** In place, so the pairs stay the keys of their astrometry and the components the refusals name. */
function frozen(p: DecomposedPair): DecomposedPair {
  Object.freeze(p.primary);
  Object.freeze(p.secondary);
  return Object.freeze(p);
}

export function attachStage3(resolved: Stage2Result, reference: ReferenceCatalogs): Stage3Result {
  const unplaced = new Map(resolved.pairs.map((p) => [p, { primary: UNRESOLVED_ASTROMETRY, secondary: UNRESOLVED_ASTROMETRY }]));
  const founded = synthesizeNssInnerPairs(resolved.pairs, unplaced, reference.indices).pairs;
  const closestCompanion = minRhoPerSource([...resolved.pairs, ...founded]);
  const routed = routePairs(resolved.pairs, reference.indices, reference.athyg, closestCompanion);
  const nss = synthesizeNssInnerPairs(routed.pairs, routed.astrometry, reference.indices);
  const pairs = Object.freeze([...routed.pairs, ...nss.pairs].map(frozen));
  return Object.freeze({
    pairs,
    astrometry: new Map(pairs.map((p) => [p, Object.freeze({ ...(routed.astrometry.get(p) ?? nss.astrometry.get(p)!) })])),
    closestCompanion,
    siblingClaimed: Object.freeze(routed.siblingClaimed.map((s) => Object.freeze(s))),
    nssOutcomes: Object.freeze([...nss.outcomes]),
  });
}

export function routeTally(result: Stage3Result): Record<RoutedVia, number> {
  const sides = result.pairs.flatMap((p) => {
    const a = result.astrometry.get(p)!;
    return [a.primary, a.secondary];
  });
  return fold(ROUTED_VIA, sides, (a) => a.astrometryVia);
}

export function resolutionTally(result: Stage3Result): Record<ResolveVia, number> {
  return fold(RESOLVE_VIA, componentsOf(result.pairs), resolveViaOf);
}

export function nssTally(result: Stage3Result): Record<NssSynthesisOutcome, number> {
  return fold(NSS_SYNTHESIS_OUTCOMES, result.nssOutcomes, (o) => o);
}

export type Stage3Counts = Record<
  'wds_pairs_total' | 'synthesized_nss_inner_pairs' | 'athyg_match_sibling_claimed_rejected' | 'decomposing_pairs' | 'components_total'
  | `resolution_${ResolveVia}`,
  number
>;

/** README.md#counts */
export function stage3Counts(reference: ReferenceCatalogs, result: Stage3Result): Stage3Counts {
  const synthesized = nssTally(result).synthesized;
  return {
    wds_pairs_total: reference.pairs.length + synthesized,
    synthesized_nss_inner_pairs: synthesized,
    athyg_match_sibling_claimed_rejected: result.siblingClaimed.length,
    decomposing_pairs: result.pairs.length,
    components_total: 2 * result.pairs.length,
    ...prefixed('resolution_', resolutionTally(result)),
  };
}

/** Stage 3's build-log rates over `stage3Counts`. */
export function stage3Rates(counts: Stage3Counts & Pick<AstrometryCounts, 'astrometry_hip2_long_baseline'>): Record<'gaia_resolve_rate' | 'hip2_fallback_rate', Share> {
  const total = counts.components_total;
  return {
    gaia_resolve_rate: share(total - counts.resolution_unresolved, total),
    hip2_fallback_rate: share(counts.astrometry_hip2_long_baseline, total),
  };
}
