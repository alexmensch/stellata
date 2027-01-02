// multiples.tsv's elements + the catalogue's relations → binaries.bin bytes. See README.md#runtime-side-artifact.

import {
  FLAG_ECLIPSES, FLAG_HAS_INCLINATION, FLAG_HAS_ORBIT, FLAG_IS_INNER_OF_HIERARCHY, NO_PARENT, encodeBinaries,
  hasRenderableOrbit, pickBinaryElements, type BinaryRecord,
} from '../../../src/catalog-format/binaries/binaries-format';
import type { CatalogPairEnds } from '../../catalog/companions/record-index/pair-ends-pure';
import type { PairRow } from '../pairs-pure';
import type { Check } from '../../util/emit-artifacts';

/** The snapshot `build-runtime-binaries-expected.json` pins, as its `encode` stage. */
export type RuntimeBinariesCounts = {
  pairs_with_orbit: number;
  pairs_with_inclination: number;
  pairs_inner_of_hierarchy: number;
  pairs_eclipsing: number;
};

/** Fails unless the pair ends were built from the multiples.tsv this run
 *  reads: against another copy, record indices resolve to the wrong stars. */
export function multiplesHandshake(builtFrom: string, reading: string): Check {
  return builtFrom === reading
    ? { kind: 'pass' }
    : {
        kind: 'fail',
        message: `the catalogue pair ends were built from multiples.tsv ${builtFrom}, `
          + `but this run reads ${reading}. Re-run \`pnpm run build:catalog\`.`,
      };
}

export interface RuntimeBinaries {
  readonly bytes: Uint8Array;
  readonly counts: RuntimeBinariesCounts;
}

/** One record per relation, in the catalogue's order. See README.md#runtime-side-artifact. */
export function encodeRuntimeBinaries(
  rows: readonly PairRow[], { relations, eclipsing }: Pick<CatalogPairEnds, 'relations' | 'eclipsing'>,
): RuntimeBinaries {
  const primaryRows = new Map(rows.filter((r) => r.orbitRole === 'primary').map((r) => [r.systemId, r]));
  const position = new Map(relations.map((r, i) => [r.systemId, i]));
  const counts: RuntimeBinariesCounts = {
    pairs_with_orbit: 0, pairs_with_inclination: 0, pairs_inner_of_hierarchy: 0, pairs_eclipsing: 0,
  };
  const positionOf = (systemId: string): number => {
    const at = position.get(systemId);
    if (at === undefined) throw new Error(`encodeRuntimeBinaries: parent ${systemId} is no relation`);
    return at;
  };
  const records = relations.map(({ systemId, primary, secondary, parent }): BinaryRecord => {
    const row = primaryRows.get(systemId);
    if (row === undefined) throw new Error(`encodeRuntimeBinaries: multiples.tsv has no primary row for ${systemId}`);
    const elements = pickBinaryElements(row);
    let flags = 0;
    if (hasRenderableOrbit(elements)) {
      flags |= FLAG_HAS_ORBIT;
      counts.pairs_with_orbit++;
      if (elements.iRad !== null) { flags |= FLAG_HAS_INCLINATION; counts.pairs_with_inclination++; }
    }
    if (parent !== null) { flags |= FLAG_IS_INNER_OF_HIERARCHY; counts.pairs_inner_of_hierarchy++; }
    const eclipsed = eclipsing.get(systemId);
    if (eclipsed !== undefined) { for (const end of eclipsed) flags |= FLAG_ECLIPSES[end]; counts.pairs_eclipsing++; }
    return {
      primaryIdx: primary, secondaryIdx: secondary, flags,
      parentRelation: parent === null ? NO_PARENT : positionOf(parent), ...elements,
    };
  });
  return { bytes: encodeBinaries(records), counts };
}
