# MSC — Tokovinin's Multiple Star Catalog

Three TSVs from VizieR `J/ApJS/235/6` (author-updated edition — orbit
rows carry post-2018 references like `Tok 2023`). Curated hierarchies
of ≥3-component stellar systems: per-pair observing status, per-side
photometry + spectral types, and orbital elements including the
spectroscopic subsystems ORB6 and Gaia NSS never cover (AR Cas Aa,Ab,
ν Sco Aa1,Aa2).

```
msc_systems.tsv     One row per pair in a hierarchy (14.6k). prim/sec/
                    parent labels + obs_type, period, separation, PA,
                    per-side Vmag + SpT + mass estimates with their
                    codes (#mass-codes).
msc_orbits.tsv      Orbital elements per pair (4.6k): per + per_unit
                    (d/y; ~16 rows blank), t0 (Besselian year OR
                    JD−2,400,000 — no unit flag; consumers disambiguate
                    by magnitude), e, a_arcsec, node_deg (Ω),
                    longp_deg (ω), incl_deg (i), K1/K2/V0 for SBs.
                    Visual orbits carry the full set; spectroscopic
                    subsystems carry P/T/e/ω/K1 with no i, a, or Ω.
msc_components.tsv  Per-component rows (12.5k): SpT, V/B mags,
                    separation from the main component, HIP/HD, plx.
msc_orbits_corrections.tsv  Hand-curated: K1 and K2 of four rows that sit on
                    the wrong stars, each with what the MSC prints and its
                    evidence
                    (/scripts/util/tsv/README.md#cell-corrections).
```

## Mass codes

`mass1_code` / `mass2_code` say how each mass was estimated
([Tokovinin 2018](/data/papers/index.md#tokovinin2018), Table 2 note e):
`r` the original publication, `v` absolute magnitude, `a` spectral type or
colour, `s` the sum over a subsystem, `q` the primary's mass and the mass
ratio of a double-lined binary, `m` **the least the secondary of a
single-lined binary can be**. The note does not define `k` (42 secondaries)
or `-` (no mass, but for one row). `parseMscSystems` gives a row with an `m` no masses: a lower limit is not
an estimate.

## Observing codes

`obs_type` is a comma-separated list of how the pair was found
([Tokovinin 2018](/data/papers/index.md#tokovinin2018), Table 3): `C[mhrp]` a
common-proper-motion pair and the criteria it meets, `c` a wide pair of
uncertain status, `v` / `o` resolved, `V` a visual orbit, `a` / `A`
astrometric without / with an orbit, `s` / `s2` and `S1` / `S2` spectroscopic
without / with one, `e` / `E` **an eclipsing pair**, `E*` **eclipse time
variations**, `X[mhrp]` spurious. `E*` is not an eclipsing pair: its companion
was found by the timing of another pair's eclipses. A `?` marks an uncertain
pair (Sect. 3.6).

## Label convention — NOT raw WDS letters

`prim` / `sec` / `parent` / `syst` are [Tokovinin 2018](/data/papers/index.md#tokovinin2018)'s hierarchy
labels.
Top-level letters match WDS, but subsystems are re-labelled: a union
label names a pair treated as one object (`Aab` = the Aa+Ab pair), and
sub-labels shift one level relative to WDS where MSC subdivides deeper
(ν Sco: MSC `Aab,Ac` is WDS `Aa,Ab`; MSC `Aa,Ab` is WDS `Aa1,Aa2`).
`parent` is the union label a pair constitutes (`*` = system root;
`t` / `X` = non-hierarchical or unattributed ties — unmappable).
`scripts/binaries/load/msc-pure.ts` (`mapMscLabels`) converts labels to WDS tokens by walking
each system's parent tree top-down; consumers never join on the raw
labels.

## Provenance

- **Citation**: [Tokovinin 2018](/data/papers/index.md#tokovinin2018) (updated MSC).
  Maintained by the author; VizieR copy tracks updates.
- **VizieR**: `J/ApJS/235/6` (`systems`, `orbits`, `catalog` tables),
  over `scripts/refresh/pull/tap/tap-pure.ts`'s `VIZIER`: CDS, or a mirror of it
  when CDS is unreachable. The stamp (`data/stamps/refresh-msc.json`,
  `answeredBy`) names which answered.
- **Retrieved**: 2026-07-11; re-pulled from CfA 2026-11-15, same rows, and
  2026-12-23, adding the two mass-code columns with no existing cell changed.
- **Licence**: AAS copyright (*ApJS* 2018, not open access); reuse needs
  permission through IOP Publishing
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)). Cite
  [Tokovinin 2018](/data/papers/index.md#tokovinin2018).

## Consumed by

- `scripts/binaries/build-binaries.ts` Stage 1/2 (inner-pair synthesis
  for MSC orbits with no WDS pair row), Stage 4 (`msc` orbit route,
  sub-resolution pairs only), Stage 6 (per-component `spect` tier
  `msc`; pair `dmag`/`mag_pri`/`mag_sec` fill where WDS has none; the mass
  ratio q from K1/K2, then the pair-side masses, off the row whose period is
  the drawn orbit's).
- `scripts/catalog/build-catalog.ts` — `msc_systems.tsv`'s observing codes and
  periods, for which companion eclipses an eclipsing star
  (`scripts/catalog/companions/eclipsing-pair/`).

## Refresh

`pnpm run refresh:msc` → `scripts/refresh/vizier/refresh-msc.ts`
([Whole-table VizieR pulls](/scripts/refresh/vizier/README.md)).
