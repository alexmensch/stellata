// build/catalog-pair-ends.json: each multiples.tsv pair's rendered ends as records, which pairs are relations, and its codec. See README.md.

import { PAIR_ENDS, type PairEnd } from '../../../../src/catalog-format/binaries/binaries-format';
import { isRecordIndex, readMultiplesSha1 } from './catalog-row-index-map-pure';

/** A pair's two ends as record indices; null where an end addresses no record. */
export interface PairEnds {
  readonly primary: number | null;
  readonly secondary: number | null;
}

/** Two distinct records: the pair draws a companion apart from its primary. */
export function distinctEnds(ends: PairEnds): ends is { primary: number; secondary: number } {
  return ends.primary !== null && ends.secondary !== null && ends.primary !== ends.secondary;
}

/** A pair kept as a relation between two records: ../relations/README.md. */
export interface PairRelation {
  readonly systemId: string;
  readonly primary: number;
  readonly secondary: number;
  /** The relation it nests inside, by system_id; null for none. */
  readonly parent: string | null;
}

export type EclipsingPairs = ReadonlyMap<string, ReadonlySet<PairEnd>>;

export interface CatalogPairEnds {
  readonly multiplesSha1: string;
  /** Keyed by multiples.tsv system_id. */
  readonly pairs: ReadonlyMap<string, PairEnds>;
  /** Outer before inner, the order binaries.bin writes them in. */
  readonly relations: readonly PairRelation[];
  /** The relations whose eclipses give a GCVS star its period, by system_id, and which ends are that star: ../eclipsing-pair/README.md. */
  readonly eclipsing: EclipsingPairs;
}

type RelationLink = Pick<PairRelation, 'systemId' | 'parent'>;

/** Each link with its pair's two records; throws on one that is no pair of two records, is listed twice or comes before its parent. */
function checkedRelations(pairs: ReadonlyMap<string, PairEnds>, links: readonly RelationLink[]): PairRelation[] {
  const listed = new Set<string>();
  return links.map(({ systemId, parent }) => {
    const refuse = (why: string): never => { throw new Error(`catalog pair ends: relation ${systemId} ${why}`); };
    const ends = pairs.get(systemId);
    if (ends === undefined || !distinctEnds(ends)) return refuse('is no pair of two records');
    if (listed.has(systemId)) return refuse('is listed twice');
    if (parent !== null && !listed.has(parent)) return refuse(`comes before its parent ${parent}`);
    listed.add(systemId);
    return { systemId, primary: ends.primary, secondary: ends.secondary, parent };
  });
}

/** Throws on an eclipsing pair that is no relation: its card would name no companion. */
function assertEclipsingRelated(eclipsing: EclipsingPairs, relations: readonly PairRelation[]): void {
  const related = new Set(relations.map((r) => r.systemId));
  for (const systemId of eclipsing.keys()) {
    if (!related.has(systemId)) throw new Error(`catalog pair ends: eclipsing names ${systemId}, no relation of the file`);
  }
}

export function serializeCatalogPairEnds({ multiplesSha1, pairs, relations, eclipsing }: CatalogPairEnds): string {
  assertEclipsingRelated(eclipsing, relations);
  return JSON.stringify({
    multiplesSha1,
    pairs: Object.fromEntries([...pairs].map(([systemId, e]) => [systemId, [e.primary, e.secondary]])),
    relations: checkedRelations(pairs, relations).map((r) => [r.systemId, r.parent]),
    eclipsing: Object.fromEntries([...eclipsing].map(([systemId, stars]) => [systemId, [...stars]])),
  }) + '\n';
}

const isPairEnd = (v: unknown): v is PairEnd => (PAIR_ENDS as readonly unknown[]).includes(v);

function section(raw: Record<string, unknown>, name: string): object {
  const value = raw[name];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`catalog pair ends: section ${name} is missing`);
  }
  return value;
}

/** A relations cell's `[system_id, parent]`. */
function parseLinks(raw: Record<string, unknown>): RelationLink[] {
  const cells = raw.relations;
  if (!Array.isArray(cells)) throw new Error('catalog pair ends: section relations is missing');
  return cells.map((cell: unknown): RelationLink => {
    if (!Array.isArray(cell) || cell.length !== 2) {
      throw new Error(`catalog pair ends: relation ${JSON.stringify(cell)} is not a pair and its parent`);
    }
    return { systemId: cell[0], parent: cell[1] };
  });
}

/** Throws on a missing sha1 or section, a malformed cell, a relation checkedRelations refuses, or an eclipsing pair that is no relation or names no end. */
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
  const relations = checkedRelations(pairs, parseLinks(raw));
  const eclipsing = new Map<string, ReadonlySet<PairEnd>>();
  for (const [systemId, stars] of Object.entries(section(raw, 'eclipsing'))) {
    if (!Array.isArray(stars) || stars.length === 0 || !stars.every(isPairEnd)) {
      throw new Error(`catalog pair ends: eclipsing[${systemId}] is ${JSON.stringify(stars)}, not the ends that eclipse`);
    }
    eclipsing.set(systemId, new Set(stars));
  }
  assertEclipsingRelated(eclipsing, relations);
  return { multiplesSha1, pairs, relations, eclipsing };
}
