// The way into a published store, shaped by its consumers' questions. See README.md.

import type { Kind } from '../schema/kinds';
import type { Namespace } from '../schema/object-tables';
import { META, PUBLISHED_TABLES, type PublishedRow, type PublishedTables } from '../schema/published-tables';
import { INTERFACE_VERSION, opens, parseVersion } from '../schema/version-pure';
import type { UnknownTag } from '../table-model/row-types';
import { type OpenTables, openTables } from './open-tables';

type ObjectRow = PublishedRow<'objects'>;
type RelationRow = PublishedRow<'relations'>;

type DetailOf<K extends Kind> = { readonly tag: K; readonly row: PublishedRow<K> }
  & (K extends 'star' ? { readonly sharedVelocity: PublishedRow<'star_shared_velocity'> | null } : unknown);
export type Detail = { [K in Kind]: DetailOf<K> }[Kind] | UnknownTag;

/** A shipped object carries its detail row; no other state has one. */
export type ObjectState =
  | { readonly tag: 'shipped'; readonly detail: Detail }
  | Exclude<ObjectRow['state'], { tag: 'shipped' }>;

export interface ObjectRelation {
  readonly relation: RelationRow;
  /** Null on every kind but `pair`, and on a pair with no stored geometry. */
  readonly orbit: PublishedRow<'pair_orbit'> | null;
}

export interface CatalogueObject extends Omit<ObjectRow, 'state'> {
  readonly state: ObjectState;
  readonly identifiers: readonly PublishedRow<'identifiers'>[];
  /** Every relation the object is either end of. */
  readonly relations: readonly ObjectRelation[];
}

export interface Catalogue {
  readonly version: string;
  /** The hash the store records: what it is identified by. */
  readonly contentHash: string;
  object(sid: number): CatalogueObject | null;
  /** Several objects can share a designation, as both members of a pair share an HD number. */
  objectsNamed(namespace: Namespace, value: string): CatalogueObject[];
  /** A table whole, in key order: a kind's own is named after it. */
  scan<N extends keyof PublishedTables>(table: N): IterableIterator<PublishedRow<N>>;
  close(): void;
}

export class StoreRefusedError extends Error {
  override readonly name = 'StoreRefusedError';
}

function acceptedMeta(path: string, tables: OpenTables<PublishedTables>): PublishedRow<'meta'> {
  let rows: PublishedRow<'meta'>[];
  try {
    rows = [...tables.scan(META.name)];
  } catch (cause) {
    throw new StoreRefusedError(`${path}: no readable meta table, so not a published store`, { cause });
  }
  if (rows.length !== 1) throw new StoreRefusedError(`${path}: ${rows.length} meta rows, not one`);
  const [meta] = rows;
  const stored = parseVersion(meta.interface_version);
  if (stored === null || !opens(parseVersion(INTERFACE_VERSION)!, stored)) {
    throw new StoreRefusedError(`${path}: interface version ${meta.interface_version}, which a ${INTERFACE_VERSION} reader does not open`);
  }
  return meta;
}

export function openCatalogue(path: string): Catalogue {
  const tables = openTables(path, PUBLISHED_TABLES);
  let meta: PublishedRow<'meta'>;
  try {
    meta = acceptedMeta(path, tables);
  } catch (refused) {
    tables.close();
    throw refused;
  }

  const detailOf = (sid: number, kind: ObjectRow['kind']): Detail => {
    if (kind.tag === 'unknown') return kind;
    const [row] = tables.find(kind.tag, { sid });
    if (row === undefined) throw new Error(`${path}: shipped object ${sid} has no ${kind.tag} row`);
    if (kind.tag !== 'star') return { tag: kind.tag, row } as Detail;
    const [sharedVelocity = null] = tables.find('star_shared_velocity', { sid });
    return { tag: kind.tag, row, sharedVelocity } as Detail;
  };

  const withOrbit = (relation: RelationRow): ObjectRelation => {
    const [orbit = null] = relation.kind.tag === 'pair'
      ? tables.find('pair_orbit', { relation_id: relation.relation_id }) : [];
    return { relation, orbit };
  };

  const object = (sid: number): CatalogueObject | null => {
    const [row] = tables.find('objects', { sid });
    if (row === undefined) return null;
    return {
      ...row,
      state: row.state.tag === 'shipped' ? { tag: 'shipped', detail: detailOf(sid, row.kind) } : row.state,
      identifiers: tables.find('identifiers', { sid }),
      relations: [...tables.find('relations', { a_sid: sid }), ...tables.find('relations', { b_sid: sid })].map(withOrbit),
    };
  };

  return {
    version: meta.interface_version,
    contentHash: meta.content_hash,
    object,
    objectsNamed: (namespace, value) =>
      tables.find('identifiers', { namespace, value }).map(({ sid }) => object(sid)!),
    scan: (table) => tables.scan(table),
    close: () => tables.close(),
  };
}
