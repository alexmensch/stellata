// A multiples.tsv row as promotion reads it: the record's fields with its Stage 6 anchor offset already parsed.

import { isComponentToken, rowSyntheticId } from '../../binaries/component-tokens-pure';
import { ownStarGaia, rowIdentifierStars, type IdentifierStars } from '../../binaries/identifier-stars/identifier-stars-pure';
import { MULTIPLES_TSV } from '../../binaries/multiples-tsv';
import type { GaiaFields, HipFields, MultiplesRecord, MultiplesRecordFields } from '../../binaries/multiples-record-pure';
import { readArtifact } from '../../util/sources/source';
import { parseStage6Offset, type Stage6Offset } from './placement/anchor-offset-pure';

export type MultiplesTsvRow = Omit<MultiplesRecordFields, 'anchorSepArcsec' | 'anchorPaDeg'> & GaiaFields & HipFields & {
  anchorOffset: Stage6Offset;
  /** Whose star its Gaia source and HIP name. */
  stars: IdentifierStars;
};

/** Over the whole file's rows: a copy's donor is another row. */
export function promotionRows(records: readonly MultiplesRecord[]): MultiplesTsvRow[] {
  const starsOf = rowIdentifierStars(records);
  return records.map((record) => {
    const { anchorSepArcsec, anchorPaDeg, ...rest } = record;
    return {
      ...rest,
      anchorOffset: parseStage6Offset(record.comp, record.anchorComp, anchorSepArcsec, anchorPaDeg),
      stars: starsOf(record),
    };
  });
}

export function parseMultiplesTsv(text: string): MultiplesTsvRow[] {
  return promotionRows(MULTIPLES_TSV.parse(text));
}

/** Gaia sources a single-component secondary carries as its own: never a copy, which names its donor's star, nor a compound's, which promotion does not mint. */
export function companionOwnGaiaSources(rows: readonly MultiplesTsvRow[]): ReadonlySet<string> {
  return new Set(rows.flatMap((row) => {
    const source = row.orbitRole === 'secondary' && isComponentToken(row.comp) ? ownStarGaia(row) : null;
    return source === null ? [] : [source];
  }));
}

/** The same-as edges by HD whose synthetic key a single-component secondary mints under. */
export function bridgedCompanions(rows: readonly MultiplesTsvRow[], synthKeyOfHd: ReadonlyMap<number, string>): ReadonlyMap<number, string> {
  const mintable = new Set(rows.flatMap((row) => (row.orbitRole === 'secondary' && isComponentToken(row.comp) ? [rowSyntheticId(row, null)] : [])));
  return new Map([...synthKeyOfHd].filter(([, key]) => mintable.has(key)));
}

export function readMultiplesTsv(): MultiplesTsvRow[] {
  return promotionRows(readArtifact(MULTIPLES_TSV));
}
