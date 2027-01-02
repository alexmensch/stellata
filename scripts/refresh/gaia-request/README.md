# Request-scoped Gaia DR3 pulls

The four pulls that ask `gaiadr3.*` for a list of ids rather than a whole
table, on the TypeScript runtime's `request` scope
([pull/README.md](../pull/README.md)):

| Step | Table | Request | Output |
|---|---|---|---|
| `refresh:gaia-astrometry` | `gaia_source` | `gaia_astrometry_source_id_request.tsv` (`build:astrometry-request`) | `gaia_dr3_astrometry.tsv` |
| `refresh:gaia-gspc` | `synthetic_photometry_gspc` | the same request | `gaia_dr3_gspc.tsv` |
| `refresh:gaia-variability` | `vari_summary` and four `vari_*` period tables | the same request and the magnitude pull's sources | `gaia_dr3_vari_*.tsv` ([Variability](#variability)) |
| `refresh:gaia-dr2-neighbourhood` | `dr2_neighbourhood` | `gaia_dr2_neighbourhood_request.tsv` (frozen) | `gaia_dr2_neighbourhood.tsv` |

Every file is under `data/gaia/`; output and request paths are `DATA_FILES`'
(`/src/catalog-format/pipeline-outputs/`). Each request is read through
`sourceIdRequestSource`, the request format's one parse
(`../../catalog/astrometry-request/`); the DR2 request's declaration is
`DR2_NEIGHBOURHOOD_REQUEST` (`../../sid/dr2-neighbourhood-source.ts`), half
of the frozen dry-run pair.

Astrometry, GSPC and the variability summary ask only for ids added since
their last run, listing the ids with no row in
`gaia_dr3_{astrometry,gspc,vari_summary}.asked.tsv`
([Asking only for new ids](../pull/README.md#asking-only-for-new-ids)).

## Files

- `gaia-request-pure.ts` — the `PullTable`s: `ASTROMETRY_COLUMNS`, the one
  astrometry schema this pull and the magnitude pull (`../magnitude/`) write, its spot rows, GSPC's and
  the DR2 neighbourhood's tables, batch sizes and reach floors.
- `astrometry-request-source.ts` — the astrometry request's
  declaration, in a leaf of its own so an entry reaches it only when it reads
  it ([Reached means read](../../util/sources/README.md#reached-means-read)).
- `gaia-variability-pure.ts` (+ test) — `variabilityPull`, the phased pull of
  [Variability](#variability).
- `gaia-request-outputs.ts` — the four `declareOutputs`.
- `refresh-gaia-{astrometry,gspc,variability,dr2-neighbourhood}.ts` —
  one entry per step, each building its `Pull` over its request.
- `gaia-request.test.ts` — replies recorded from ESA for each table's spot
  rows (astrometry on 2026-12-09, GSPC and DR2 on 2026-11-08), and ARI's for
  the DR2 boolean: each formats to lines of
  the committed table, byte for byte, and passes its spot rows. It also
  holds each committed table in its sort key's order. Replies are inline,
  not files, for the reason [gaia-whole-table/](../gaia-whole-table/README.md)
  gives.

## Formats, order and gates

Measured on ESA and ARI, which answer the same CSV text but for a BOOLEAN:

- **Astrometry.** `ra`/`dec` are DOUBLE, `{fixed: 9}`; `parallax`, `pmra`,
  `pmdec` DOUBLE, `{fixed: 4}`; every `*_error`, `ruwe` and `radial_velocity`
  (+ error) REAL, `{fixed: 4, float32: true}`; the three `phot_*_mean_mag`
  REAL, `{fixed: 6, float32: true}`; `nu_eff_used_in_astrometry` and
  `pseudocolour` REAL, `{fixed: 4, float32: true}`; `ecl_lat` DOUBLE,
  `{fixed: 6}`. `ref_epoch` (`2016.0`), `ipd_frac_multi_peak` and
  `astrometric_params_solved` pass through. Every spot row pins `ref_epoch` as the
  text `2016.0`: a DR4 swap-in moves it to 2017.5, which epoch propagation
  downstream does not assume.
- **GSPC.** Magnitudes `{fixed: 6, float32: true}`; fluxes `{exp: 6,
  float32: true}` — they span ~1e-19 W nm⁻¹ m⁻², and six digits after the
  point is float32's own width; the two validated-range flags `{flag: true}`,
  which refuses any value besides 0/1
  ([The GSPC validated-range flag](/data/gaia/README.md#the-gspc-validated-range-flag--1-means-in-range)).
  The spot rows pin the flag's polarity in both directions and a row with B
  absent and V present.
- **DR2 neighbourhood.** `angular_distance` (mas, unlike the best-neighbour
  tables' arcsec) and `magnitude_difference` are REAL, `{fixed: 3, float32:
  true}`; `proper_motion_propagation` is a BOOLEAN, `{flag: true}`. Spot rows
  key on `dr3_source_id` with `dr2_source_id` pinned: a same-id carry-forward
  and both DR3 halves of a DR2 source the release split.

Both request files are in ascending source_id, so the astrometry and GSPC
tables sort by `source_id` as an integer; the DR2 neighbourhood by
(`dr3_source_id` integer, `angular_distance` decimal).

| Table | Batch | Rows per id | Band | Coverage floor |
|---|---|---|---|---|
| astrometry | 5,000 | 1 | [⌈0.95 n⌉, n] for a request of n | none: the band carries it |
| GSPC | 5,000 | 1 | 320,000 – 370,000 | none |
| DR2 neighbourhood | 2,500 | 4 | 5,700 – 6,100 | 0.97 of distinct DR3 ids |

GSPC exists only for sources with published BP/RP spectra and drops this
catalogue's hot-blue and very-red bright ends, so it reaches about 90.4% of
the request; its band is the gate, and coverage reports the share with B and
V both present and both in validated range, never floored — the
validated-range share is a property of how bright the catalogue is, not of
the pull's health. `DR2_ROWS_PER_ID` is the most rows one DR3 id answers in
the committed table, which the test holds; at 2,500 × 4 × 2 + 1 a batch fits
ESA's 50,000.

## Variability

The periods and light ranges of Gaia DR3's variables among the catalogue's deep
population ([magnitude/](../magnitude/README.md#the-deep-population--a-bounded-leg-plus-a-request-leg)),
asked in two rounds:

1. **Which sources.** `vari_summary`, for every source flagged in one of the six
   tables that give a period (`in_vari_*`), with its brightest and faintest G, BP and RP. Two legs, one row per source: the
   magnitude pull's sources by id, then the astrometry request's others. Joining
   a class table to `gaia_source` for the bound is very slow on ESA; an
   `IN` of 5,000 ids takes 4 s there and 0.4 s on ARI (2027-01-02).
2. **Their periods.** `vari_eclipsing_binary`, `vari_long_period_variable`,
   `vari_ms_oscillator` and `vari_rotation_modulation`, each asked only for the
   sources flagged in it. `vari_cepheid` and `vari_rrlyrae` are
   `refresh:gaia-pulsators`'.

`vari_short_timescale` is not among the six: its period agrees with GCVS's on 1
of 341 shared eclipsing stars.

**The magnitude leg's ids are read from the committed magnitude pull and held
between runs.** The pull's `parameters` state `G_MAG_FLOOR`, which with the
release decides them, so a moved floor asks for everything again.

Gates: each leg has its own band (magnitude 55,000 – 56,000, request 800 –
1,200), and every source `vari_summary` flags must have its row in that
table. Magnitudes are REAL, `{fixed: 6, float32: true}`; frequencies (per day)
DOUBLE, `{fixed: 12}`; `best_rotation_period` (days) DOUBLE, `{fixed: 8}`. A
long-period star's frequency is empty where Gaia found none, 27,207 of 41,294.
