# Wide-binaries pull

`refresh:wide-binaries`: [El-Badry 2021](/data/papers/index.md#elbadry2021)'s
catalogue of wide-binary candidates (VizieR `J/MNRAS/506/2269/catalog`) cut to
the pairs whose two sources `build:binaries` can bind, written to
`data/wide-binaries/wide_binaries.tsv` on the TypeScript runtime
([pull/README.md](../pull/README.md)) as a phased pull. What the table says and
who reads it: [data/wide-binaries/README.md](/data/wide-binaries/README.md).

## Files

- `wide-binaries-pure.ts` — the columns, record bands, gates and
  `wideBinariesPull`.
- `bindable-sources.ts` — `readBindableSources`, the request set.
- `refresh-wide-binaries.ts` — the entry. `wide-binaries-outputs.ts`, its
  `declareOutputs`.
- `spot.cfa.{tsv,fits}` — CfA's replies to one query, the spot row's.
- `wide-binaries.test.ts` — the bands, the filter and gates over a faked
  `ask`, and the recorded reply replayed into the committed table.

## The request set

A pair is kept when both its sources are in the astrometry request
(`ASTROMETRY_REQUEST`) or the magnitude pull (`MAGNITUDE_PULL`), together
every source Stage 2 can bind, which `build-binaries.test.ts` holds through
`readBindableSources`. The request alone loses pairs whose stars only the
magnitude term reaches. Both files are the record's `requestFrom`, so a moved
one stales the pull.

## Record bands, not ids

The catalogue is scanned whole in `recno` bands of `RECNO_BAND_ROWS`, one
declared phase each, and filtered as each band lands, as
[Tycho-2 is](../tycho2/README.md#bands-not-a-key-filter). `recno` is VizieR's
own row number. Asking by source id is ruled out: past about 100 ids in one
query CfA answers empty with HTTP 200 (2026-12-25).

## Gates

- **Rows scanned**: exactly `CATALOG_ROWS`, the published catalogue's size, so
  an empty or short band fails the pull.
- **Kept pairs**: `KEPT_BAND`.
- **Spot row**: γ¹ For AB, a pair the catalogue all but rules out as chance.

Every ratio is kept, whatever its size: the threshold is Stage 5's
(`CHANCE_ALIGNMENT_RATIO_MAX`).
