# Catalogue store — format and physical layout

The on-disk format of both store artefacts, the build-store parts and the
published store, and the measurements that chose it. What any format must
provide is the architecture's
([What the format provides](../architecture/README.md#what-the-format-provides));
this folder says which one does.

## The format

**SQLite, through Node's built-in `node:sqlite`, one file per store.** The
pinned Node (`.nvmrc`, 26.13.0) exports `Database` beside `DatabaseSync`,
its documentation-deprecated alias (DEP0210, v26.11.0), and bundles SQLite
3.54.0 (`process.versions.sqlite`). The module is stability 1.2, release
candidate, since v25.7.0, and unflagged since v23.4.0 (the v26.13.0 API
docs). It needs no dependency and no native addon built per Node major,
which `better-sqlite3` does; both drive the same SQLite library, so the file
format is the library's, not the binding's.

### Physical layout

Every table is `STRICT`: a value of the wrong type is refused by SQLite,
not by a convention in the writer.

| Table | Primary key | Holds |
| --- | --- | --- |
| `key` | `id`, plus a unique index on `text` | every `SourceRowRef` the store cites, as its text form; its source is the text before the first `:` |
| `code` | `id`, unique `name` | each reason code, its stage and its role |
| `namespace` | `id`, unique `name` | each identifier namespace |
| `lineage_<stage>`, `WITHOUT ROWID` | `(key_id, seq)` | one row per lineage row: `code_id`, then one column per declared param |
| `evidence_<stage>`, `WITHOUT ROWID` | `(key_id, seq, ord)` | one row per reference a lineage row cites |
| `identity`, `WITHOUT ROWID` | `(key_id, file)` | each identity file's row |
| `identifier`, `WITHOUT ROWID` | `(value, namespace_id, key_id)`, plus an index on `key_id` | every designation |
| `sid`, `WITHOUT ROWID` | `(sid, key_id)`, plus an index on `key_id` | each record's SID |

- **Lineage rows clustered by record**: `seq` is the row's place among its
  key's rows in lineage order (role, code, params, evidence). A trace by key
  is one range read per stage; no second index is kept beside the table.
- **Ids by rank**: a key's id is its rank in the UTF-8 byte order of its
  text (`sortUtf8`'s order,
  [Row contract](/scripts/catalog/lineage/README.md#row-contract)); a code's
  and a namespace's are their ranks by name. A stage table read in
  primary-key order is then in lineage order, and two stores diff by a merge
  over both, as two stage files do today. The ids differ between two builds
  that hold different keys, so the diff compares key text, never ids.
- **Ranks assigned at close**: a rank is known only once every key is, so
  the writer stages rows with ids in arrival order and, at close, renumbers
  in SQL and writes each final table in primary-key order. The staging file
  is deleted.
- **Params as declared columns**
  ([Declared params](/scripts/catalog/lineage/reason-codes/README.md#declared-params)):
  a decimal as an integer scaled by its places, so the stored value is exact
  and its text is rebuilt from the declaration; an enum as its index in the
  declared value list, which the declaration owns and the store does not
  copy; text as text; an absent optional param as NULL.
- **Written to a temporary name and renamed into place**, with the journal
  off (`journal_mode=OFF`), `synchronous=OFF` and one transaction per
  stage; the closed file is fsynced before the rename, so a store at its
  final name is complete after a power loss as well as a crash.

### Bytes and the stamp

The same inputs write the same file bytes on one toolchain: two writes of
the full store under Node 26.13.0 hash the same. A step's stamp therefore
hashes the file. The header records the version of the SQLite library that
last wrote it (bytes 96–99 of the file, 3054000 for SQLite 3.54.0), so a
Node upgrade that moves the bundled SQLite moves every store's bytes with no
data change: the step is stale and rebuilds, which is what a toolchain
change should do. The content hash in `meta` is the canonical dump's and
does not move.

## Measurements

Main's build at `db3ab420c`: 14,732,921 lineage rows over 4,456,085
distinct keys, 182 MiB as `build/lineage/*.tsv.gz` (360 MB plain for
placement alone). Apple M6, 32 GiB, 2026-12-13. SQLite: Node 26.13.0
(SQLite 3.54.0), the layout above, every figure from one store. DuckDB
2.0.1, Parquet and the TSV block index: Node 26.7.0. Params' types were
inferred from their values for every stage but size, the only stage whose
params were declared; the declarations the other stages gain may move a
column's size, not the verdicts.

The probes ran outside the repository: each wrote every lineage file, every
identity file and `allocation.sids` into one normalised store, then sampled
1,000 SIDs and 1,000 identifiers (200 of each for DuckDB, 50 SIDs for
Parquet) and traced each through every stage, evidence included. The diff
baseline is the same store with `p_av` moved on every brightness-colour row
of an even key id: 482,467 rows and 964,934 changed lines in SQLite's store,
482,490 and 964,980 in DuckDB's, whose ids are numbered differently — the
scale of the 464,466 changed keys the run-to-run diff has seen
([Run-to-run diff](/scripts/catalog/lineage/README.md#run-to-run-diff)).

| | TSV.gz + block index | SQLite | DuckDB | Parquet |
| --- | --- | --- | --- | --- |
| Size | 216 MiB, 56 files (28 blocked files, 28 indexes) | 927 MiB | 203 MiB; 735 MiB with indexes | 175 MiB, 29 files |
| Write, wall | 10 s, from the TSV | 79 s: 42 s staging rows, 36 s renumbering and writing the final tables | 73 s | 3 s, from DuckDB |
| Peak memory writing | — | 37 MiB V8 heap, 152 MiB resident | — | — |
| Trace by SID, median / p95 | 1.4 / 2.1 ms, after a 3.3 s index load per process | 0.24 / 0.36 ms | 12.9 / 14.6 ms | 93 / 97 ms |
| Trace by identifier, median / p95 | 1.5 / 3.4 ms, after the same load | 0.26 / 0.57 ms | 13.1 / 26.3 ms | — |
| Diff against the baseline | 10.7 s, today's merge-join summed over the build log's stage diffs, against an unchanged baseline and without membership's and classic-ids' | 31.6 s by merge; 24.3 s without membership's and classic-ids' | 8.9 s by `EXCEPT ALL` | — |
| Same bytes twice | yes | yes | **no**: ~100 header bytes differ every write, one thread or eight | yes, one DuckDB version |
| Bytes move with the library alone | zlib's level-1 output | yes: the header records the library version at bytes 96–99; other bytes may move too | yes: version string in the header | yes: `created_by` names the DuckDB build |

`pnpm run trace Algol` takes 21.7 s on the same build; every store answers
in milliseconds once open.

### Disk per worktree

A checkout holds two stores — the current and `lineage.previous` — so
SQLite costs about 1.8 GiB per worktree against 364 MiB today. Of SQLite's
927 MiB (`dbstat`): the key table 151 MiB and its text index 168 MiB, the
stage tables 380 MiB (membership's 101, placement's 79, brightness-colour's
65), their evidence 85 MiB, `identifier` 42 MiB and its key index 37 MiB,
`identity` 40 MiB, `sid` and its index 24 MiB. A key's text is a third of
the file, held twice: once in its row, once in the index that finds it. No
disk budget is set; this is the price of a store that answers by key in
under a millisecond.

### Heap inside the build

`build:catalog` was run under Node 26.13.0 with a writer in this layout
beside every catalogue stage: each stage's lines staged through prepared
statements, one transaction per stage, as the stage handed them on, and the
store renumbered and written at the end of the step, inside the capped
process. Its smallest completing `--max-old-space-size` was bisected with
and without the writer, to 33 MiB
([Measured need](/scripts/util/heap-budget/README.md#measured-need)): both
complete at 2,859 MiB and run out at 2,826 MiB. The writer adds less V8 heap
than that resolution; SQLite's pages, the renumbering included, live
outside it. At 2,859 MiB the writer added 97 s of wall time (155 s to
252 s), 37 s of it the close.

The stages hand their lines on today only once they hold them all, so the
writer read lines the build already held. Staging a row as the walk
produces it holds nothing more in the V8 heap, so a stage that writes its
rows into its part needs no `LineSpill`
([Holding lines](/scripts/catalog/lineage/storage/README.md#holding-lines)):
the spill exists only to keep a stage's lines while another's are held. It
retires once that stage's counts, invariants, ledger views and diff read
the part rather than the lines.

## Verdicts

Ranked by what each enforces, convention last, against the architecture's
five requirements.

- **SQLite — chosen.** `STRICT` tables, `NOT NULL`, `CHECK` and foreign
  keys enforce types and the `objects` union in the file itself; a trace by
  SID or identifier is an index read; one file per store, written and
  renamed; the same bytes from the same inputs; tables created from DDL
  generated from the declarations; a diff by ordered merge over an attached
  baseline. Its costs: five times today's disk, a diff about 2.3 times
  today's merge-join like for like (24.3 s against 10.7 s, while carrying
  965k changed lines), and about 97 s added to `build:catalog`.
- **DuckDB — rejected.** Its file bytes differ on every write, so a stamp
  cannot hash them: the requirement the architecture names for the step
  stamp fails. A trace takes 13 ms, over the epic's 10 ms; it is an
  analytics engine and its strength, a whole-store diff in 9 s, is the
  operation done least. It adds a native dependency.
- **Parquet — rejected.** One file per table, so a store is not one file
  written and renamed into place; no index, so a trace prunes row groups but
  still reads them (93 ms through DuckDB); no constraint beyond a column's
  type. It is the smallest, which is the one thing the requirements do not
  ask for.
- **TSV.gz with a block index — rejected.** Nothing but convention enforces
  a column's type or a row's shape; a store is 56 files; every process loads
  its indexes before its first lookup (3.3 s); a table is not created from a
  declaration. It is today's format with an index, cheapest to adopt and
  weakest in what it checks.
