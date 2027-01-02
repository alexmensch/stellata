# Whole-table Gaia DR3 pulls

The pulls that take a whole `gaiadr3.*` table rather than a request
set, on the TypeScript runtime ([pull/README.md](../pull/README.md)):

| Step | Table | Output |
|---|---|---|
| `refresh:gaia-hip` | `hipparcos2_best_neighbour` | `data/gaia/gaia_dr3_hip_xmatch.tsv` |
| `refresh:gaia-tyc` | `tycho2tdsc_merge_best_neighbour` | `data/gaia/gaia_dr3_tyc_xmatch.tsv` |
| `refresh:gaia-nss` | `nss_two_body_orbit` | `data/gaia/gaia_dr3_nss_two_body.tsv` |
| `refresh:gaia-pulsators` | `vari_cepheid`, `vari_rrlyrae` | `data/gaia/gaia_dr3_vari_{cepheid,rrlyrae}.tsv` |

Output paths are `DATA_FILES`' (`/src/catalog-format/pipeline-outputs/`),
the same names the catalogue's sources read.

## Files

- `gaia-whole-table-pure.ts` — the `PullTable`s: columns, formats,
  sort keys, bands and spot rows.
- `slice-edges.ts` — each table's slice edges on `source_id`.
- `gaia-whole-table.ts` — the `Pull`s; `gaia-whole-table-outputs.ts`,
  their `declareOutputs`.
- `refresh-gaia-{hip-xmatch,tyc-xmatch,nss,pulsators}.ts` — one entry per step.
- `gaia-whole-table.test.ts` — replies recorded from ESA on 2026-11-06
  (NSS's on 2026-12-23, the pulsators' on 2027-01-02) for the spot rows and the hard cases (float32 near-ties at six decimals,
  scientific notation, an NSS source with two solutions, an SB2's two velocities): each formats to
  lines of the committed table, byte for byte. The replies are inline, not
  files: a non-code file beside an entry's modules is one of the step's
  inputs ([`step-inputs.ts`](../../util/README.md)), so a fixture there
  would stale the pull when edited.

## Slices

Every table but `vari_cepheid`, whose 15,021 rows fit one query, is asked in `sliced` scope on `source_id`
([Sliced scope](../pull/README.md#sliced-scope)) so that ESA, whose hard
output limit is 50,000 rows, can serve it when ARI is down. At
`GAIA_SLICE_ROWS` (24,000, the Gaia archive's in `../pull/tap/tap-pure.ts`,
shared with the magnitude-sliced pulls) each slice asks 48,001 rows: HIP is 5 slices,
TYC 105, NSS 19, RR Lyrae 12. One TYC slice took 75 s on ESA (2026-11-06).

The edges are `cutEdges` over each committed table's Gaia `source_id`
column (`gaia_source_id` in the two cross-walks) — an integer, so a slice is
a plain range whatever the archive's text collation. The test counts each
committed table into its slices and fails, printing the re-cut edges, when
one outgrows `GAIA_SLICE_ROWS`; a re-cut changes the description and stales
the pull.

## Formats and order

- **Cross-walks:** `angular_distance` is a REAL, written `{fixed: 6,
  float32: true}`; the id columns pass through.
- **NSS:** each orbital element is a DOUBLE and its `_error` a REAL, as are
  `goodness_of_fit` and `significance`, all written as Python wrote them
  (`{repr: true}`, `float32` on the REALs).
- **Pulsators:** the periods (`pf` fundamental, `p1_o` first overtone) and
  `epoch_g` are DOUBLEs, written `{fixed: 8}` and `{fixed: 6}`;
  `epoch_g_error` a REAL, `{fixed: 7, float32: true}`. The smallest error is
  about 1e-6 d, so a coarser cell would print it as zero.
- **Order:** HIP by `hip` as an integer, TYC by `tyc` as text (character
  order), the pulsators by `source_id`, NSS by `source_id` then `nss_solution_type`. 5,926 NSS source_ids
  carry two solutions; which one `scripts/binaries/` reads is its own rule,
  never file order
  ([Gaia NSS: one solution per source](../../binaries/load/README.md#gaia-nss-one-solution-per-source)).
