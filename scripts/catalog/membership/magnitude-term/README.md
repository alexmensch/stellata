# The magnitude term — `MAGNITUDE PULL(V ≤ floor)`

The second term of `membership(floor) = THE PRIMARIES' STARS ∪ MAGNITUDE PULL(V ≤ floor)`
([§ 1](/docs/catalog-driver.md#1-the-driver-model)): the Gaia sources a Johnson-V floor admits on
their brightness alone, with no classical designation behind them. The first
term is the primaries-derived manifest of `../README.md`; this folder owns the
floor, the filter over the pull, and the union onto that manifest.

## Files in this area

```
scripts/catalog/membership/magnitude-term/
  magnitude-term-pure.ts        MAGNITUDE_FLOOR_V, the per-row verdict over
    (+ test)                    the Riello transform, the row fold the
                                whole-text and line-fed streaming readers
                                share, the union's dedupe, and the term's
                                source_ids out of manifest records
                                (magnitudeTermSourceIds). Pure.
  magnitude-rows-pure.ts        magnitudeTermRows: the term's manifest rows
                                and their admission outcomes, each citing the
                                primaries row that left its source unshipped.
                                Apart from magnitude-term-pure.ts because it
                                builds manifest records, and the pull's
                                declaration imports that module. Pure.
  magnitude-pull-source.ts      MAGNITUDE_PULL, the pull's declaration
                                (../../../util/sources/), keyed for lineage
                                on its Gaia DR3 source_id.
  magnitude-selection.ts        The floor's selection, streamed over the
                                ~220 MB pull, with HIP2 indexed for each HIP's
                                nearby kept sources and every place its position
                                is read at for the pull rows near one
                                (`readFloorSelection`, the
                                one reader the builds and gate tests share).
                                Reaches no manifest declaration:
                                build:astrometry-request reads it, and must not
                                read build:membership's output.
  magnitude-term.ts             The record build's streaming reads: the 5p
                                astrometry over the pull, and the term's own
                                source_ids out of the manifest;
                                addMagnitudeTermAstrometry, a keep-set's
                                pull rows into a Gaia astrometry map. The
                                binaries build takes its keep-set off the
                                manifest records it already holds.
  magnitude-term-gate.test.ts   The floor measured over the COMMITTED pull and
                                manifest, pinning the four figures
                                data/gaia/README.md states. LFS-gated.
```

## The floor is one constant

`MAGNITUDE_FLOOR_V` is the whole parameter. It ships at **11**; `null` is a
membership term of the primaries alone, and a number re-cuts the catalogue with
no other edit: `build:membership` reads the pull, unions the survivors onto the
manifest, and the record build walks the longer file unchanged.

Moving it **deeper than `V ≤ 11` needs a re-pull first**. The file on disk is
bounded at `G ≤ 11` and `{V ≤ 11} ⊂ {G ≤ 11}` strictly, so any floor at or
below 11 is complete and a floor above it would claim a completeness the file
does not hold. `MAGNITUDE_PULL_G_BOUND` states that bound and the accumulator
**throws** on a floor past it, beside its non-finite check — the read refuses
rather than under-selecting, so an ad-hoc call with a deeper floor fails at the
build and not at whatever later point a count is read as complete. The
argument, and why the pull carries no margin over the floor rather than the
0.5 mag one intuition asks for: [Why the floor carries no margin](/data/gaia/README.md#why-the-floor-carries-no-margin).

The pull is `data/gaia/gaia_dr3_magnitude_pull.tsv`, refreshed by
`pnpm run refresh:gaia-magnitude` (`scripts/refresh/README.md`).

## The filter is the shipped cascade's own top tier

`magnitudeVerdict` calls `rielloVMagnitude` — the function
`../../photometry/`'s V cascade runs at Gaia's own colour, not a second reading of the same cubic —
so the saturation gate and the colour range come along for free. Writing the
predicate as a colour range plus the cubic instead costs the gate and admits
**633** saturated rows the cascade refuses, which is the whole difference
between the <!-- count:membership-manifest/magnitudeTerm.kept -->929,929<!-- /count --> this filter keeps and the 930,562 an archive-side count of
the same population reports.

Three verdicts partition every pull row, and two of them are **non-selection,
not a drop**: the term's predicate is a bound on V, and a source with no V
satisfies no predicate over V. Ledgering those would equally oblige ledgering
every row above the floor. [What the filter keeps, and what falls through it](/data/gaia/README.md#what-the-filter-keeps-and-what-falls-through-it)
carries the cohorts and the decision behind them.

Measured over the committed pull at `V ≤ 11`, and pinned by the gate suite:

| verdict | rows |
|---|---|
| `kept` | <!-- count:membership-manifest/magnitudeTerm.kept -->929,929<!-- /count --> |
| `above_floor` | <!-- count:membership-manifest/magnitudeTerm.above_floor -->312,475<!-- /count --> |
| `no_v` | <!-- count:membership-manifest/magnitudeTerm.no_v -->4,836<!-- /count --> |
| | <!-- count:membership-manifest/magnitudeTerm.rows -->1,247,240<!-- /count --> |

## The union dedupes on the derived binding

`magnitudeTermRows` (`magnitude-rows-pure.ts`) dedupes against the primaries
rows `decideMembership` has just built rather than taking a newcomer list,
because the sources the primaries bind are the bindings it has just derived
([The four sources, in precedence order](../binding/README.md#the-four-sources-in-precedence-order)) — a caller
deduping against the *previous* manifest would re-admit every source that
run's derivation moved.

`source_id` is keyed as a **string** throughout. A Gaia id runs to 19 digits
and loses precision silently as a float64, so a numeric key merges distinct
sources without erroring.

Measured 2026-12-30, the union holds 375,420 bound source_ids, 331,749 of them
in the kept set, so 598,180 rows are the term's own and the union is 973,600
source_ids; the count snapshot holds the term's rows as its
`admit.magnitude.*` codes. The record total that implies, once promotion and parking
apply: [The record total the floor implies](#the-record-total-the-floor-implies--measured), below.

At `V ≤ 11` the generator writes the primaries rows plus the term's own, and
every primaries-side count holds byte for byte, which is
what says the term adds and moves nothing on the manifest side. The record side
is not additive: [What the floor moves that was already there](#what-the-floor-moves-that-was-already-there).

## A primaries row's unshipped candidate

The union dedupes on bound source_ids only
([The union dedupes on the derived binding](#the-union-dedupes-on-the-derived-binding)),
so a source a primaries record could bind but does not comes back as a second,
unnamed record. Each such row's code is `admit.magnitude.<reason>`, citing the
proposing row's origin: why the record did not ship it. `MEMBERSHIP_INVARIANTS`
fails the build on any `admit.magnitude.withheld` row, a source a derivation won
and its record was kept from
([Invariants](../../lineage/invariants/README.md)). A derived source a
`pair_component` disposition declines counts as `component`, since the review
names it the other star of the pair (44 Boo A's derivation reaching i Boo B), and
so does the source of an entry that founds no record
([An entry that is a component](../seeding/README.md#an-entry-that-is-a-component));
any other disposition that declines it leaves it `withheld`. `runner_up` and
`component` are allowed because most of their rows are a resolved pair's second
star; the defects inside them — a star drawn twice, a designation on the wrong
component, an unrelated star ledgered as a component, a pair's light counted
twice — each carry their own fix and check.

## The column is the ledger

A magnitude-term row carries no classical cell, `binding` `gaia_native` and
`term` `magnitude`. That column is what says a record is present on its
brightness rather than on a primary naming it, and it is the whole ledger for
this cohort — every row of it has the same admission reason, and the manifest
already names which rows those are.

`gaia_native` is a fifth binding class rather than `none`, which means an empty
cell: these rows' `gaia_source_id` is the pull row itself, justified by nothing
because there is nothing between the source and the record.

**Every one keys its SID on `gaia_dr3:`** — they hold no designation that could
key anything else. That is the opposite of a primaries record, which
throws when its Gaia id is its only key
([The primaries' rows](../README.md#the-primaries-rows)).

## The record total the floor implies — measured

The catalogue is not the magnitude pull. It is the pull's `V <= 11` population
**unioned** with the membership manifest and deduped on `source_id`, then put
through the build's own two corrections. Projected 2026-09-19 from the
committed files, then measured on a real floor-11 build, 2026-09-20; `now` is
the committed build (`recordCount` in `../../build-catalog-expected.json`):

| term | projected | measured | now |
|---|---|---|---|
| `V <= 11` source_ids from the pull | 929,929 | 929,929 | <!-- count:membership-manifest/magnitudeTerm.kept -->929,929<!-- /count --> |
| distinct `gaia_source_id` in the manifest | 370,994 | 370,994 | 375,420 |
| in both | 327,701 | 327,701 | 331,749 |
| source_id union | 973,222 | 973,222 | 973,600 |
| manifest rows carrying no `gaia_source_id` | + 5,938 | + 5,938 | + 1,515 |
| companions promoted to their own record | + 16,226 | **+ 14,656** | + <!-- count:build-catalog/promotion.minted.keyed -->4,190<!-- /count --> keyed + <!-- count:build-catalog/promotion.minted.synthetic -->11,662<!-- /count --> synthetic |
| rows parked, so never a record | − 10,429 | **− 10,748** | − (<!-- count:build-catalog/placement.park.no-parallax-published -->7,079<!-- /count --> + <!-- count:build-catalog/placement.park.refused-no-defensible-parallax -->2,225<!-- /count --> + <!-- count:build-catalog/placement.park.no-v-magnitude -->636<!-- /count --> + <!-- count:build-catalog/placement.park.no-position -->0<!-- /count -->) |
| **records** | ~984,957 | **983,068** | **<!-- count:build-catalog/recordCount -->980,862<!-- /count -->** |

The manifest side reproduced exactly: `build:membership` at the floor wrote
979,160 rows and every primaries-side count held. Both build-side terms
missed, in opposite directions, for 0.19% net. The catalogue is **2.52×** the
388,071 records of the build before the floor.

**Promotion is not carried forward unchanged**, which is what the projection
assumed on the ground that WDS drives it and the deep population is not what
WDS describes. It falls to 14,656, because promotion is gated on the secondary
not already holding a record: `already-in-catalog` rises 1,668 → 3,324 as the
deep population turns out to *contain* stars the build used to promote under a
synthetic id. A deeper floor converts promoted companions into ordinary records
rather than adding to them. Two of those synthetic classes then match only
retired sids and need `reinstate` events in `../../../../data/sid/events.tsv`, and seven
rows reach the record only through a stored same-as edge
([Same-as bridge to an already-admitted source](../../companions/identity/README.md#same-as-bridge-to-an-already-admitted-source)).

**Parking scaled close to the projection**, against today's 5,087:

| reason | today | at `V <= 11` | now |
|---|---|---|---|
| `no_parallax_published` | 3,423 | 9,032 | <!-- count:build-catalog/placement.park.no-parallax-published -->7,079<!-- /count --> |
| `refused_no_defensible_parallax` | 975 | 1,027 | <!-- count:build-catalog/placement.park.refused-no-defensible-parallax -->2,225<!-- /count --> |
| `no_v_magnitude` | 688 | 688 | <!-- count:build-catalog/placement.park.no-v-magnitude -->636<!-- /count --> |
| `no_position` | 1 | 1 | <!-- count:build-catalog/placement.park.no-position -->0<!-- /count --> |

The newcomers publish no parallax at 0.931%, not the projected 0.887%, and the
defensible-parallax gate refuses 52 on top — inside the "a few hundred at most"
the projection allowed. The other two reasons add exactly nothing, as
predicted: every newcomer has a V by construction of the floor, and none is
missing a position.

**The floor measures complete.** Today's apparent-V histogram over the built
records turns over at V 9–10 — 93,143 · 127,771 · 79,930 across the 8–9, 9–10
and 10–11 bins — and that turnover is the incompleteness signature, not
structure. At the floor the same bins read 113,478 · 298,221 · 482,489, rising
to the floor with no turnover. The additions land where the 2026-09-14 working
predicted, 250 pc – 2.5 kpc concentrated toward the plane.

**43,671 of the manifest's bindings sit outside the kept set** — stars fainter
than the floor that the classic-ID term keeps deliberately (Proxima, `V ≈
11.1`), plus the pull rows no transform served that a designation reaches
anyway. The floor bounds the magnitude term, never the catalogue.

Reproduce the projection by streaming the pull through `rielloVMagnitude` and
intersecting the kept `source_id`s against the manifest's `gaia_source_id`
column; the measurement is what `build:membership` then `build:catalog` emit.
**Key on strings**: a Gaia `source_id` runs to 19 digits and loses precision
silently as a float64.

### What the floor moves that was already there

**Identity is additive; field values are not.** Measured sid-keyed against a
floor-off build of the same tree
([Additive-mode record parity](../../validate/README.md#additive-mode-record-parity)), the flip adds
595,002 sids, drops none, puts no sid on two records — so the gate passes —
and moves **about 3,000 of the 388,071 records that were already there** —
`vx/vy/vz` 3,063/3,060/3,059, `x/y/z` 3,010/3,009/3,009, `physRadius` 2,851,
`absmag` 2,838, `ci` 2,400, `flags` 1,907, the companion 1,689,
`multiplicityStatus` 1,139, `lumClass` 1,102, `spectClass` 591, the display
name 3, one `gaiaSourceId`. Some are large: sid 1406 moves about 46 pc.

**Nothing drops** because the five retirements below are DECLARED
(`data/sid/events.tsv`), so the
same-tree floor-off baseline honours them too — all five sids are absent from
both builds. An undeclared drop would still fail.

The cause is that three build stages read the record SET, not the manifest —
companion promotion, anchor-flux conservation
(`../../companions/README.md`) and system distance coherence. A deeper
catalogue gives a system a nearer or better-measured anchor, and every member
follows it.

Two identity consequences, both handled in `data/sid/`:

- **Five synthetic components stop promoting**, because the component's own
  Gaia source is now an ordinary record or the system's anchor changed:
  `09174+2339 B`, `17067-4350 B`, `10444-6000 D` retire onto the record that
  now carries their source (sids 245097 · 224486 · 1798), and `05239-0052 B`
  and `06583-3525 D` retire with no successor.
- **Two retired components reappear** — `19059+3502 B` and `00392+6207 C` —
  because the floor admits each pair's anchor, so the id-less pair-row primary
  has something to promote against again. Both resume their original sid
  through a `reinstate` event in `data/sid/events.tsv`.

**No object is drawn twice.** sid 232194, `synth:20450+1244-B`, was: its
same-as bridge names a Gaia source the deep population admits as its own
record, and the promotion's already-in-catalog test matches on the row's own
identifiers. Promotion now reads the stored edges
([Same-as bridge to an already-admitted source](../../companions/identity/README.md#same-as-bridge-to-an-already-admitted-source)),
which refuses that mint and six more.

### What that costs on the wire

`RECORD_SIZE` is 100 bytes (`../../../../src/catalog-format/record/README.md`), so the
record array is linear in the count. Measured on both builds rather than scaled
from a ratio:

| | today | at `V <= 11` |
|---|---|---|
| records | 388,071 | 983,068 |
| `catalog.bin` raw | 37.0 MiB | 93.8 MiB |
| `gzip -9` | 24.3 MiB | **59.5 MiB** |
| brotli-5 | 23.1 MiB | **56.7 MiB** |
| transport chunks | 3 | 9 |

The deep population compresses better than today's, as the projection warned it
would: `gzip -9` lands at 0.6347 against today's 0.6556, so the ratio-scaled
61.5 MiB was 2 MiB high. 59.5 MiB is 62.4 MB decimal, 63.5 gzipped bytes per
record.

**One sidecar is on the wire, and it does not scale.** `search-index.json` is
fetched beside the binary inside boot's one `Promise.all`
(`../../../../src/client/star-pipeline/star-module.ts`), and grows 4.35 → 4.46 MB
gz — 2.5%, because the deep population carries no designation and contributes
2,221 searchable entries against 594,998 new records.
`catalog-row-index-map.json` does scale, 5.3 → 12.6 MB gz, but **no client code
reads it**: it is a build- and test-side sidecar addressed only from `scripts/`
and `tests/`, so it is not a first-load cost and cannot drive a wire-chunking
decision.

**First paint does not pay any of it.** The whole catalogue on the wire moves
29.8 → 66.9 MB gz, 2.24×, but the loader paints from the first transport chunk
and fills behind it ([On-disk transport chunking](../../../../src/catalog-format/record/README.md#on-disk-transport-chunking),
[Progressive catalog load](../../../../src/client/loaders/README.md#progressive-catalog-load)). That
chunk is a fixed byte budget, so it holds the same <!-- count:build-catalog/recordsInFirstChunk -->10,413<!-- /count --> records to apparent
V 6.62 at either depth: the naked-eye sky arrives at the speed it always did
and the depth streams in. Summed over nine separately-compressed chunks the
transfer is 65.72 MB gz rather than the 62.4 MB the table's single-blob
`gzip -9` gives — smaller windows, slightly worse ratio.

### What that costs in video memory

Per-star GPU residency is derived, never pinned — the two folders that own
these buffers both say to re-derive rather than trust a byte count
([compaction](/src/client/webgpu/star/compaction/README.md#what-it-costs-and-what-it-holds) and
[extinction](/src/client/webgpu/extinction/README.md#what-it-costs-and-what-it-holds), each *What it costs, and what it holds*):

| resident | B/star | today | at `V <= 11` |
|---|---|---|---|
| static record table (`STAR_STATIC_STRIDE`, 12 floats) | 48 | 17.8 MiB | 45.0 MiB |
| forwarded tables (`iPosition` ×3 + three scalars) | 24 | 8.9 MiB | 22.5 MiB |
| compaction survivor lists (2 × `u32`) | 8 | 3.0 MiB | 7.5 MiB |
| extinction prepass (six buffers) | 36 | 13.3 MiB | 33.8 MiB |
| | **116** | **42.9 MiB** | **108.8 MiB** |

**+65.8 MiB of video memory** — and ordinary memory grows alongside it, which
is the tighter bound on an integrated or mobile device. Three of those buffers
keep a copy the renderer never releases: the static table's `Float32Array`
(48 B/star), extinction's packed position copy (16 B/star) and the order table
behind it (4 B/star) — 25.2 MiB today against **63.8 MiB** at the floor. The
forwarded tables add none, their arrays being the shell's, and the decoded
record columns sit on top of all of it.

A twelfth static field still costs no bytes at this stride; a thirteenth takes
the stride to 16 and so costs a whole vec4 rather than a slot — 15.0 MiB at the
floor, 5.9 MiB today.

## The astrometry comes with it

The pull carries full 5p astrometry and `radial_velocity` for every row, on
`ASTROMETRY_COLUMNS` (`/scripts/refresh/gaia-request/`) — the same schema
`gaia_dr3_astrometry.tsv` uses. `readMagnitudeTermAstrometry` therefore
feeds `gaiaAstrometryAccumulator` (`../../sources/gaia-astrometry-source.ts`), the
fold behind the same parser, so the direction cascade stays single-sourced and
the overlap between the two files cannot drift. The term needs no request of
its own; a term row the request carries anyway — a candidate some other
contribution names, such as a floor source within 1″ of a HIP — keeps the
catalogue file's row ([The direction tier's two Gaia files](../../parse/README.md#the-direction-tiers-two-gaia-files)).

It takes a keep-set and streams, for the reason `../../parse/gaia-xmatch.ts`
does: parsing 1.25 M rows to join a subset holds the whole table in memory for
no gain. The keep-set arrives the same way — `readMagnitudeTermSourceIds`
folds the `term=magnitude` rows out of the manifest a line at a time, since
the record build needs it *before* it walks that file and the manifest is the
build's largest artifact once the term is on. Both reads resolve their columns
from the header by name; neither assumes a column's position.
[Streaming a committed table](../../parse/README.md#streaming-a-committed-table) carries the pattern and
why a collect-then-rejoin reader defeats it.

[Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) distances and
Apsis parameters for the same population arrive through `deepPopulationPull` (`/scripts/refresh/magnitude/`), not
through this folder.
