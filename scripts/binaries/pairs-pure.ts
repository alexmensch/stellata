// multiples.tsv rows joined into physical pairs. See README.md.

import {
  pickBinaryElements, type BinaryElementKey, type BinaryElements,
} from '../../src/catalog-format/binaries/binaries-format';
import { canonicalCompLetter, wdsRootOf } from './component-tokens-pure';
import { ownStarGaia, ownStarHip, rowIdentifierStars, type IdentifiedRow } from './identifier-stars/identifier-stars-pure';
import type { MultiplesRecordFields, PairSource, RoleFields } from './multiples-record-pure';
import { MULTIPLES_ROW_KEY } from './multiples-row-key-pure';
import { rowKeyText } from '../util/sources/row-ref-pure';

/** One physical pair: a system's primary and secondary rows joined. */
export interface MultiplesPair {
  readonly systemId: string;
  readonly wdsId: string;
  /** Its secondary row's key, the row that founds its companion: /scripts/catalog/companions/relations/README.md#runtime-pairs-lineage. */
  readonly origin: string;
  /** The catalogue that first listed it. */
  readonly source: PairSource;
  readonly primaryComp: string;
  /** Canonical (`canonicalCompLetter`), so `Aa1,2`'s secondary is `Aa2`. */
  readonly secondaryComp: string;
  readonly primaryGaia: string | null;
  readonly primaryHip: number | null;
  /** The primary row's, null where a copy of another star's. */
  readonly primaryOwnGaia: string | null;
  readonly primaryOwnHip: number | null;
  /** Null, as `secondaryHip` is, where the row's is a copy of another star's: the end would resolve to that star. */
  readonly secondaryGaia: string | null;
  readonly secondaryHip: number | null;
  /** The primary row's. */
  readonly elements: BinaryElements;
}

/** The cells of a multiples.tsv row a pair is built from. */
export type PairRow = IdentifiedRow & RoleFields & Pick<MultiplesRecordFields, BinaryElementKey>;
/** A row that is one side of a pair. */
type SideRow = Exclude<PairRow, { orbitRole: 'standalone' }>;

function rowsInRole(rows: readonly PairRow[], role: SideRow['orbitRole']): Map<string, SideRow> {
  const out = new Map<string, SideRow>();
  for (const row of rows) {
    if (row.orbitRole === 'standalone' || row.orbitRole !== role) continue;
    if (out.has(row.systemId)) throw new Error(`multiples.tsv: system ${row.systemId} has two ${role} rows`);
    out.set(row.systemId, row);
  }
  return out;
}

/** Each pair's primary row, the one its elements are read off, by system_id. */
export function primaryRows(rows: readonly PairRow[]): ReadonlyMap<string, SideRow> {
  return rowsInRole(rows, 'primary');
}

export function pairsFromRows(rows: readonly PairRow[]): MultiplesPair[] {
  const starsOf = rowIdentifierStars(rows);
  const primaries = primaryRows(rows);
  const secondaries = rowsInRole(rows, 'secondary');
  const pairs: MultiplesPair[] = [];
  for (const [systemId, p] of primaries) {
    const s = secondaries.get(systemId);
    if (s === undefined) throw new Error(`multiples.tsv: system ${systemId} has no secondary row`);
    const wdsId = wdsRootOf(systemId);
    if (wdsId === null) throw new Error(`multiples.tsv: system ${systemId} names no WDS id`);
    const primaryComp = p.comp.trim();
    const secondaryComp = canonicalCompLetter(primaryComp, s.comp);
    const primary = { ...p, stars: starsOf(p) };
    const companion = { ...s, stars: starsOf(s) };
    pairs.push({
      systemId,
      wdsId,
      origin: rowKeyText(MULTIPLES_ROW_KEY, s),
      source: p.pairSource,
      primaryComp,
      secondaryComp,
      primaryGaia: p.gaiaSourceId,
      primaryHip: p.hip,
      primaryOwnGaia: ownStarGaia(primary),
      primaryOwnHip: ownStarHip(primary),
      secondaryGaia: ownStarGaia(companion),
      secondaryHip: ownStarHip(companion),
      elements: pickBinaryElements(p),
    });
  }
  return pairs;
}
