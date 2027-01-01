// Each folded spine row's lineage and identity rows, and the check that its survivor answers to all it did. See README.md#what-is-still-read-from-the-spine.

import { spineDesignations, type SpineRow } from '../../spine/inherited-spine-pure';
import { identityRow, type IdentityRow } from '../../lineage/identity/identity-pure';
import type { KeyedOutcome } from '../membership-lineage-pure';
import { manifestDesignations, type ManifestRecord } from '../membership-manifest-tsv';

export function foldOutcomes(
  folds: ReadonlyMap<number, number>, spine: readonly SpineRow[], recordOfLine: ReadonlyMap<number, ManifestRecord>, spineKey: (line: number) => string,
): { outcomes: KeyedOutcome[]; identity: IdentityRow[] } {
  const outcomes: KeyedOutcome[] = [];
  const identity: IdentityRow[] = [];
  for (const [line, survivorLine] of folds) {
    const folded = spine[line];
    const survivor = recordOfLine.get(survivorLine)!;
    outcomes.push({ key: spineKey(line), outcome: { kind: 'fold', survivor: spineKey(survivorLine) } });
    identity.push(identityRow(spineKey(line), { ...folded, gaia_source_id: '' }, spineDesignations(folded)));
    const holds = new Set(manifestDesignations(survivor));
    const lost = spineDesignations(folded).filter((d) => !holds.has(d));
    if (lost.length > 0) {
      throw new Error(`folding ${spineKey(line)} onto ${spineKey(survivorLine)} loses ${lost.join(', ')}: the survivor does not answer to it`);
    }
  }
  return { outcomes, identity };
}
