# Whole-table VizieR pulls

The pulls that take whole VizieR tables, a column subset each, on the
TypeScript runtime ([pull/README.md](../pull/README.md)). The refresh policy
and the per-script table are the parent's (`../README.md`).

| Step | VizieR table | Output |
|---|---|---|
| `refresh:classic-ids` | `IV/25/tyc2_hd`, `IV/27A/catalog`, `V/50/catalog`, `J/A+A/670/A19/cns5` | `data/classic-ids/{tyc2_hd,cross_index,bsc5,cns5}.tsv` |
| `refresh:hip-vmag` | `I/239/hip_main` | `data/hipparcos/hip_main_vmag.tsv` |
| `refresh:hip2` | `I/311/hip2` | `data/hipparcos/hip2_van_leeuwen.tsv` |
| `refresh:gliese` | `V/70A/catalog` | `data/gliese/gliese_v70a.tsv` |
| `refresh:henry-draper` | `III/135A/catalog` | `data/henry-draper/henry_draper.tsv` |
| `refresh:msc` | `J/ApJS/235/6/{systems,orbits,catalog}` | `data/msc/msc_{systems,orbits,components}.tsv` |
| `refresh:sb9` | `B/sb9/{main,orbits,alias}` | `data/sb9/sb9_{main,orbits,alias}.tsv` |

Output paths are `DATA_FILES`' (`/src/catalog-format/pipeline-outputs/`), the
names the catalogue's and the binaries' sources read. A pull's tables land in
one emission, so classic-ids' four, msc's three and sb9's three commit together
or not at all; there is no per-table run.

## Files

- `vizier-pure.ts` — the `PullTable`s: each VizieR column under the name
  its TSV writes (`vizierColumn`), formats, sort keys, bands and spot rows;
  `vizierQuery`, one query as its ADQL parts and its ASU form, which the
  Tycho-2 bands build on too.
- `vizier.ts` — the `Pull`s; `vizier-outputs.ts`, their
  `declareOutputs`.
- `refresh-{classic-ids,hipparcos-vmag,hipparcos2,gliese,henry-draper,msc,sb9}.ts` — one entry
  per step.
- `<table>.<mirror>.{tsv,fits}` — each table's [replies](#replies) recorded from CfA (`cfa`),
  the Henry Draper catalogue's from IDIA (`idia`).
- `vizier.test.ts` — each table's replies replayed into lines of its
  committed table, its spot rows and its sort order ([Replies](#replies)),
  that no table ties two distinct committed lines under its sort
  ([Order](#order)),
  and every query one quoted whole-table query to CDS with the same table's
  ASU form for its mirrors.

## Any mirror, one answer

`VIZIER` asks CDS's TAP first and falls back to CfA (Harvard), then IDIA
(South Africa), then China-VO, each asked over VizieR's ASU interface
([The TAP backend](../pull/tap/README.md#the-tap-backend)). A float reaches the
TSV at its catalogue's declared precision from any mirror's FITS, an ASU
mirror's other cells come from its text reply, whose blanks are the
catalogue's nulls, and a table sorts totally ([Order](#order)), so a pull any
mirror answers writes the same bytes. `vizierQuery` states each query once as
both forms.

### Each mirror against the committed files

Each pull answered by one mirror alone into a scratch folder and compared byte
for byte with `data/`, whose files CfA had answered (Tycho-2's were since re-pulled
from IDIA, to the same bytes; the Henry Draper catalogue, answered by IDIA, is
measured below the table):

| Mirror | Measured | Result |
|---|---|---|
| IDIA | 2027-01-01 | every file the same |
| China-VO | 2027-01-01 | every file the same but `cns5.tsv`, below |

- **`cns5.tsv`: China-VO cannot answer it.** Its FITS writer stops at CNS5's
  `HIP` column when asked for the pull's 17 columns (`Unclosed tag <FIELD
  name="HIP"`) and sends a file with no table, on every try; 14 of them come
  whole. `refresh:classic-ids` therefore fails there and writes nothing.
- **`henry_draper.tsv`** (2027-01-02): China-VO gives every cell of the whole
  table the same but the two positions, which were compared on seven rows
  only, the same there.

China-VO loses its own database for minutes at a time, when it answers `200`
with an error line or a text reply that stops in its preamble, and IDIA under
load answers `200` with an empty body (2027-01-01). Each is retried ([The TAP
backend](../pull/tap/README.md#the-tap-backend)); a pull either ends this way keeps
its answered queries ([The checkpoint](../pull/README.md#the-checkpoint)), so
run it again.

## Columns and formats

VizieR's column names are case-sensitive and its table ids carry `/`, so
every identifier is quoted (`VIZIER.quote`); a column whose TSV name differs
is projected `"<VizieR name>" AS <tsv name>`. A VOTable `float` is written
`FLOAT` (`{repr: true, float32: true}`) and a `double` `DOUBLE`
(`{repr: true}`): the value at its declared precision, as Python's repr of
it. `STORED_DOUBLE` is a `double` VizieR displays with fewer decimals than its
catalogue gives, written [as stored](../pull/fits/README.md#fits-replies): SB9's
period, T0 and their errors. `STORED_FLOAT` is the same of a `float`: the
Henry Draper positions, displayed at 0.01° and stored at the catalogue's own
0.1 minute of RA and 1′ of Dec. Which columns are which was read from each table's VOTable `FIELD`s on
the CfA mirror (2026-11-15; SB9's 2026-12-28), or on IDIA (`III/135A`, 2027-01-02). `V/70A`'s B1950 position is a computed `double`
VizieR declares `F8.3`, so it is written to 0.001°, finer than the
catalogue's own ~6–10″ ([data/gliese](/data/gliese/README.md#the-astrometry-and-cross-name-columns)).
Hipparcos' printed V and B−V are `{fixed: 3, float32: true}`.

## Order

Each table is sorted by the key that reproduces the committed bytes, with
two choices of key worth knowing:

- **`gliese_v70a.tsv`** sorts name then component by code unit, where CDS
  collates `Name` punctuation-blind (`Gl 100.1` before `Gl 10.1`).
- **`msc_components.tsv`** sorts by `wds_id` then `comp`: CDS's reply order
  matches no key, not even VizieR's own record order (by ID).
  `build:binaries` settles a tie between a pair's MSC orbits, and a
  component's spectral type, by file order, so the order is part of
  `multiples.tsv`'s input.

**The order is total**: after its keys, a table sorts on every other column
as text (`totalOrder`), so rows tied on the keys are written the same
whichever mirror answered — CDS and CfA send ties in different orders. Ties
on the keys are common: 197 TYCs in `tyc2_hd` carry two HD rows, and
`wds_id` repeats in `msc_systems` and `msc_orbits`. Only rows identical in
every column stay tied, and their order cannot show (three in
`msc_orbits`, one in `sb9_alias`).

## Replies

Each table's replies are one mirror's TSV and FITS answers to one query,
`<table>.<mirror>.{tsv,fits}` beside the suite (CfA's, 2026-11-15; SB9's 2026-12-28 and
2026-12-29; `henryDraper`'s are IDIA's, 2027-01-02): a few rows, its spot
rows among them, and for `crossIndex` and `bsc5` a row with a blank integer
(HD 493's Flamsteed, HR 95's HD), asked by `recno` or a key list in place of
the whole table. The suite reads them through `tapClient` as a live ASU
answer, so the join, the header match, ASU's own link columns, the formats
and the sort are all held against the committed tables. CDS's replies are not recorded:
CDS has not answered since 2026-11-14, and whether its TAP serves the same
cells as FITS is what its live checks settle once it does
([The TAP backend](../pull/tap/README.md#the-tap-backend)).
