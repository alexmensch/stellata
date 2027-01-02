# Hipparcos — CCDM cross-reference + HIP2 reduction

Two distinct Hipparcos-derived pulls:

```
hip_ccdm.tsv              ~2.2 MB, LFS. HIP↔CCDM cross-reference +
                          MultFlag — the curated visual-doubles flag.
hip_main_vmag.tsv         ~2.1 MB, LFS. Printed Johnson V and B−V per
                          HIP — the printed tiers of the V-magnitude
                          and ci cascades — plus I/239's own HD number
                          and its component letters (m_hip).
hip2_van_leeuwen.tsv      ~8.5 MB, LFS. Hipparcos-2 reduction —
                          long-baseline astrometry for Gaia-saturated
                          bright primaries.
```

`hip_ccdm.tsv` and `hip_main_vmag.tsv` are two disjoint column slices of
the same VizieR table (`I/239/hip_main`), kept separate because their
consumers and refresh cadences differ.

## `hip_ccdm.tsv`

- **Source**: VizieR `I/239/hip_main` (Hipparcos main catalogue,
  [ESA 1997](/data/papers/index.md#esa1997)). Three-column slice
  (`-out=HIP,CCDM,MultFlag`).
- **Licence**: [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/hipparcos/catalogues), "Credit: ESA"
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).
- **CCDM**: Catalog of the Components of Double and Multiple stars
  ([Dommanget 1994](/data/papers/index.md#dommanget1994)) — the curated pre-WDS register of visual
  doubles. Each Hipparcos row's `CCDM` column carries the
  cross-reference into that catalogue.
- **MultFlag gate**: a star is flagged as a visual double when
  `CCDM` is non-blank AND `MultFlag ∈ {C, G, O}` (component /
  resolved / orbit-known). Blank / `V` / `X` are dropped — these are
  CCDM-listed optical pairs Hipparcos didn't model. Filters out
  Vega-class line-of-sight chance alignments while keeping every
  Hipparcos-confirmed pair (Sirius, Mizar, Castor, α Cen, Albireo, …).
- **Why not TDSC / WDS directly**: TDSC saturates on the brightest
  stars (V ≲ 3); WDS doesn't carry HIP.

Consumed by `scripts/catalog/stages/sorted-stage.ts` (visual-doubles flag
in v6 bit 4) and `scripts/binaries/build-binaries.ts` Stage 2
(CCDM tier of the WDS-component → Gaia source_id cascade). See
[CCDM double-star cross-match](/scripts/catalog/multiplicity/README.md#ccdm-double-star-cross-match) for the gate semantics.

## `hip_main_vmag.tsv`

- **Source**: VizieR `I/239/hip_main`, seven-column slice (`HIP`, `Vmag`,
  `B-V`, `HD`, `m_HIP`, `theta`, `rho`), 118,218 rows — one with a null `Vmag`, 1,281 with a null
  `B-V` (98.9% fill), 98,880 with an `HD`, 11,101 with an `m_HIP` and a `theta` and `rho`. Rounded to 3 dp on write, so the
  committed text does not depend on how the archive prints a float.
- **`m_hip`**: the CCDM letters of the components a double-star entry
  covers (`AB`, `BA`, `AS`, …), **the first being the component the entry's
  astrometry refers to**. Measured, not assumed: on every HIP whose Gaia
  cross-match lands within 0.05″, the match is that first letter's star
  (HIP 84405, 36 Oph, reads `BA` and matches B at 0.015″). CCDM letters
  usually equal WDS's but nothing guarantees it, which is why a reader
  checks the letter against the star Gaia's match lands on
  ([Which witness decides an identifier's star](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it)).
- **`theta`, `rho`** (H63, H64): the second `m_hip` component's position
  angle and separation from the first, as Hipparcos measured them at
  J1991.25; blank where the entry printed none. The binaries' star-to-letter
  assignment matches them against the WDS pair predicted at that epoch to
  read a CCDM letter as WDS's ([The star-to-letter assignment](/scripts/binaries/resolve/assignment/README.md)).
- **The `_vmag` in the filename is historical** and so are the names built
  on it — `pnpm run refresh:hip-vmag`, `refresh-hipparcos-vmag.ts`, the
  `hipVMagEntries` count key. The slice carries both printed columns; the
  parser reading it is `hip-photometry-parse.ts`. Renaming the file would
  rewrite an LFS object and a pinned count key to no consumer's benefit,
  so the name stays and this line is the pointer.
- **Licence**: [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/hipparcos/catalogues), "Credit: ESA"
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).
- **Citation**: [ESA 1997](/data/papers/index.md#esa1997), *The Hipparcos and Tycho Catalogues*.
  `Vmag` and `B-V` are Johnson on the catalogue's own photometric system;
  for a resolved double both are the entry's combined value, which is what
  makes this tier a system blend where a Gaia-derived V is not
  ([Which tiers give a system blend](/scripts/catalog/photometry/README.md#which-tiers-give-a-system-blend--vtierissystemblend)).
- **Role**: the printed tier of two cascades ([§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)).
  `Vmag` serves the V-magnitude cascade for rows whose Gaia photometry is
  missing or outside the [Riello 2021](/data/papers/index.md#riello2021) transform's validity range — <!-- count:build-catalog/brightness-colour.v.printed-hip.gaia-not-applicable -->770<!-- /count -->
  rows in the current build — and <!-- count:build-catalog/brightness-colour.v.printed-hip.brightest-of-dust-dimmed -->2<!-- /count --> stars their own dust dims, whose
  printed V is their brightest reading
  ([Dust-dimmed stars](/scripts/catalog/photometry/README.md#dust-dimmed-stars)). `B-V` serves the ci cascade below the
  synthetic-photometry tier, and is the only **measured** colour reaching
  the rows with no Gaia source at all.
- **Read by**: `scripts/catalog/photometry/` (`resolveVMagnitude` and
  `resolveColourIndex`, via `parseHipPhotometryTsv`) as those tiers, and the
  classic-ID overlay's binding gate (`scripts/catalog/classic-ids/`) — which
  needs a V keyed by a designation the overlay itself carries ([The binding gate](/data/classic-ids/README.md#the-binding-gate)) — and
  `build:binaries` Stage 1's magnitude gate on the HIP cross-walk
  ([What each tier decides](/scripts/binaries/resolve/README.md#what-each-tier-decides)). All share the one parser.
  `scripts/catalog/primaries/primaries-tables.ts` reads the `hip` and `hd`
  columns as I/239's attestation sets — the HIPs the catalogue publishes,
  and the HD numbers it names for them, the route behind `hd:i239` in the
  membership manifest (`scripts/catalog/membership/README.md`).
- **Refresh**: `pnpm run refresh:hip-vmag`.

## `hip2_van_leeuwen.tsv`

- **Citation**: [van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007).
- **VizieR catalog**: `I/311/hip2`.
- **Licence**: *A&A* 2007, not open access: publisher's copyright. ESA also
  serves the catalogue from its archive, whose data are CC BY-NC 3.0 IGO
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).
- **Role**: long-baseline (≈1991.25 epoch) astrometry that complements
  Gaia DR3's 2014–2017 baseline. Two distinct fallback paths in
  `scripts/binaries/build-binaries.ts` Stage 3:
  1. *Gaia-saturated bright primaries* (Sirius A, α Cen, Algol,
     Procyon) — no Gaia 5p row exists; HIP2 is the only astrometry.
  2. *Orbit-corrupted PMs in tight binaries* — when Hipparcos and
     Gaia disagree by >50 mas/yr on a system with min ρ ≤ 5″, HIP2
     is closer to the systemic motion since it averages a different
     window of the orbit.

  The catalog build mirrors both paths as direction-cascade tier 2
  ([Direction resolution](/scripts/catalog/distance/README.md#direction-resolution)), and
  re-derives `dist_src=HIP` rows' distances as 1000/plx at full
  precision when HIP2 reproduces AT-HYG's printed value.

## Refresh

`pnpm run refresh:hip2` →
[`scripts/refresh/vizier/refresh-hipparcos2.ts`](../../scripts/refresh/vizier/README.md);
`pnpm run refresh:hip-vmag` → `vizier/refresh-hipparcos-vmag.ts`. The CCDM slice
has no script — refetch from VizieR by hand when needed.
