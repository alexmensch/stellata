# Pull — the TypeScript refresh runtime

What a TypeScript pull does when it runs: one backend for Gaia, VizieR and
SIMBAD, over TAP and, for VizieR's mirrors after CDS, ASU. A pull is a `pull` step on the step table
([Step kinds](../../pipeline/README.md#step-kinds)); the runner never runs it,
`record.ts` does, and its committed record is `data/stamps/<step>.json`.

## Files

- `tap/` — the backend: the archives and their mirrors, a query's reply, which
  mirror may answer a pull. Own README.
- `columns-pure.ts` (+ test) — a table's `Column` list and everything derived
  from it: the projection, the reply's schema check, the TSV.
- `gates-pure.ts` (+ test) — the row band, spot rows and coverage, each an
  `emitArtifacts` check.
- `slices-pure.ts` (+ test) — the sliced scope's key ranges: their ADQL
  conditions, per-slice counts, and cutting edges from a table.
- `fits/` — a FITS reply read as text cells. Own README.
- `retry/` — how a request fails and how often a service is asked. Own README.
- `incremental.ts` — an incremental pull's `ask`; `held-pure.ts` (+ test), the
  rows and asked ids its last run left, written and read back ([Asking only for new ids](#asking-only-for-new-ids)).
- `checkpoint.ts` — the resume cache.
- `recorded-reply.ts` — for a pull's own tests: a reply recorded from the
  archive, CSV lines or an ASU mirror's TSV and FITS pair read through
  `tapClient` (`RecordedAsu`), replayed into a committed table's lines, the committed
  table's rows, and its slices measured against `sliceRows`; `QUIET_DEPS`, a
  test's client deps besides its transport.
- `pull.ts` (+ test, the faked-transport acceptance cases) — the `Pull` and
  `PhasedPull` types, `describePull` / `describePhasedPull`, `runPull` /
  `runPhasedPull`, and `LIVE`, the network transport.

## A pull

```ts
export const pull: Pull<'xmatch'> = { archive: GAIA, outputs: XMATCH_OUTPUTS, release: GAIA_DR3_RELEASE, tables: { xmatch: {…} } };
export const describe = () => describePull(pull);
export const main = () => runPull(pull);
```

A `Pull` is an archive, the step's `declareOutputs` constant, and one
`PullTable` per declared output: `from`, optional `where` and `orderBy`, its
columns, its sort key, a scope, and its gates. **A table without a row band,
at least one spot row, or a sort key does not compile.**

**The sort key is the written order.** An archive's row order is not stable
across runs and a server `ORDER BY` cannot order across batches, so
`runPull` sorts every row of a table, all batches together, by `sortBy`
before writing: each key a column compared as `integer` (exactly, through
`BigInt`, so a source_id past 2^53 orders right), `decimal` or `text` (code
unit), an empty cell first (`sortRows`, by `rowOrder`). A re-pull of unchanged data writes
the same bytes. `orderBy` is only for a query that needs a server order, such
as one under `TOP`. Scopes:

- `whole-table` — one query, limit `band.max × LIMIT_HEADROOM`, within
  [How big a table may be](#how-big-a-table-may-be).
- `request` — the ids (ADQL literals, answering in `idColumn`) ANDed onto `where` as
  `<key> IN (…)`, `batchSize` per query, limit
  `batchSize × rowsPerId × LIMIT_HEADROOM`; optional coverage over the ids.
- `sliced` — a whole table too big for one mirror's reply, one query per
  key range ([Sliced scope](#sliced-scope)), limit `sliceRows × LIMIT_HEADROOM`,
  within the same bound.

`LIMIT_HEADROOM` (2) leaves room for a moved table to reach the band gate,
which reports its count, rather than the overflow, which cannot.

`describePull` states, per table, everything besides the data that decides
its bytes — its query with the request ids left as `{request}`, its
column formats and its sort key, and each mirror's query where it names a
table differently: what the record's query hash covers
([Freshness](../../pipeline/README.md#freshness--one-mechanism)), so a changed
column, `WHERE`, rounding, order or mirror's table name stales the pull and a
changed id list does not, except through the pull's inputs. Beside the query
it states the mirror list, which stales the pull only by losing a mirror that
answered it, and the release.

`runPull` queries every table, gates every one, then makes one
`emitArtifacts` emission of all its outputs: a failed gate, query or schema
check anywhere leaves every prior output byte-identical.

### A phased pull

A `PhasedPull` is for a pull whose later queries take their ids from earlier
answers, as every manifest-keyed SIMBAD pull does (identifier → oid, then
oid → columns). It declares its `phases` (a `Phase` is a table's query without
its ids: whole-table with the most rows it may return, sliced as a static
table is plus that same `maxRows`, or request-scoped by key, batch size and rows per id), its written `tables` (columns, sort key,
band, spot rows), optionally the `request` it derives and the files it comes
off and the `parameters` that decide its bytes besides its queries (a seed,
a draw's targets), and a `run(ask)` that composes the rows. `ask(phase, ids)` is the same
batched, checkpointed, header-checked query a static table gets, and it
**refuses a phase the pull does not declare**, so `describePhasedPull`, which
states every phase's template, each table's formats and order, the
parameters and the request, covers every query the run can send. `runPhasedPull` gates and emits
as `runPull` does, plus whatever checks `run` returns; `runPull` is a phased
pull of one phase per table.

### A batch that times out

How long a service takes over an `IN (…)` list can depend on the ids in it, so
a batch of any size can pass the service's own time limit on every try. A batch
of more than one id that a mirror answers 504, and no other mirror answers, is
asked as its two halves, each split again if it times out. It is not retried
whole first: its halves are the retry. A single id that times out is retried
as any query is, and ends the pull. Each half is checkpointed under its own
text; the whole batch is not, so a re-run asks it once more before its halves
replay.

### How big a table may be

`runPull` holds every row of a table at once — its parsed cells, their sorted
copy and the TSV written from them — and for a whole-table table the reply
text too. A whole-table or sliced phase states `maxRows`, the most rows it may
hold over all its queries (a static table's is its band's `max`), and `ask`
refuses it, naming the count, once its rows pass that. So it holds at most
`min(query count × limit, maxRows + limit)` rows, and `runPull` refuses,
before any query, one whose held rows × column count could exceed
`MAX_TABLE_CELLS` (60,000,000). A request-scoped table is not bounded this
way. The cap is per phase, but `runPhasedPull` holds every table's rows and
TSV until the one emission, so a pull's tables share one heap budget: a pull
with two large phases sums their cells against it.
Measured 2026-11-14 under Node 26: each committed table cut into its slices
on disk, each cell widened to the archive's own text (a DOUBLE to 16–17
significant digits, a REAL to its shortest float32 digits — the recorded
replies run about 1.4× the committed row), every slice's reply read from
disk only when `runPull` asked it, nothing else held. The figure is the
smallest `--max-old-space-size` the replay completes in, bisected to about
20 MiB; "half" keeps every other row of each slice:

| Table | Columns | Cells (full / half) | Completes at, full | Half | Per cell | Fixed |
|---|---|---|---|---|---|---|
| magnitude | 19 | 23.7 M / 11.8 M | 1,313 MiB | 635 MiB | 60 B | ~0 |
| tyc-xmatch | 5 | 12.6 M / 6.3 M | 762 MiB | 406 MiB | 59 B | ~50 MiB |

At 60 bytes per cell the 3,481 MiB budget (0.85 of the runner's 4,096 MiB,
[CI heap budget](../../util/heap-budget/README.md)) holds about 60.8 M cells,
tyc's line about 60.7 M, so the cap is **60 M**.
Bounds today: magnitude 30.4 M ((1,273,000 + 48,000) × 23), tyc-xmatch
12.9 M ((2,530,000 + 48,000) × 5). A table with wider text cells costs more
per cell, so a pull near the cap is re-measured, not assumed.

### Sliced scope

A table no list of ids scopes, cut into half-open ranges of a `key` between
committed `edges`, open at both ends (`key < e0`, `e0 ≤ key < e1`, …, `key ≥
eN`), so every non-null key falls in exactly one slice and no row is asked for
twice. The edges are part of the description: a re-cut stales the pull, and
its next run asks the new ranges.

An integer key's edges are `bigint`s, so a `source_id` past 2^53 is written
exactly; a decimal key's (`phot_g_mean_mag`) are `number`s, written as their
shortest text. The archive compares a decimal edge against the column's own
value, a float32 for a REAL, so a row whose committed six-decimal text equals
an edge may fall on either side of it. That moves a slice's count by the rows
sitting on the edge, never the partition: adjacent conditions share one
literal.

`sliceRows` is the most rows any slice holds, and the edges are
`cutEdges(<the table's keys, ascending>, sliceRows)`, which never splits equal
keys across an edge. A pull's own test counts its committed table into its
slices (`sliceCounts`) and fails, printing the re-cut edges, when one outgrows
`sliceRows`. Whether a mirror can serve a slice is the TAP backend's
per-mirror check below: `sliceRows × LIMIT_HEADROOM + 1` must fit its hard
limit, so a pull sized for ESA's 50,000 keeps `sliceRows` at most 24,999.

## Asking only for new ids

A Gaia data release is fixed, so a row fetched once does not change. A pull
that declares `incremental` asks the archive only for the ids its last run did
not, and writes the bytes a full pull would. Astrometry, GSPC, Apsis and
Bailer-Jones declare it. Only a pull of a `FixedArchive` compiles with it, and
`GAIA` is the one: SIMBAD's content changes under a fixed id.

**The pull's `asked` output lists what the table cannot say itself**: each id
asked that has no row (`none`) and, where the table also holds rows no id asked
for (a deep-population pull's magnitude leg, `selection`), each id that has one
(`row`). Every other row answered an id. So the two files tell an id with no row
from one never asked, and a removed id's row from a selected one. The file
depends on the request and on what the archive answers each phase, never on
which run asked, so a full pull writes the same one, and it is hashed in the
record like any output.

`incrementalAsk` is where the reuse happens: the selection phase answers with
its held rows, and the request phase with the held rows of the ids still requested plus
the archive's for the rest. `run`, the sort and every gate see the whole table
and cannot tell which rows were held. A held cell is the written, rounded text;
writing it again gives the same text, and a spot row's tolerance is no finer than
its column's rounding; `incremental-pulls.test.ts` holds both over the committed
table of every pull that declares an `asked` output, off its
entry's exported `pull`.

**`record.ts` decides whether the last run may be reused** (`reusableServices`,
`../../pipeline/freshness.ts`), and grants it through `../../util/answered-by.ts`.
It does only for a pull whose describe says `incremental` (beside the query, so
no record's hash covers it), and only where the record's query hash, release
and output hashes all still hold, every service it names is still a mirror, and it names one. So a changed
column, `WHERE`, rounding, order, release or table name asks for everything, as
does a script run directly. The pull reports the record's services as it reuses
their rows, so `answeredBy` names every mirror behind the file, held rows
included, and an unverified one stays caught.

- `pnpm run <pull> --force` asks for everything.
- `pnpm run <pull> --reask-empty` keeps every row and asks again only for the
  ids that had none, for a mirror suspected of leaving rows out. A row missing
  from a selection leg is on no list, so only `--force` finds it.

Either flag still replays [the checkpoint](#the-checkpoint) a failed run left.
Delete it first where the mirror is the suspect.

## The checkpoint

Each answered query is cached as CSV (a FITS answer written as the CSV
`readCsv` reads back to the same cells, `csvText`) once it passes the column
check, under
`<first output>.ckpt/`, named by the hash of the query's text as the
answering mirror was sent it ([The TAP backend](tap/README.md#the-tap-backend)) and the
columns read [as stored](fits/README.md#fits-replies), beside the
mirror that answered it; a re-run replays a cached reply (re-checked against
the limit and the columns) and asks only what is missing. **A replay reports
its cached mirror**, so the record's `answeredBy` names who answered whichever
run fetched the rows, and a reply first answered by an unverified mirror stays
caught after a gate-fix re-run. A reply seeded from committed rows records no
mirror; one with no record of its mirror is refused. Keying on the text is what makes **a changed
query never replay an old answer**: a new column, `WHERE`, batch or id hashes
to a new file. The folder is removed only after the outputs commit, so **a
failed gate keeps it**, and the fix re-run costs no network. It is
gitignored (`data/**/*.tsv.ckpt*/`) and deleting it is always safe.

## The TAP backend

`tapClient`, the mirrors each archive is asked through, and how a reply is
classified: [tap/README.md](tap/README.md).

## Columns

A table's `Column` list is the one statement of its schema. Each column's
`name` is the header the archive answers with and the TSV writes; `select`
is its projection when that is not the quoted name (a qualified `t.source_id`,
which still answers as `source_id`, or an aliased expression); `format`
is the one place a pull rounds, and it is data: `{fixed: n}`, Python's
`f"{x:.nf}"` text (`formatFixed`, `../../util/rounding/round-pure.ts`), `{exp: n}`,
Python's `f"{x:.ne}"` (`formatExponent`), or `{repr: true}`, Python's
`repr(x)` (`formatRepr`). `{flag: true}` is a two-valued
column written `0`/`1`: ESA prints a BOOLEAN as `true`/`false` and ARI as
`1`/`0`, and ARI rejects a `CAST`, so the mapping cannot be server-side. It
maps when the reply is checked (`checkedRows`), so gates, sort and TSV all see
`0`/`1` whichever mirror answered, and any third value refuses the reply.
`{digits: n}` is a code of `n` decimal digits, mapped there too to its full
width: ARI writes Bailer-Jones' `00099` flag as `99` (measured 2026-11-18),
and a code longer than `n` or holding a non-digit refuses the reply. A column the
archive stores as a REAL adds `float32: true`: its value is the float32
nearest the reply's text, and Python formatted that value, so `{fixed: 6}` on
the text alone disagrees with it on about 1 cell in 230 (measured on a
24,000-row slice of `tycho2tdsc_merge_best_neighbour`), and a float32 `repr`
is numpy's (shortest float32 digits, positional only from 1e-4 up to 1e6). An unformatted cell
is written as the archive's text, which for a float is Java's (`9.045827E-5`
where Python wrote `9.045827e-05`). Being data, it is part of what
`describePull` states, so a changed rounding stales the pull. So the projection, the schema check and the header order cannot
disagree: a reply whose header is not exactly the declared names, in order,
is refused (`checkedRows`).

**An empty CSV cell is the masked value**, read as `null` and written as an
empty TSV cell; a CSV reply cannot tell an empty string from a null, and
neither can the TSV. `formatTsv` writes LF line endings and a final newline,
and refuses a cell holding a tab or line break: the codec's own layout (`tsvLine`, `tsvText`, `../../util/tsv/`).

## Gates

Every gate is an `emitArtifacts` check, so one that fails refuses the whole
emission before a byte is written, every output of the pull included.

- **Row band** (`bandCheck`), required: inclusive both ends. Outside it, the
  upstream table, the request or the query moved.
- **Spot rows** (`spotRowCheck`), required, at least one: a row keyed by one
  column's text, each pinned cell exact text, `{near, within}` for a number,
  or `null` for empty. A missing row and every drifted cell are reported
  together.
- **Coverage** (`coverageCheck`), request-scoped tables only: the share of
  the request each group and their union reach, counted in distinct values of
  the scope's `idColumn` (an id may answer several rows, as DR2 neighbours
  do), always reported, failing under `floor` when one is set. An empty
  request reports `n/a` and fails any floor
  ([`floorVerdict`](../../util/counts/README.md)).
