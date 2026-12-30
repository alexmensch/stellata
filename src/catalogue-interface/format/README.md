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
format is the library's, not the binding's. `@types/node` 26.6 declares
`DatabaseSync` alone, so the code imports that name.

### Physical layout

Every table is `STRICT`: a value of the wrong type is refused by SQLite,
not by a convention in the writer.

| Table | Primary key | Holds |
| --- | --- | --- |
| `source` | `id`, unique `name` | each source a key cites (`gaia-dr3`, `iv25`, `wds`, …) |
| `key` | `id`, plus a unique index on `(source_id, local)` | every `SourceRowRef` the store cites, split at its first `:` |
| `code` | `id`, unique `name` | each reason code, its stage and its role |
| `namespace` | `id`, unique `name` | each identifier namespace |
| `lineage_<stage>`, `WITHOUT ROWID` | `(key_id, seq)` | one row per lineage row: its `code_id` |
| `params_<code>`, `WITHOUT ROWID` | `(key_id, seq)` | one row per lineage row of a code that declares params: one column per declared param |
| `evidence_<stage>`, `WITHOUT ROWID` | `(key_id, seq, ord)` | one row per reference a lineage row cites |
| `identity`, `WITHOUT ROWID` | `(key_id, file)` | each identity file's row |
| `identifier`, `WITHOUT ROWID` | `(value, namespace_id, key_id)`, plus an index on `key_id` | every designation |
| `sid`, `WITHOUT ROWID` | `(sid, key_id)`, plus an index on `key_id` | each record's SID |

- **A key is stored once, split.** `local` is the text after the first `:`,
  held as an integer when it is canonical decimal digits (no sign, no
  leading zero) within a signed 64-bit integer, and as text otherwise, so
  `gaia-dr3:4998040286871047680` is a source id and one integer and
  `iv25:1-1015-1` keeps its text; `CHECK (typeof(local) IN ('integer',
  'text'))` admits nothing else, and the key's text is rebuilt exactly. The
  unique index is both the text → id lookup and SQLite's own refusal of a
  duplicate key.
- **Params by code**: a stage table carries no param column. Each code that
  declares params
  ([Declared params](/scripts/catalog/lineage/reason-codes/README.md#declared-params))
  has its own table, generated from that declaration, so a row stores only
  its own code's params and no column of another code's. A decimal is an
  integer scaled by its places, so the stored value is exact and its text is
  rebuilt from the declaration; an enum is its index in the declared value
  list, which the declaration owns and the store does not copy; text is
  text; an absent optional param is NULL. A code that declares no params
  has no table.
- **Lineage rows clustered by record**: `seq` is the row's place among its
  key's rows in lineage order (role, code, params, evidence). A trace by key
  is one range read per stage plus one point read per row of a code with
  params; no second index is kept beside any table.
- **Ids by rank**: a key's id is its rank in the UTF-8 byte order of its
  text (`sortUtf8`'s order,
  [Row contract](/scripts/catalog/lineage/README.md#row-contract)), whatever
  its stored split; a source's, a code's and a namespace's are their ranks by
  name. A stage table read in primary-key order is then in lineage order,
  and two stores diff by a merge over both, as two stage files do today. The
  ids differ between two builds that hold different keys, so the diff
  compares key text, never ids.
- **Ranks assigned at close**: a rank is known only once every key is, so
  the writer stages rows with ids in arrival order and, at close, renumbers
  in SQL and writes each final table in primary-key order. The staging file
  is deleted.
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

Main's build at `4168c98b`: 14,732,921 lineage rows over 4,456,085
distinct keys (109 MiB of key text), 182 MiB as `build/lineage/*.tsv.gz`,
20 stages, 443 codes of which 323 carry params. SQLite: Node 26.13.0
(SQLite 3.54.0), on an Apple M6 (32 GiB) and on CI's `ubuntu-latest`
runner (4 cores, 16 GiB), 2026-12-13; the runner's write, trace and cache
figures come from main's saved build after `667c78d9`, whose lineage
differs from `4168c98b`'s by one pull request's rows. A runner's timings
move between runs (one probe's identical staging phase took 126 s in one
run and 185 s in another), so each is stated with the runs it rests on.
DuckDB 2.0.1, Parquet and the TSV
block index: Node 26.7.0, the same M6, on the same row count. Params' types
were inferred from their values for every stage but size, the only stage
whose params were declared; a declaration that differs may move a column's
size, not the verdicts.

The probes ran outside the repository: each wrote every lineage file, every
identity file and `allocation.sids` into one normalised store, then sampled
1,000 SIDs, 1,000 identifiers and 1,000 keys (200 of each for DuckDB, 50
SIDs for Parquet) and traced each through every stage, evidence included.
The diff baseline is the same store with `av` moved on every
brightness-colour row of an even key id: 482,467 rows and 964,934 changed
lines in SQLite's store, 482,490 and 964,980 in DuckDB's, whose ids are
numbered differently — the scale of the 464,466 changed keys the
run-to-run diff has seen
([Run-to-run diff](/scripts/catalog/lineage/README.md#run-to-run-diff)).

| | TSV.gz + block index | SQLite | DuckDB | Parquet |
| --- | --- | --- | --- | --- |
| Size | 216 MiB, 56 files (28 blocked files, 28 indexes) | 610 MiB | 203 MiB; 735 MiB with indexes | 175 MiB, 29 files |
| Compressed as the CI cache stores it | — | 202 MiB | — | — |
| Write, wall | 10 s, from the TSV | 73 s on the idle M6 (118 s with other builds running); 141.1 s and 141.6 s, two runs on the runner | 73 s | 3 s, from DuckDB |
| Peak memory writing | — | V8 heap within a 64 MiB cap; 712–736 MiB resident on the runner | — | — |
| Trace by SID, median / p95 | 1.4 / 2.1 ms, after a 3.3 s index load per process | 0.24 / 0.28 ms; 0.32 / 0.37 ms on the runner | 12.9 / 14.6 ms | 93 / 97 ms |
| Trace by identifier, median / p95 | 1.5 / 3.4 ms, after the same load | 0.25 / 0.53 ms; 0.33 / 0.69 ms on the runner | 13.1 / 26.3 ms | — |
| Trace by key, median / p95 | — | 0.17 / 0.26 ms; 0.24 / 0.35 ms on the runner | — | — |
| Diff against the baseline | 10.7 s, today's merge-join summed over the build log's stage diffs, against an unchanged baseline and without membership's and classic-ids' | 29.5 s by merge, every stage and params table; 24.6 s without membership's and classic-ids' | 8.9 s by `EXCEPT ALL` | — |
| Same bytes twice | yes | yes | **no**: ~100 header bytes differ every write, one thread or eight | yes, one DuckDB version |
| Bytes move with the library alone | zlib's level-1 output | yes: the header records the library version at bytes 96–99; other bytes may move too | yes: version string in the header | yes: `created_by` names the DuckDB build |

`pnpm run trace Algol` takes 21.7 s on the same build; every store answers
in milliseconds once open.

### The layout, measured

Each step from the first layout, which held a key's text in its row and
again in its unique index and gave each stage table every param column its
codes use. Every row is ranked by key text, as above, and measured on the
M6:

| Layout | Size | Compressed | Key table and its index |
| --- | --- | --- | --- |
| Key text, params in the stage tables | 825 MiB | 228.8 MiB | 299 MiB |
| Split keys, params in the stage tables | 688 MiB | 204.1 MiB | 162 MiB |
| **Split keys, params by code** (the layout above) | **610 MiB** | **202.4 MiB** | 162 MiB |
| Split keys, params by code, no key index | 530 MiB | 168.1 MiB | 82 MiB |

- **Splitting keys** halves the key table and its index: the source name is
  most of a key's text (`gaia-dr3-astrometry:` is 20 bytes) and a Gaia id
  is one 8-byte integer, not 19 characters.
- **Params by code** removes a NULL for every other code's param from every
  row: SQLite records each column's type in the row's header, NULL included,
  so membership's 42 param columns cost about 40 bytes on each of its
  1,656,987 rows. It saves 78 MiB but only 1.7 MiB compressed, since runs
  of NULL compress away, and makes the diff read 29.5 s rather than 53 s.
- **No key index** saves 80 MiB, 34 MiB compressed, but leaves a duplicate
  key to the writer's convention, and finds a key by binary search over ids
  that only rank order keeps sorted: it is not taken.

Of the chosen layout's 610 MiB (`dbstat`): the stage tables 167 MiB
(placement's 46, brightness-colour's 44), the params tables 82 MiB, the
evidence tables 74 MiB, the key table and its index 162 MiB, `identifier`
and its key index 75 MiB, `identity` 28 MiB, `sid` and its index 23 MiB.

### CI cache

`test.yml`'s data build cache saves a whole build per entry
([The data build cache](/scripts/ci/README.md#the-data-build-cache)), and
GitHub evicts the least recently used entries past the repository's 10 GB.
Measured on the runner from main's saved build, compressed as
`actions/cache` does (`zstd -T0 --long=30`, which reproduces today's
entry at 421.0 MiB, the size GitHub reports):

| Entry | Size | With the published store's upper bound |
| --- | --- | --- |
| Today | 421 MiB | — |
| With the build store beside today's lineage files (the shadow build) | 624 MiB | 877 MiB |
| With the build store in place of them (after the switchover) | 467 MiB | 721 MiB |

The published store is not built yet. Its upper bound fills every declared
column of the star table with random values, over these counts:

- stars: the `star` rows of `data/sid/ledger.tsv` (the
  [published schema](../schema/README.md#detail-tables--one-per-kind)'s
  count);
- objects: 987,600, every row of `data/sid/ledger*.tsv`;
- designations: 1,535,305, the build store's `identifier` rows;
- relations: 158,415, the pairs stage's distinct keys, each taken as a
  relation.

The star table's 24 float64 columns hold random doubles and its 23 others
small integers, none NULL; `objects` and `relations` have every column
filled, `identifiers` and `relations` their indexes. It is 390 MiB, 253 MiB
compressed; real values, with their NULLs and repeats, compress further. CI keeps only
main's newest saved build (stellata-hhaw.62.44), so the larger entries fit
under the limit; no per-entry budget is set.

### Disk per worktree

A checkout holds two build stores — the current and `lineage.previous` —
about 1.2 GiB against 364 MiB today, plus the published store. No disk
budget is set.

### Heap inside the build

`build:catalog` was run under Node 26.13.0 with a writer in the first
layout beside every catalogue stage: each stage's lines staged through
prepared statements, one transaction per stage, as the stage handed them
on, and the store renumbered and written at the end of the step, inside the
capped process. Its smallest completing `--max-old-space-size` was bisected
with and without the writer, to 33 MiB
([Measured need](/scripts/util/heap-budget/README.md#measured-need)): both
complete at 2,859 MiB and run out at 2,826 MiB. The writer adds less V8 heap
than that resolution; SQLite's pages, the renumbering included, live
outside it. At 2,859 MiB the writer added 97 s of wall time (155 s to
252 s), 37 s of it the close.

The chosen layout adds one piece of per-key work, splitting each key, and
it runs in SQL at the close, as part of the renumber, so it adds no V8 heap
either: the probe that writes the whole store in this layout completes with
its V8 heap capped at 64 MiB (`--max-old-space-size=64`), on the M6 and on
the runner. Its peak resident memory on the runner is 712–736 MiB, SQLite's
page caches and the renumber's sorts, outside the heap the CI budget caps.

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

- **SQLite — chosen.** `STRICT` tables, `NOT NULL`, `CHECK`, unique keys
  and foreign keys enforce types, keys and the `objects` union in the file
  itself; a trace by SID, identifier or key is an index read; one file per
  store, written and renamed; the same bytes from the same inputs; tables
  created from DDL generated from the declarations; a diff by ordered merge
  over an attached baseline. Its costs: about 3.4 times today's disk, a
  cache entry 46 MiB larger after the switchover for the build store and
  up to 300 MiB with the published store's upper bound, a diff about 2.3 times
  today's merge-join like for like (24.6 s against 10.7 s, while carrying
  965k changed lines), and the write: 141 s on the runner for the whole store, where a
  writer in the first layout added 97 s to `build:catalog` on the M6.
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
