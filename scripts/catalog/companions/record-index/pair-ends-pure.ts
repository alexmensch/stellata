// build/catalog-pair-ends.json: each multiples.tsv pair's rendered ends as records, and its codec. See README.md.

import { PAIR_ENDS, type PairEnd } from '../../../../src/catalog-format/binaries/binaries-format';
import { isRecordIndex, readMultiplesSha1 } from './catalog-row-index-map-pure';

/** A pair's two ends as record indices; null where an end addresses no record. */
export interface PairEnds {
  readonly primary: number | null;
  readonly secondary: number | null;
}

export type EclipsingPairs = ReadonlyMap<string, ReadonlySet<PairEnd>>;

export interface CatalogPairEnds {
  readonly multiplesSha1: string;
  /** Keyed by multiples.tsv system_id. */
  readonly pairs: ReadonlyMap<string, PairEnds>;
  /** The pairs whose eclipses give a GCVS star its period, by system_id, and which ends are that star: ../eclipsing-pair/README.md. */
  readonly eclipsing: EclipsingPairs;
}

export function serializeCatalogPairEnds({ multiplesSha1, pairs, eclipsing }: CatalogPairEnds): string {
  const cells = Object.fromEntries([...pairs].map(([systemId, e]) => [systemId, [e.primary, e.secondary]]));
  return JSON.stringify({ multiplesSha1, pairs: cells, eclipsing: Object.fromEntries([...eclipsing].map(([systemId, stars]) => [systemId, [...stars]])) }) + '\n';
}

const isPairEnd = (v: unknown): v is PairEnd => (PAIR_ENDS as readonly unknown[]).includes(v);

function section(raw: Record<string, unknown>, name: string): object {
  const value = raw[name];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`catalog pair ends: section ${name} is missing`);
  }
  return value;
}

/** Throws on a missing sha1 or section, a cell that is not two record indices or nulls, or an eclipsing pair not listed or naming no end. */
export function parseCatalogPairEnds(text: string): CatalogPairEnds {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const multiplesSha1 = readMultiplesSha1(raw, 'catalog pair ends');
  const pairs = new Map<string, PairEnds>();
  for (const [systemId, cell] of Object.entries(section(raw, 'pairs'))) {
    if (!Array.isArray(cell) || cell.length !== 2 || !cell.every((v) => v === null || isRecordIndex(v))) {
      throw new Error(`catalog pair ends: pairs[${systemId}] is ${JSON.stringify(cell)}, not two record indices or nulls`);
    }
    pairs.set(systemId, { primary: cell[0], secondary: cell[1] });
  }
  const eclipsing = new Map<string, ReadonlySet<PairEnd>>();
  for (const [systemId, stars] of Object.entries(section(raw, 'eclipsing'))) {
    if (!pairs.has(systemId)) throw new Error(`catalog pair ends: eclipsing names ${systemId}, no pair of the file`);
    if (!Array.isArray(stars) || stars.length === 0 || !stars.every(isPairEnd)) {
      throw new Error(`catalog pair ends: eclipsing[${systemId}] is ${JSON.stringify(stars)}, not the ends that eclipse`);
    }
    eclipsing.set(systemId, new Set(stars));
  }
  return { multiplesSha1, pairs, eclipsing };
}
