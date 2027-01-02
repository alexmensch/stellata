// A multiples.tsv row as promotion reads it: the record's fields with its Stage 6 anchor offset already parsed.

import { canonicalCompLetter, isComponentToken, rowSyntheticId } from '../../binaries/component-tokens-pure';
import { ownStarGaia, ownStarHip, rowIdentifierStars, type IdentifierStars } from '../../binaries/identifier-stars/identifier-stars-pure';
import { MULTIPLES_TSV } from '../../binaries/multiples-tsv';
import type { GaiaFields, HipFields, MultiplesRecord, MultiplesRecordFields, RoleFields } from '../../binaries/multiples-record-pure';
import { readArtifact } from '../../util/sources/source';
import { parseStage6Offset, type Stage6Offset } from './placement/anchor-offset-pure';

export type MultiplesTsvRow = Omit<MultiplesRecordFields, 'anchorSepArcsec' | 'anchorPaDeg'> & RoleFields & GaiaFields & HipFields & {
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

export interface KeyedRow {
  readonly row: MultiplesTsvRow;
  /** The component's synthetic key, which its record carries where it has no identifier of its own. */
  readonly synthKey: string;
  /** Its letter in full, where WDS writes it short. */
  readonly letter: string;
}

/** Over the whole file's rows: a secondary's letter is read beside its primary's. */
export function keyedRows(rows: readonly MultiplesTsvRow[]): KeyedRow[] {
  const primaryOf = new Map(rows.flatMap((r) => (r.orbitRole === 'primary' ? [[r.systemId, r.comp] as const] : [])));
  return rows.map((row) => {
    const primary = primaryOf.get(row.systemId) ?? null;
    return { row, synthKey: rowSyntheticId(row, primary), letter: primary === null || row.orbitRole !== 'secondary' ? row.comp : canonicalCompLetter(primary, row.comp) };
  });
}

/** The secondaries promotion may mint: never a compound's. */
const mintableSecondaries = (rows: readonly MultiplesTsvRow[]): KeyedRow[] =>
  keyedRows(rows).filter(({ row, letter }) => row.orbitRole === 'secondary' && isComponentToken(letter));

/** Gaia sources a secondary promotion may mint carries as its own: never a copy, which names its donor's star. */
export const companionOwnGaiaSources = (rows: readonly MultiplesTsvRow[]): ReadonlySet<string> =>
  new Set(mintableSecondaries(rows).flatMap(({ row }) => ownStarGaia(row) ?? []));

/** HD → the synthetic key its component mints on, by a same-as edge; throws on an edge whose key no secondary without an identifier of its own mints. */
export function bridgedCompanions(rows: readonly MultiplesTsvRow[], synthKeyOfHd: ReadonlyMap<number, string>): (hd: number) => string | undefined {
  const minted = new Set(mintableSecondaries(rows).flatMap(({ row, synthKey }) => (ownStarGaia(row) === null && ownStarHip(row) === null ? [synthKey] : [])));
  return (hd) => {
    const key = synthKeyOfHd.get(hd);
    if (key !== undefined && !minted.has(key)) {
      throw new Error(`sameas-overrides.tsv names HD ${hd} as ${key}, which promotion mints for no component of multiples.tsv: the record would be drawn beside its pair's companion. Correct or strike the edge.`);
    }
    return key;
  };
}

export function readMultiplesTsv(): MultiplesTsvRow[] {
  return promotionRows(readArtifact(MULTIPLES_TSV));
}
