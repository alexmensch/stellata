// The Node-only entry: opening a store, and what a writer builds one with. See README.md#the-two-entries.

export {
  type Catalogue, type CatalogueObject, type Detail, type ObjectRelation, type ObjectState, openCatalogue, StoreRefusedError,
} from './store/open-catalogue';
export { type OpenTables, openTables } from './store/open-tables';
export { contentHash, dumpLines, fileContentHash, schemaHash } from './store/canonical-dump';
export { crossTableViolations } from './store/cross-table-rules';
export { insertInto } from './store/insert-rows';
export { tablesDdl } from './table-model/ddl-pure';
