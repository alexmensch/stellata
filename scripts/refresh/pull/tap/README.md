# The TAP backend

- `tap-pure.ts` (+ test) — the three archives and their mirrors, the TAP sync
  query and the ASU URL, the reply's classification, `csvText`, `tapClient`,
  `SIMBAD_OID_BATCH_SIZE`, the integer oids one SIMBAD `IN (…)` batch may
  carry, and `GAIA_SLICE_ROWS`, the rows one sliced Gaia query holds.
- `unverified-mirrors.test.ts` — no committed `data/stamps/` record answered by
  a mirror that is not `verified`.
- `refused-mirrors.ts` (+ test) — whether a refused mirror's copy has caught up
  with the committed data ([SIMBAD's three services](#simbads-three-services)).

**One request shape for every TAP service; the URL and the table names
differ per mirror.** `POST <mirror>/sync` with `REQUEST=doQuery`, `LANG=ADQL`,
`FORMAT=<the archive's format>`, and `MAXREC = limit + 1`. An archive (`GAIA`,
`VIZIER`, `SIMBAD`) is its mirrors in fallback order, the format its TAP
mirrors answer in (`csv`, or `fits` where a text reply would round a stored
double: [FITS replies](../fits/README.md#fits-replies)), its retry delays, those for a full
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
[The deep population](../../magnitude/README.md#the-deep-population--a-bounded-leg-plus-a-request-leg).

**An ASU mirror is VizieR's own interface, for a mirror that serves no TAP.**
A mirror's `protocol` is `tap` or `asu`. An ASU mirror is asked each query
twice, `GET <mirror>/asu-tsv?…` and `GET <mirror>/asu-binfits?…`, with
`-source=<table>&-out=<columns>&<constraints>&-out.max=<limit + 1>` from the
query's ASU form (`AsuQuery`: each archive column under the name it answers
as, and `column=value` constraints). `joinAsu` takes the float columns from
the FITS, at their declared precision ([FITS replies](../fits/README.md#fits-replies)), and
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
[How often a service is asked](../retry/README.md) says, then the
next mirror): a 5xx, a 429, a 4xx with no such message, a network failure, a
2xx in another format than asked, a FITS reply cut short. Only the parsed
message is matched for a query fault: a proxy's HTML page saying "not found" is
about the service and must still fall back. An HTML page is reported by its
text.

**The answering mirror moves to the front**, so a mirror that is down costs
its retries once per run, and each answer is reported through
`../../../util/answered-by.ts`, which `record.ts` copies into the record's
`answeredBy`. `services`, the declared mirror list, is what a pull's
describe states. A pull's last line says the same in the archive's terms
(`answeredLine`): `answered by CDS`, `CDS unreachable, answered by CfA
mirror`, both when the answers were split, or that every reply replayed
from a seeded checkpoint.

## SIMBAD's three services

**SIMBAD has three services: `SIMBAD-CDS`, the main one, then two mirrors,
`SIMBAD-Harvard` and `SIMBAD-IDIA` in South Africa.** Their URLs are in
`SIMBAD` in `tap-pure.ts`. CDS's home page, https://simbad.u-strasbg.fr, is
the status page: it answers while the TAP service does not, carries any
outage notice and links both mirrors. **SIMBAD is down when repeated queries
each end in a transient error from every mirror asked**: all three for an
ad-hoc probe, SIMBAD-CDS and SIMBAD-Harvard for a pull, which never asks a
refused one. `tapClient(SIMBAD, …)` asks each in turn, so one such error shows
only that this query was not served: a busy mirror answers some queries and
refuses others (Harvard answered 1 of 14 on 2026-12-25).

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
logs the answer: one one-row query, about 4 s, for the highest object number
(`oid`) the copy holds and the date of its newest record. It compares the
number with the highest in the committed SIMBAD tables, read from the tables
themselves. A lower one is an older copy. **One that has reached it is only
worth checking**: a number dates an object's creation, not its last edit. What
then decides is the comparison above, made again: the papers the committed rows
cite are in its `ref` table, and rows pulled from it match the committed ones or
are newer. Only then does its standing become `'verified'`.
By hand:

```bash
curl -s https://simbad.idia.ac.za/simbad/sim-tap/sync -d REQUEST=doQuery -d LANG=ADQL -d FORMAT=csv \
  --data-urlencode 'QUERY=SELECT MAX(oid) AS newest_oid, MAX(update_date) AS newest_date FROM basic'
```

## Verifying a mirror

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
files](../../vizier/README.md#each-mirror-against-the-committed-files)). Each
mirror's `standing` is the gate: `unverified-mirrors.test.ts` fails on any
committed `data/stamps/` record whose `answeredBy` names a mirror not `verified`,
a Python pull's included. So the PR that first reaches a CDS one cannot land
until it runs that mirror's live checks (stellata-hhaw.45.29.9), records its
limit here, fixes whatever the checks find and sets it `verified`. The two CDS
mirrors are separate hosts and may return apart, so each passes on its own.
