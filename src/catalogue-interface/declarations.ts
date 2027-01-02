// The browser-safe entry: what the published store holds. See README.md#the-two-entries.

export { KINDS, type Kind } from './schema/kinds';
export {
  CATALOGUE_STORE_FILE, PUBLISHED_TABLES, type PublishedRow, type PublishedTables,
} from './schema/published-tables';
export { PAIR_SOURCES, type Namespace } from './schema/object-tables';
export { classBasis, type ClassBasis } from './schema/class-basis-pure';
export type { NewRow, Row, UnknownTag } from './table-model/row-types';
