# catalogue-interface

The published interface of the catalogue store: what a consumer may know
about the catalogue. The catalogue build writes a store to it, and the
viewer's exporters read that store through it.

**It imports nothing outside itself** — not `scripts/`, not `src/client/`,
not `/src/astro-core/`. A consumer depends on this tree and never on the
catalogue's code, so the tree lifts into its own workspace package
unchanged.

## Subfolders

Each has its own README.

- `architecture/` — the design the store, this interface and every module
  around them are built to: modules and their allowed imports, the two
  artefacts, the published schema's shape and rules, one owner per fact, the
  shadow build.
- `format/` — the on-disk format and physical layout of both store
  artefacts, SQLite through `node:sqlite`, with the measurements on a real
  build that chose it over DuckDB, Parquet and an indexed TSV.gz.
- `schema/` — the published schema v1: every table's columns, the
  destination of every pipeline folder, and the versioning rule. Its
  `wire-verdicts/` holds the verdict on every field the viewer's artefacts
  carry.
