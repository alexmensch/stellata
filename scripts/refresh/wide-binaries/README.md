# Wide-binaries pull

`refresh:wide-binaries`: every pair of
[El-Badry 2021](/data/papers/index.md#elbadry2021)'s wide-binary catalogue,
its two Gaia sources and its chance-alignment ratio, written to
`data/wide-binaries/wide_binaries.tsv`. What the table says and who reads it:
[data/wide-binaries/README.md](/data/wide-binaries/README.md).

## Files

- `wide-binaries-pure.ts` — `CATALOG_FILE` (the published file and its
  checksum), the columns, the gates and `wideBinariesTable`.
- `refresh-wide-binaries.ts` — the entry.
  `wide-binaries-outputs.ts`, its `declareOutputs`.
- `kept-download.ts` (+ test) — `downloadFile`, retried as
  [the WGSN pull](../iau-wgsn/README.md) is, and `keepDownload`, the kept file
  and its checksum.
- `wide-binaries.test.ts` — the table and its gates over a small FITS file,
  and the committed table's size and spot pair.

## The source

The author's release, Zenodo record 4435257, which VizieR's
`J/MNRAS/506/2269/catalog` copies: the same 1,817,594 rows, and over the 9,091
pairs compared (2026-12-31) the same ratios to the last bit. One gzipped FITS
file, 1.4 GB packed and 1.8 GB unpacked, so it is read as a stream
([A file read as a stream](../pull/fits/README.md#a-file-read-as-a-stream)).

The whole catalogue is written, not the pairs the build can bind today: a cut
keyed on the astrometry request stales the pull at every change to that
request, and a re-pull is another 1.4 GB.

## The download is kept until the table lands

The packed file sits in `data/wide-binaries/wide_binaries.tsv.ckpt/`
(gitignored), named by its checksum, and is removed once the table is written,
as [the TAP checkpoint](../pull/README.md#the-checkpoint) is: a failed gate
re-runs with no download. Its checksum is settled on every run, before it is
unpacked, and a file with another one is deleted: a damaged gzip fails in the
unpacker, short of any later gate. A file fetched another way can be put there
under that name and is checked the same. Zenodo answers 403 to a network it judges too busy (2026-12-31).

## Gates

- **Checksum**: the md5 Zenodo publishes, before the file is read.
- **Rows**: exactly `CATALOG_ROWS`.
- **Spot row**: γ¹ For AB, a pair the catalogue all but rules out as chance.
