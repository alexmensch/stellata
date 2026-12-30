# Store access

Opens a store file through table declarations, and names what it holds.
Node-only. The format is [../format/](../format/README.md)'s; which check on
a store belongs to whom is the architecture's
([What the format provides](../architecture/README.md#what-the-format-provides)).

## Files

- `open-tables.ts` — `openTables(path, tables)`, the one access layer: `scan`
  a table in key order, `find` the rows matching some columns. Read-only.
  Bound to any declarations the [table model](../table-model/README.md) can
  state, so the catalogue reads a build-store part through its own.
- `open-catalogue.ts` — `openCatalogue(path)`, the only way into a published
  store.
- `canonical-dump.ts` — `dumpLines`, `contentHash` over an open database,
  `fileContentHash` over a file, and `schemaHash`, which hashes the
  declarations rather than any rows.
- `cross-table-rules.ts` — `crossTableViolations(db)`: the rules that span
  tables, which a `CHECK` cannot hold. A shipped object has one detail row, in
  its kind's table, and no other object has any; an orbit, and a velocity
  blend, belongs to a `pair`; a pair's parent is another pair; a relation's
  ends differ. Whatever writes a store calls it before recording the hash.
- `insert-rows.ts` — `insertInto(db, table)`, a typed insert, for whatever
  writes a store.
- `store-fixture.ts` — a published store from typed rows, for tests.
- `store.test.ts` — all of it, over fixture stores.

## Opening a published store

`openCatalogue` reads the one `meta` row and throws `StoreRefusedError` when
the file has none or its version is one this reader does not open
([Versioning](../schema/README.md#versioning)). `contentHash` is the hash
that row records, the store's identity; opening never recomputes it, and a
caller expecting a particular store compares it itself.

- `object(sid)` — the object with its identifiers and every relation it is
  either end of, a pair's with its orbit. Only the `shipped` state carries
  `detail`, a star's with the velocity it shares. A shipped object with no
  detail row throws: the reader returns no partial view.
- `objectsNamed(namespace, value)` — every object carrying a designation,
  since two can.
- `scan(table)` — a whole published table, streamed. A kind's table is named
  after it, so an exporter reads its kind this way.

Both lookups read an index (a test holds the query plans to it).

## The canonical dump

One line naming each table and its columns, then one line per row in
primary-key order, cells separated by tabs. `meta` is left out. A cell is
`-` for NULL, else its type's letter and its value: `i` an integer, `r` a
real in its shortest exact decimal, `t` a text as a JSON string, `d` a date.
Tables and columns go in name order, so the hash depends on the data and on
no index, page size, SQLite version or declaration order.

`pnpm run identity:snapshot` / `identity:diff` compare a store by this hash
([Proving a restructuring byte-identical](/scripts/util/README.md#proving-a-restructuring-byte-identical)).
