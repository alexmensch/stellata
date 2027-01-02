# Astrometry sources — row schemas and their reads

The Gaia DR3 astrometry, HIP2 and Gaia NSS tables, each as one module: the
row type, the parse, and the declared input
([Declaring a source](../../util/sources/README.md#declaring-a-source)). The
cascades that decide what to do with a row live with their topic —
direction and velocity in `../distance/`, the anchor grade in
`../multiplicity/` — and import the row from here.

## Files in this area

```
scripts/catalog/sources/
  gaia-astrometry-source.ts       GAIA_ASTROMETRY and GaiaAstrometryRow,
    (+ test)                      the one Gaia DR3 astrometry row fold: the
                                  catalogue table reads it whole
                                  (parseGaiaAstrometryTsv), and the
                                  magnitude term streams its pull through it
                                  with a keep-set (gaiaAstrometryAccumulator,
                                  `../parse/README.md#streaming-a-committed-table`),
                                  and the SIMBAD values pull streams it row by
                                  row without holding it
                                  (gaiaAstrometryLineReader). The binaries
                                  read their rows through the same fold.
                                  A row's `solution` is a union: 2p, or a
                                  5p / 6p fit carrying the colour it used
                                  (νeff / pseudocolour); a row whose
                                  `astrometric_params_solved`, parallax and
                                  colour disagree, or a position with no
                                  `ecl_lat`, stops the read.
  hip2-source.ts (+ test)         HIP2 and Hip2AstrometryRow. The parse also
                                  lists every HIP the table publishes,
                                  positioned or not, for
                                  ../primaries/primaries-tables.ts. A HIP on
                                  two rows stops the read, before
                                  hip <= 0 is dropped from the
                                  astrometry map.
  gaia-nss-source.ts (+ test)     GAIA_NSS, a column table
                                  (../../util/tsv/README.md#reading-a-table),
                                  and parseNssIndex: the source_ids carrying
                                  an NSS two-body orbit, the only signal the
                                  catalogue reads, each cited with every
                                  solution's line (a group key,
                                  ../../util/sources/README.md#sourcerowref).
  gaia-astrometry-fixture.ts      Test-only GaiaAstrometryRow builder,
                                  and calibratedGaiaRow, the same row as a
                                  build reads it once calibrated.
                                  A module, not an export from a test file:
                                  suites in distance/, multiplicity/, parse/
                                  and companions/ build these rows, and a
                                  column added to the interface lands here
                                  once.
  hip2-fixture.ts                 Test-only Hip2AstrometryRow builder, for
                                  the same reason: suites in distance/,
                                  multiplicity/ and the binaries' Stage 3
                                  build these rows.
```
