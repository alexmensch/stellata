# Washington Double Star Catalog (WDS) + ORB6

The source-of-truth catalogue for visually-resolved double-star
geometry (ρ, θ, component magnitudes, HIP/HD cross-IDs) and the
companion ORB6 catalogue of computed orbital elements. Together they
recover binary-pair structure that other catalogues collapse to a single row.

```
wds_summ.txt       ~20 MB, LFS. Main summary, ~157k pair systems.
wds_notes.txt      ~3.8 MB, LFS. Per-pair notes prose.
wds_refs.txt       ~3.4 MB, LFS. Discoverer codes + references
                   (committed but not parsed today).
orb6_orbits.txt    ~1.1 MB, LFS. Sixth catalog of visual binary
                   orbits — ~4k systems with full (P, T, e, a, i,
                   ω, Ω) fits.
```

## Provenance

- **WDS citation**: [Mason 2001](/data/papers/index.md#mason2001).
- **ORB6 citation**: [Hartkopf 2001](/data/papers/index.md#hartkopf2001).
- **Maintainers**: the U.S. Naval Observatory, both catalogues, continuously
  updated; Georgia State University hosts the site.
- **Source URLs**: http://www.astro.gsu.edu/wds/ — `Webtextfiles/`
  for the summary / notes / refs, `orb6/` for the orbits.
- **Licence**: Public domain (U.S. Government work).
- **Format**: fixed-width text. Field offsets documented upstream
  in `wdsweb_format.txt` and the ORB6 ReadMe (consulted but not
  committed).
- **Position angles** are measured from the north of each observation's own
  date, unprecessed (`wdsweb_format.txt`, columns 39–45), and printed to the
  whole degree; a comparison across epochs turns both to one north first
  ([Long-baseline motion](/scripts/binaries/optical/README.md#long-baseline-motion)).
- **Proper motions** are in arcsec per 1000 years (mas/yr), or per century on
  a row coded P (columns 81–97 and 108–111); `+000+000` stands for no value.
- **Retrieved**: 2026-05-11.

## Consumed by

`scripts/binaries/build-binaries.ts`:

- `wds_summ.txt` → Stage 1 row parse (every WDS pair → primary +
  secondary letter decomposition). `refresh:simbad-wds-xids` reads it too,
  asking SIMBAD about every component it decomposes into. Their TypeScript
  reader is [`scripts/wds/`](../../scripts/wds/README.md).
  Stage 5 reads three more things off the same row: the flag codes in
  columns 108–111 (`{T, V, Z}` keep a pair, `{S, U, X, Y}` reject it), the first
  and last measures, and the secondary's printed proper motion
  ([What each witness decides](/scripts/binaries/optical/README.md#what-each-witness-decides)).
- `wds_notes.txt` → reference prose, read by no script.
- `orb6_orbits.txt` → Stage 2 (`orb6_hip` resolution tier) +
  Stage 4 (`orb6` / `orb6_spectroscopic` orbital-element selection).

See [`scripts/binaries/README.md`](../../scripts/binaries/README.md)
for the seven-stage cross-match pipeline and
[Multiple-star pipeline](/docs/science-multiple-star-pipeline.md#multiple-star-pipeline) for
the science rationale.
