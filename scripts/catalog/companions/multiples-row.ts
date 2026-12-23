// A multiples.tsv row as promotion reads it: the record's fields with its Stage 6 anchor offset already parsed.

import { isComponentToken } from '../../binaries/component-tokens-pure';
import { MULTIPLES_TSV } from '../../binaries/multiples-tsv';
import type { GaiaFields, HipFields, MultiplesRecord, MultiplesRecordFields } from '../../binaries/multiples-record-pure';
import { readArtifact } from '../../util/sources/source';
import { parseStage6Offset, type Stage6Offset } from './placement/anchor-offset-pure';

export type MultiplesTsvRow = Omit<MultiplesRecordFields, 'anchorSepArcsec' | 'anchorPaDeg'> & GaiaFields & HipFields & {
  anchorOffset: Stage6Offset;
};

export function promotionRow(record: MultiplesRecord): MultiplesTsvRow {
  const { anchorSepArcsec, anchorPaDeg, ...rest } = record;
  return {
    ...rest,
    anchorOffset: parseStage6Offset(record.comp, record.anchorComp, anchorSepArcsec, anchorPaDeg),
  };
}

export function parseMultiplesTsv(text: string): MultiplesTsvRow[] {
  return MULTIPLES_TSV.parse(text).map(promotionRow);
}

/** Gaia sources a single-component secondary carries as its own: not its pair primary's, which a blended photocentre shares, and never a compound's, which promotion does not mint. */
export function companionOwnGaiaSources(rows: readonly MultiplesTsvRow[]): ReadonlySet<string> {
  const primaryGaia = new Map<string, string | null>();
  for (const row of rows) if (row.orbitRole === 'primary') primaryGaia.set(row.systemId, row.gaiaSourceId);
  const own = new Set<string>();
  for (const row of rows) {
    if (row.orbitRole === 'secondary' && isComponentToken(row.comp) && row.gaiaSourceId !== null
        && row.gaiaSourceId !== primaryGaia.get(row.systemId)) own.add(row.gaiaSourceId);
  }
  return own;
}

/** Each Gaia source's smallest measured separation over the pair rows naming it. */
export function closestCompanionBySource(rows: readonly MultiplesTsvRow[]): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const { gaiaSourceId, sepArcsec } of rows) {
    if (gaiaSourceId === null || sepArcsec === null) continue;
    out.set(gaiaSourceId, Math.min(out.get(gaiaSourceId) ?? Infinity, sepArcsec));
  }
  return out;
}

export function readMultiplesTsv(): MultiplesTsvRow[] {
  return readArtifact(MULTIPLES_TSV).map(promotionRow);
}
