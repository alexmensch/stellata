import { describe, expect, it } from 'vitest';

import { promoteCompanions, type PromotionInputs } from '../companions/companion-promotion';
import type { MultiplesTsvRow } from '../companions/multiples-row';
import type { ResolvedPair } from '../companions/record-index/pair-resolution-pure';
import { buildCatalogRowIndexMap, renderableCompanionClaims } from '../companions/record-index/record-index';
import { buildHipToIndex, inferBinaries } from '../multiplicity/binary-flags-pure';
import { applySystemCoherence, type CoherenceVerdict } from '../multiplicity/system-coherence';
import { applyStarNames, type StarNamingInputs } from '../naming/apply-star-names';
import { assignDisplayNames } from '../naming/display-names';
import { emptyDirectionSources } from '../distance/direction-cascade';
import { gcvsIndex } from '../parse/gcvs/gcvs-index';
import { applyVariability } from '../parse/gcvs/gcvs-parse';
import { makeStar } from '../parse/star-fixture';
import { sortIntoRecordOrder } from './record-order-pure';
import { allocatedSids, enterPhase, finalise, type Records, type Sorted } from './record-phase';
import type { Star } from '../parse/stars-parse';

declare const rows: MultiplesTsvRow[];
declare const promotionInputs: PromotionInputs;
declare const verdicts: readonly CoherenceVerdict[];
declare const pairs: readonly ResolvedPair[];
declare const namingInputs: StarNamingInputs;

describe('record phases', () => {
  it('refuses each constrained pass moved out of its phase, at compile time', () => {
    const walked = enterPhase('walked', [makeStar()]);
    const named = enterPhase('named', [makeStar()]);
    const promoted = enterPhase('promoted', [makeStar()]);
    const sorted = enterPhase('sorted', [makeStar()]);
    const sids = allocatedSids([1]);
    const gcvs = gcvsIndex(new Map(), { byHip: new Map(), byHd: new Map(), byGaia: new Map() }, new Map(), emptyDirectionSources());
    // Each refused call beside the same call in its own phase, which must
    // compile, so a refusal can only come from the tag.
    const refusedBesideInPlace = [
      [
        // @ts-expect-error promotion reads bayerComponent, so it takes named records
        () => promoteCompanions(rows, walked, promotionInputs),
        () => promoteCompanions(rows, named, promotionInputs),
      ],
      [
        // @ts-expect-error naming runs before promotion
        () => applyStarNames(promoted, namingInputs),
        () => applyStarNames(walked, namingInputs),
      ],
      [
        // @ts-expect-error coherence runs before promotion
        () => applySystemCoherence(named, verdicts),
        () => applySystemCoherence(walked, verdicts),
      ],
      [
        // @ts-expect-error the sort takes promoted records
        () => sortIntoRecordOrder(named, () => 0, () => false),
        () => sortIntoRecordOrder(promoted, () => 0, () => false),
      ],
      [
        // @ts-expect-error HIP → index is keyed on the sorted order
        () => buildHipToIndex(promoted),
        () => buildHipToIndex(sorted),
      ],
      [
        // @ts-expect-error geometric pairs are record indices
        () => inferBinaries(promoted),
        () => inferBinaries(sorted),
      ],
      [
        // @ts-expect-error the row-index map follows the sort
        () => buildCatalogRowIndexMap(promoted),
        () => buildCatalogRowIndexMap(sorted),
      ],
      [
        // @ts-expect-error the wings follow the sort; the map precedes them only through the resolved pairs they take
        () => renderableCompanionClaims(pairs, promoted, new Set()),
        () => renderableCompanionClaims(pairs, sorted, new Set()),
      ],
      [
        // @ts-expect-error variability fills desigCon only where IV/27A left it empty
        () => applyVariability(walked, gcvs),
        () => applyVariability(sorted, gcvs),
      ],
      [
        // @ts-expect-error display names take the sorted records
        () => assignDisplayNames(promoted, new Map(), [], new Map(), sids),
        () => assignDisplayNames(sorted, new Map(), [], new Map(), sids),
      ],
      [
        // @ts-expect-error display names key on the SIDs allocation assigned
        () => assignDisplayNames(sorted, new Map(), [], new Map(), [1]),
        () => assignDisplayNames(sorted, new Map(), [], new Map(), sids),
      ],
    ];
    expect(refusedBesideInPlace).toHaveLength(11);
  });

  it('refuses a field group read on a record whose phase precedes the step that attaches it, at compile time', () => {
    const readBeforeBeside = [
      [
        // @ts-expect-error the naming step attaches the naming fields
        (r: Records<'walked'>) => r[0].bayer,
        (r: Records<'named'>) => r[0].bayer,
      ],
      [
        // @ts-expect-error the GCVS step attaches the variable-star fields, after the sort
        (r: Sorted) => r[0].varType,
        (r: Sorted<Star>) => r[0].varType,
      ],
      [
        // @ts-expect-error the sorted stage attaches the companion pointer from geometric inference
        (r: Sorted) => r[0].companionIdx,
        (r: Sorted<Star>) => r[0].companionIdx,
      ],
    ];
    expect(readBeforeBeside).toHaveLength(3);
  });

  it('finalises only when the SIDs and display names pair one-for-one with the records', () => {
    const sorted = enterPhase('sorted', [makeStar(), makeStar()]);
    expect(finalise(sorted, allocatedSids([1, 2]), ['Vega', null]).displayNames).toEqual(['Vega', null]);
    expect(() => finalise(sorted, allocatedSids([1]), ['Vega', null])).toThrow('2 records but 1 SIDs and 2 display names');
    expect(() => finalise(sorted, allocatedSids([1, 2]), ['Vega'])).toThrow('2 records but 2 SIDs and 1 display names');
  });
});
