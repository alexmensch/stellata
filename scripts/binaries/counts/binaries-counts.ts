// Stage 7: every stage's counts, filed under the stage of the snapshot that pins them. See README.md.

import { nestByStage, type StageBlock, type StagedCounts } from '../../util/counts/count-stages-pure';
import { stage3Counts } from '../astrometry/attach-astrometry';
import type { AstrometryCounts } from '../astrometry/astrometry-lineage-pure';
import type { StageResults } from '../build-binaries';
import { stage1Counts } from '../load/reference-catalogs';
import { stage6Counts } from '../multiples/attach-multiples';
import type { OrbitsCounts } from '../orbits/orbits-lineage-pure';
import type { PairsCounts } from '../pairs-lineage-pure';
import type { BindingCounts } from '../resolve/binding-lineage-pure';
import type { ResolveCounts } from '../resolve/resolve-lineage-pure';
import type { SystemPlacementCounts } from '../placement/placement-lineage-pure';
import { BINDING_LINEAGE, PAIRS_LINEAGE, SYSTEM_PLACEMENT_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

type StageCountKey = keyof (
  ReturnType<typeof stage1Counts> & ResolveCounts & ReturnType<typeof stage3Counts> & AstrometryCounts
  & OrbitsCounts & ReturnType<typeof stage6Counts>
);
const BINARIES_STAGES = ['ingest', 'subdivide', 'resolve', 'astrometry', 'orbits', 'multiples'] as const;
type BinariesStage = (typeof BINARIES_STAGES)[number];
const SNAPSHOT_STAGES = [...BINARIES_STAGES, BINDING_LINEAGE.stage, SYSTEM_PLACEMENT_LINEAGE.stage, PAIRS_LINEAGE.stage] as const;
type SnapshotStage = (typeof SNAPSHOT_STAGES)[number];
type SnapshotBlock = StageBlock<SnapshotStage>;

type Filed<T> = { [S in keyof T]: keyof T[S] }[keyof T];
type FiledTwice<T> = { [S in keyof T]: keyof T[S] & Filed<Omit<T, S>> }[keyof T];
type Unfiled<T> =
  | Exclude<StageCountKey, Filed<T>> | Exclude<Filed<T>, StageCountKey>
  | Exclude<keyof T, BinariesStage> | FiledTwice<T>;

/** `_everyKeyOnce` is `true` only when the stages file exactly the keys the stages count; otherwise its type names the stray keys. */
function filed<T extends Readonly<Record<BinariesStage, Readonly<Record<string, number>>>>>(
  stages: T,
  _everyKeyOnce: [Unfiled<T>] extends [never] ? true : Unfiled<T>,
): SnapshotBlock[] {
  return BINARIES_STAGES.map((stage) => ({ stage, block: { kind: 'counted', counts: stages[stage] } }));
}

function withPrefix<K extends string, P extends string>(counts: Readonly<Record<K, number>>, prefix: P): Record<Extract<K, `${P}${string}`>, number> {
  return Object.fromEntries(Object.entries<number>(counts).filter(([key]) => key.startsWith(prefix))) as Record<Extract<K, `${P}${string}`>, number>;
}

export interface LineageCounts {
  readonly binding: BindingCounts;
  readonly resolve: ResolveCounts;
  readonly astrometry: AstrometryCounts;
  readonly orbits: OrbitsCounts;
  readonly placement: SystemPlacementCounts;
  readonly pairs: PairsCounts;
}

export function binariesCounts(r: StageResults, lineage: LineageCounts): StagedCounts<number> {
  const s1 = stage1Counts(r.reference);
  const {
    manifest_hip_sibling_claimed_rejected, ccdm_sibling_owned_rejected, position_match_sibling_claimed_rejected,
    hip_of_disjoint_star_rejected, hip_manifest_elsewhere_rejected, position_match_primary_source_rejected, ...bindingIntegrity
  } = lineage.resolve;
  const s3 = stage3Counts(r.reference, r.astrometry);
  const stages = filed({
    ingest: {
      wds_pairs_total: s3.wds_pairs_total,
      msc_orbits_unmapped: s1.msc_orbits_unmapped,
      xwalk_hip_mag_rejected: s1.xwalk_hip_mag_rejected,
      athyg_gaia_mag_rejected: s1.athyg_gaia_mag_rejected,
    },
    subdivide: {
      synthesized_orb6_orphan_pairs: s1.synthesized_orb6_orphan_pairs,
      synthesized_nss_inner_pairs: s3.synthesized_nss_inner_pairs,
      synthesized_msc_inner_pairs: s1.synthesized_msc_inner_pairs,
    },
    resolve: {
      blank_components_rescued: s1.blank_components_rescued,
      manifest_hip_sibling_claimed_rejected,
      ccdm_sibling_owned_rejected,
      position_match_sibling_claimed_rejected,
      position_match_primary_source_rejected,
      hip_of_disjoint_star_rejected,
      hip_manifest_elsewhere_rejected,
      athyg_match_sibling_claimed_rejected: s3.athyg_match_sibling_claimed_rejected,
      decomposing_pairs: s3.decomposing_pairs,
      components_total: s3.components_total,
      ...withPrefix(s3, 'resolution_'),
      ...bindingIntegrity,
    },
    astrometry: lineage.astrometry,
    orbits: lineage.orbits,
    multiples: stage6Counts(r.multiples),
  }, true);
  return nestByStage<SnapshotStage, number>(SNAPSHOT_STAGES, [
    ...stages,
    { stage: BINDING_LINEAGE.stage, block: { kind: 'counted', counts: lineage.binding } },
    { stage: SYSTEM_PLACEMENT_LINEAGE.stage, block: { kind: 'counted', counts: lineage.placement } },
    { stage: PAIRS_LINEAGE.stage, block: { kind: 'counted', counts: lineage.pairs } },
  ]);
}
