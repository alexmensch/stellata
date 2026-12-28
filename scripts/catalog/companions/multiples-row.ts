// A multiples.tsv row as promotion reads it: the record's fields with its Stage 6 anchor offset already parsed.

import { isComponentToken } from '../../binaries/component-tokens-pure';
import { rowIdentifierStars, type IdentifierStars } from '../../binaries/identifier-stars/identifier-stars-pure';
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

type IdentifiedByStar = Pick<MultiplesTsvRow, 'gaiaSourceId' | 'hip' | 'stars'>;

/** The row's Gaia source where it names the row's own star, not one it copied it from. */
export function ownGaia(row: IdentifiedByStar): string | null {
  return row.stars.gaia?.claim === 'own' ? row.gaiaSourceId : null;
}

/** `ownGaia`, for the HIP. */
export function ownHip(row: IdentifiedByStar): number | null {
  return row.stars.hip?.claim === 'own' ? row.hip : null;
}

export function parseMultiplesTsv(text: string): MultiplesTsvRow[] {
  return promotionRows(MULTIPLES_TSV.parse(text));
}

export function carriesOwnId(row: IdentifiedByStar): boolean {
  return ownGaia(row) !== null || ownHip(row) !== null;
}

/** Every identifier the row carries names another star, so what was read through them is that star's. */
export function carriesOthersIdsAlone(row: IdentifiedByStar): boolean {
  return (row.stars.gaia !== null || row.stars.hip !== null) && !carriesOwnId(row);
}

/** Gaia sources a single-component secondary carries as its own: never a copy, which names its donor's star, nor a compound's, which promotion does not mint. */
export function companionOwnGaiaSources(rows: readonly MultiplesTsvRow[]): ReadonlySet<string> {
  return new Set(rows.flatMap((row) => {
    const source = row.orbitRole === 'secondary' && isComponentToken(row.comp) ? ownGaia(row) : null;
    return source === null ? [] : [source];
  }));
}

export function readMultiplesTsv(): MultiplesTsvRow[] {
  return promotionRows(readArtifact(MULTIPLES_TSV));
}
