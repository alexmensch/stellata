// What each build:catalog stage hands the next. List a field only if a later
// stage reads it, which nothing checks, and build each hand-off as a literal.
// See README.md#heap.

import type { IauConstellationLookup } from '../../../src/astro-core/iau-geometry/iau-boundaries-pure';
import type { FileHashes } from '../../util/build-stamp';
import type { MultiplesTsvRow } from '../companions/multiples-row';
import type { ReadStarsInputs } from '../parse/read-stars-inputs';
import type { Star } from '../parse/stars-parse';
import type { Sorted } from '../record/record-phase';
import type { AllocatedCatalog } from './allocation-stage';
import type { FinaliseStage } from './finalise-stage';
import type { NamingStage } from './naming-stage';
import type { PromotionEmission, PromotionStage } from './promotion-stage';
import type { SortedPasses } from './sorted-stage';
import type { WalkStage } from './walk-stage';

/** What only the emission reads, and component designations also finalising. */
interface StageResults {
  readonly inputHashes: FileHashes;
  readonly walk: Pick<WalkStage, 'parkedLedger' | 'simbadSourcedDistances' | 'placementEmission' | 'brightnessEmission' | 'sizeEmission'>;
  readonly placementDerived: WalkStage['stats']['placementDerived'];
  readonly naming: Pick<NamingStage, 'starNamingCounts' | 'coherenceMoves' | 'coherenceEmission'>;
  readonly promotion: Pick<PromotionStage, 'stats' | 'counts'>;
  /** Each sorted record's own parallax-derived distance error, in record order; null for none. */
  readonly ownDistanceErrors: readonly (number | null)[];
  /** Each lit record's apparent-V sort key, in record order — the
   *  no-light tail takes none (/src/catalog-format/record/README.md#record-order). */
  readonly sortedKey: readonly number[];
  readonly passes: Pick<SortedPasses,
    | 'figureLines' | 'gcvsCounts' | 'pulsationAnchorCounts' | 'componentDesignations' | 'rowIndexMap' | 'resolvedPairs' | 'relations'
    | 'eclipsingPairs' | 'binaryPrimaries' | 'multiplicityStatus' | 'systemMembership' | 'multiplicityDerived'
    | 'runtimePairsEmission' | 'overlapEmission' | 'multiplicityEmission'>;
  readonly apsisMap: ReadStarsInputs['apsisMap'];
  readonly gspcMap: ReadStarsInputs['gspcMap'];
  readonly conLookup: IauConstellationLookup;
  readonly inputsCounts: ReadStarsInputs['counts'];
}

/** The sorted records and no handle to an earlier phase, the reference tables left behind. */
export interface PreAllocation {
  readonly results: StageResults;
  readonly sorted: Sorted<Star>;
  /** What only allocation and promotion's own lineage read. */
  readonly forAllocation: Pick<WalkStage, 'placementRemovals'> & Pick<PromotionStage, 'lines' | 'identity' | 'mintSynth'> & {
    readonly multiplesRows: readonly MultiplesTsvRow[];
  };
}

/** The registry, the SID objects and the allocation itself left behind. */
export interface AllocatedBuild {
  readonly results: StageResults;
  readonly sorted: Sorted<Star>;
  readonly allocated: AllocatedCatalog;
  readonly promotionEmission: PromotionEmission;
}

/** The finalised records, their SIDs and display names: one list, and no other handle to it. */
export interface FinalisedBuild {
  readonly results: StageResults;
  readonly final: FinaliseStage;
  readonly allocated: Omit<AllocatedCatalog, 'recordSids'>;
  readonly promotionEmission: PromotionEmission;
}
