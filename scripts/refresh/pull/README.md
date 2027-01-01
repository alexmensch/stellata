# Pull — the TypeScript refresh runtime

What a TypeScript pull does when it runs: one backend for Gaia, VizieR and
SIMBAD, over TAP and, for VizieR's mirrors after CDS, ASU. A pull is a `pull` step on the step table
([Step kinds](../../pipeline/README.md#step-kinds)); the runner never runs it,
`record.ts` does, and its committed record is `data/stamps/<step>.json`.

## Files

- `tap-pure.ts` (+ test) — the backend: the three archives, the TAP sync
  query and the ASU URL, the reply's classification, `csvText`, `tapClient`,
  `SIMBAD_OID_BATCH_SIZE`, the integer oids one SIMBAD `IN (…)` batch may
  carry, and `GAIA_SLICE_ROWS`, the rows one sliced Gaia query holds.
- `unverified-mirrors.test.ts` — no committed `data/stamps/` record answered by
  a mirror that is not `verified`.
- `refused-mirrors.ts` (+ test) — whether a refused mirror's copy has caught up
  with the committed data ([The TAP backend](#the-tap-backend)).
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
answering mirror was sent it ([The TAP backend](#the-tap-backend)) and the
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

**One request shape for every TAP service; the URL and the table names
differ per mirror.** `POST <mirror>/sync` with `REQUEST=doQuery`, `LANG=ADQL`,
`FORMAT=<the archive's format>`, and `MAXREC = limit + 1`. An archive (`GAIA`,
`VIZIER`, `SIMBAD`) is its mirrors in fallback order, the format its TAP
mirrors answer in (`csv`, or `fits` where a text reply would round a stored
double: [FITS replies](fits/README.md#fits-replies)), its retry delays, those for a full
queue where it has them, and how it quotes an
identifier (VizieR double-quotes every one: table ids carry `/`, columns carry
case and parentheses).

**A query is written in the archive's first mirror's table names.** A mirror
hosting a table under another name says so in its `tables` map, and is sent
the query with each such name rewritten wherever it stands whole — as a
table, or qualifying a column (`mirrorAdql`). ARI hosts ESA's
`external.gaiaedr3_distance` as `gaiaedr3_complements.distances`; every other
table a Gaia pull reads is `gaiadr3.*` on both. **ARI serves each release
set at its own address**: DR3 and earlier at `/dr3_tap`, which `GAIA` asks, and
DR4 at `/tap`, whose table list holds none the pulls read (2027-01-01) and
which refuses `gaiadr3.gaia_source` as unknown (2026-12-09). On 2027-01-01 rows
of every Gaia pull's table, 1,000 to 2,000 ids each, answered from `/dr3_tap`
as the committed lines byte for byte. A pull's describe
states each mirror's differing query beside its template (`mirrors`), so a
changed name on either stales the record; the checkpoint keys a reply on the
text its mirror was sent and replays it whichever mirror is up. A renamed copy
is verified to hold the archive's data at the written rounding before its
mapping lands: Bailer-Jones' in
[The deep population](../magnitude/README.md#the-deep-population--a-bounded-leg-plus-a-request-leg).

**An ASU mirror is VizieR's own interface, for a mirror that serves no TAP.**
A mirror's `protocol` is `tap` or `asu`. An ASU mirror is asked each query
twice, `GET <mirror>/asu-tsv?…` and `GET <mirror>/asu-binfits?…`, with
`-source=<table>&-out=<columns>&<constraints>&-out.max=<limit + 1>` from the
query's ASU form (`AsuQuery`: each archive column under the name it answers
as, and `column=value` constraints). `joinAsu` takes the float columns from
the FITS, at their declared precision ([FITS replies](fits/README.md#fits-replies)), and
every other cell from the TSV (`readAsuTsv`), whose blank is the catalogue's
null where both binary writers put a 0 (IV/27A's blank `Fl`, measured
2026-11-15; the catalogue standard makes a null a blank field). A non-float
cell both report with a value must agree, and a float must be null in both
or in neither (the TSV prints it shorter, so its text cannot be compared),
else the pair is refused as not of the same rows; differing row counts are
transient, and so is a TSV with no blank line after its rows, which every whole
reply ends in: a cut inside the last row would otherwise read as that row's
blanks. **A reply of no rows is transient too**, TSV or FITS: a reply cut
before its rows looks the same, and every table and band asked over ASU holds
rows. The FITS is asked for only once the TSV has read whole, so a mirror whose
database is down costs one request a try. Each reply's leading columns must be
the asked ones in order, else it is refused: ASU silently drops a column it
does not know. Its FITS spells a name's parentheses as underscores (`RA(ICRS)`
answers as `RA_ICRS_`; `B-V` keeps its hyphen), and `asuFitsName` matches that.
It appends link columns of its own (`recno`, Hipparcos' `Sn`), which are cut.
An ASU mirror has no `/capabilities` and no hard row limit. A TSV's `#…Error`
comment line is transient when it names an unreachable database (the messages
measured: "not currently reachable", "Postgres connect error"), and refused as
a query fault otherwise. Only a whole-table scope carries an ASU form, and a
pull whose archive has an ASU mirror refuses, before any query, a phase without
one; the form is part of its describe.

**Overflow is refused by row count, never by a status flag.** A CSV reply
carries no `QUERY_STATUS`: truncated at MAXREC it is HTTP 200 with exactly
MAXREC rows and nothing else (measured 2026-11-05 on ESA, ARI and
SIMBAD-Harvard). So a query of limit `n` asks for `n + 1` rows, and a reply
holding more than `n` raises `TapOverflow`, a FITS or ASU reply as a CSV one.
It is permanent: every
mirror truncates the same query the same way, so it neither retries nor falls
back.

That is exact only where the mirror can return `n + 1` rows at all: a mirror
truncates at its own hard output limit whatever MAXREC asks. The client reads
each mirror's hard limit from its `/capabilities` once per run
(`hardRowLimit`; none declared means none) and sends a query only to mirrors
that can hold `n + 1`. When none can, the query is refused as one to batch.

**A mirror's first request of a run is a short one**, so a silent mirror is
found before a query is spent on it: `/capabilities` on a TAP mirror, and on an
ASU mirror, which has none, one row of the query's own table. It has its own 60
s timeout (`PROBE_TIMEOUT_MS`; a query has 300 s) and a timeout is not retried:
a mirror that accepts the connection and never answers costs 60 s, not four
query timeouts. Harvard has taken 34 s to answer a one-row query (2026-12-25),
so the timeout stays well above that. A `/capabilities` reply other than 200 is
about the mirror, never the query, so it is transient on any status, a full
queue waited out as a query's is, and the next mirror is tried. Measured
2026-11-05: ESA 50,000, ARI 10,000,000 (the same at `/dr3_tap`, 2027-01-01),
SIMBAD-Harvard 2,000,000. CfA's ASU states none and returned a 155,282-row
Tycho-2 band whole (2026-11-15).

**The archive's own error message is what classifies a failure.** A failed
query's reply is a VOTable whatever FORMAT asked for, its `QUERY_STATUS` INFO
naming the clause it rejected (`queryStatus`). A message naming a query fault
(unknown column, parse error, …) is `TapRefused` on any status, since a 5xx can
carry one, and so is any other message on a 4xx but 429 (ESA's limit of 50
queued jobs per user, which every pull shares as the user "anonymous").
Everything else is transient (retried as
[How often a service is asked](retry/README.md) says, then the
next mirror): a 5xx, a 429, a 4xx with no such message, a network failure, a
2xx in another format than asked, a FITS reply cut short. Only the parsed
message is matched for a query fault: a proxy's HTML page saying "not found" is
about the service and must still fall back. An HTML page is reported by its
text.

**The answering mirror moves to the front**, so a mirror that is down costs
its retries once per run, and each answer is reported through
`../../util/answered-by.ts`, which `record.ts` copies into the record's
`answeredBy`. `services`, the declared mirror list, is what a pull's
describe states. A pull's last line says the same in the archive's terms
(`answeredLine`): `answered by CDS`, `CDS unreachable, answered by CfA
mirror`, both when the answers were split, or that every reply replayed
from a seeded checkpoint.

**SIMBAD has three services: `SIMBAD-CDS`, the main one, then two mirrors,
`SIMBAD-Harvard` and `SIMBAD-IDIA` in South Africa.** Their URLs are in
`SIMBAD` in `tap-pure.ts`. CDS's home page, https://simbad.u-strasbg.fr, is
the status page: it answers while the TAP service does not, carries any
outage notice and links both mirrors. **SIMBAD is down when repeated queries
each end in a transient error from every mirror asked**: all three for an
ad-hoc probe, SIMBAD-CDS and SIMBAD-Harvard for a pull, which never asks a
refused one. `tapClient(SIMBAD, …)` asks each in turn, so one such error shows only that this query was not served: a
busy mirror answers some queries and refuses others (Harvard answered 1 of 14
on 2026-12-25).

**SIMBAD-IDIA is refused: its copy is about six months older than the one
behind the committed tables**, so a pull it answered would take the catalogue
back. A pull leaves it out of its mirrors and its describe (`pullArchive`), and
asks again for any reply it left in a checkpoint. Measured 2027-01-01:

- `SELECT MAX(update_date) FROM basic` on IDIA answers 2026-04-22. CDS's home
  page says Harvard's copy holds data ingested up to 2026-10-14 and gives no
  date for IDIA's. Harvard did not answer this query (504). It is the service
  named by the four committed SIMBAD records that name one (`answeredBy` in
  `data/stamps/`).
- Two papers the committed tables cite, `2026ApJ..1007...43G` and
  `2026A&A...711A.229C`, are missing from IDIA's `ref` table. The four stars
  typed from them (HD 202206, HD 306234, BD+57 359, LS V +34 12) have an
  older or an unreferenced type there.
- IDIA's highest `oid` is 28408265, and committed tables hold objects numbered
  past it: 193 rows of `simbad_sptype.tsv`, 454 of `simbad_idents.tsv`, and, of
  the three whose records name no service, 32 of `simbad_wds_sptype.tsv`, 32 of
  `simbad_wds_xids.tsv` and 26 of `simbad_sample.tsv`.

Its service works: full pulls of `refresh:simbad-sptype` (966,484 rows) and
`refresh:simbad-idents` (149,419 rows) completed through it on 2026-12-29. Its
live checks pass (2027-01-01): a complete answer, an empty cell read as null,
the overflow at `limit + 1`, an unknown column refused; its `/capabilities`
states a hard limit of 2,000,000 rows.

**A pull that runs out of mirrors asks a refused one how new its copy is**, and
logs whether it has caught up: one one-row query, about 4 s. The query and the
date to reach are the mirror's `standing` in `tap-pure.ts`; a SIMBAD re-pull
that lands moves `mustReach` to the date of the copy that answered, as CDS's
home page gives it. Once it has caught up, its standing becomes `'verified'`.
By hand:

```bash
curl -s https://simbad.idia.ac.za/simbad/sim-tap/sync -d REQUEST=doQuery -d LANG=ADQL -d FORMAT=csv \
  --data-urlencode 'QUERY=SELECT MAX(update_date) AS newest FROM basic'
```

**The two CDS mirrors, `CDS` and `SIMBAD-CDS`, are unmeasured, and the first
PR one of them answers verifies that mirror before it lands.** CDS
Strasbourg was unreachable from 2026-11-05, and Harvard mirrors SIMBAD's TAP
but not VizieR's. So SIMBAD-CDS's CSV dialect (quoting, a BOM, the empty cell),
each CDS mirror's `/capabilities` limit and error body, and whether CDS's TAP
answers `FORMAT=fits` are unmeasured. The `CfA` mirror (VizieR's ASU at Harvard) passed
its checks on 2026-11-15: a complete answer, nulls, the overflow at `limit +
1`, an unknown column refused. `IDIA` and `China-VO` passed the same checks on
2027-01-01, and every VizieR pull was compared from each alone ([Each mirror
against the committed
files](../vizier/README.md#each-mirror-against-the-committed-files)). Each
mirror's `standing` is the gate: `unverified-mirrors.test.ts` fails on any
committed `data/stamps/` record whose `answeredBy` names a mirror not `verified`,
a Python pull's included. So the PR that first reaches a CDS one cannot land
until it runs that mirror's live checks (stellata-hhaw.45.29.9), records its
limit here, fixes whatever the checks find and sets it `verified`. The two CDS
mirrors are separate hosts and may return apart, so each passes on its own.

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
