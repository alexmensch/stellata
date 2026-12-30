// Every table of the published store, by name. See README.md.

import { type Table, text } from '../table-model/declare-pure';
import type { Row } from '../table-model/row-types';
import { DETAIL_TABLES } from './detail-tables';
import { IDENTIFIERS, OBJECTS, PAIR_ORBIT, RELATIONS } from './object-tables';
import { STAR_SHARED_VELOCITY } from './star-tables';

export const META = {
  name: 'meta',
  fields: { interface_version: text, content_hash: text },
  primaryKey: ['interface_version'],
  indexes: [],
  notBoth: [],
} as const satisfies Table;

export const PUBLISHED_TABLES = {
  objects: OBJECTS,
  ...DETAIL_TABLES,
  star_shared_velocity: STAR_SHARED_VELOCITY,
  identifiers: IDENTIFIERS,
  relations: RELATIONS,
  pair_orbit: PAIR_ORBIT,
  meta: META,
} as const;

export type PublishedTables = typeof PUBLISHED_TABLES;
export type PublishedRow<N extends keyof PublishedTables> = Row<PublishedTables[N]>;

/** Repo-relative; `build:store`'s output and every exporter's input. */
export const CATALOGUE_STORE_FILE = 'build/catalogue-store.sqlite';
