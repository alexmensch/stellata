# catalogue-interface

The published interface of the catalogue store: what a consumer may know
about the catalogue. The catalogue build writes a store to it, and the
viewer's exporters read that store through it. No build step writes a store
yet; the tests here read fixture stores.

**It imports nothing outside itself** — not `scripts/`, not `src/client/`,
not `/src/astro-core/`, no package but Node's own modules. A consumer
depends on this tree and never on the catalogue's code, so the tree lifts
into its own workspace package unchanged.

## The two entries

Code under `src/` and `scripts/` imports one of these two files and nothing
else here; the repo-wide tests under `/tests/` may read inside ([Pipeline-viewer boundary](/tests/README.md#pipeline-viewer-boundary)):

- `declarations.ts` — browser-safe: the table declarations and their row
  types, the kinds and namespaces, the interface version, `classBasis` and
  the published store's file name. Nothing it loads reaches a `node:`
  module, which a test holds
  ([Node import boundary](/tests/README.md#node-import-boundary)). The only
  entry `src/client/` may import, and the one an outputs module may
  ([Load-time rules](/scripts/pipeline/step-table/README.md#load-time-rules)).
- `reader.ts` — Node-only: `openCatalogue`, the access layer under it, the
  canonical dump with its hash, and what a writer builds a store from
  (`tablesDdl`, `insertInto`).

## Subfolders

Each has its own README.

- `architecture/` — the design the store, this interface and every module
  around them are built to: modules and their allowed imports, the two
  artefacts, the published schema's shape and rules, one owner per fact, the
  shadow build.
- `format/` — the on-disk format and physical layout of both store
  artefacts, SQLite through `node:sqlite`, with the measurements on a real
  build that chose it over DuckDB, Parquet and an indexed TSV.gz.
- `schema/` — the published tables' declarations and what each column
  means, the destination of every pipeline folder, and the versioning rule.
  Its `wire-verdicts/` holds the verdict on every field the viewer's
  artefacts carry.
- `table-model/` — the vocabulary a table is declared in, and the SQL
  definition, row types and row codec derived from a declaration.
- `store/` — opening a store file, looking objects up in it, and hashing
  what it holds.
