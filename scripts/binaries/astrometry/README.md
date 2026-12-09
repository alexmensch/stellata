# Stage 3 — per-component astrometry

The TypeScript Stage 3 of the binaries pipeline: each side of every
`DecomposedPair` Stage 2 bound (`../resolve/`) gets the most trustworthy
astrometric measurement on file, keyed by its pair; `../build-binaries.ts`
calls it. What each route's gate decides, and why:
[What each route decides](#what-each-route-decides); each component's route
as the `astrometry` lineage stage: [Astrometry lineage](#astrometry-lineage).

## Files in this area

```
scripts/binaries/astrometry/
  attach-astrometry.ts         attachStage3 (routePairs, then the NSS
                               inner pairs), Stage3Result, stage3Counts,
                               stage3Rates, and the tallies both they and
                               the report read.
  stage3-report-pure.ts        The build-log lines, read off the result.
  astrometry-lineage-pure.ts   ASTROMETRY_CODES, astrometryLineageLines,
    (+ test)                   astrometryCounts and ASTROMETRY_INVARIANTS:
                               the routes as the astrometry lineage stage
                               (#astrometry-lineage).
  routes-pure.ts (+ test)      ComponentAstrometry, ROUTED_VIA,
                               routeAstrometry (the Gaia / HIP2 / Gliese
                               cascade for one component: a pair side or a
                               standalone row), minRhoPerSource, and
                               routePairs: the cascade over every pair,
                               then the AT-HYG position fallback.
  nss-inner-pairs-pure.ts      synthesizeNssInnerPairs: a component whose
    (+ test)                   own source carries an NSS orbit while its
                               partner is a different source hosts that
                               orbit on a new sub-pair, one outcome per
                               carrier.
  system-anchors-pure.ts       Each WDS system's first measured parallax
    (+ test)                   (with its error) and proper motion.
  astrometry-fixture.ts        Test-only: measured, one clean Gaia 5p
                               component.
```

## The shape of a result

`ComponentAstrometry` is either `unresolved`, carrying nothing, or a
`MeasuredAstrometry`: a position, the measuring catalogue's own epoch
(Gaia J2016.0, HIP2 and AT-HYG J1991.25, V/70A carried to J2000.0), the
parallax and proper motion it states, each null where it states none, and
`from`, the rows they are read off (`gaia-dr3-astrometry:`, `i311:`, `v70a:`
or `athyg:`; the Gliese route over a position-only Gaia row cites both). A
position-only Gaia row with no HIP2 cover stays `gaia_5p` with a null
parallax, so Stage 6 keeps its position. `routePairs` returns the pairs and a map from each to its
`PairAstrometry`; the map's keys are the returned pairs, not Stage 2's.

## The gates are the catalogue's

The RUWE and ipd_frac_multi_peak indicators (`gaia5pUnreliable`) and the
50 mas/yr PM comparison (`hip2PmDisagrees`) are imported from
`../../catalog/distance/`, so a star both pipelines route goes the same way
in each. Only the 5″ companion gate is Stage 3's own: the catalogue has no
pair to measure ρ on.

## The Gliese route

A component neither Gaia nor HIP2 gives a parallax reads the
[Gliese 1991](/data/papers/index.md#gliese1991) V/70A row of the manifest
record holding its HIP, else its Gaia source: the record's own `gl` cell
through `lookupGlieseOwnRow` ([The join key](/data/gliese/README.md#the-join-key)),
indexed at Stage 1 (`buildManifestIndex`'s `hipToGliese` / `srcToGliese`).
Only a trigonometric parallax counts
([The parallax is half the column](/data/gliese/README.md#the-parallax-is-half-the-column-and-the-other-half-is-not-astrometry)).
A component bound to a Gaia position-only row keeps that row's place and
epoch and takes V/70A's parallax and proper motion; one with none takes
V/70A's own B1950 place, carried by its motion to J2000.0 and precessed
(`v70aJ2000At`, `/scripts/catalog/gliese-astrometry-pure.ts`). The motion
is rotated into J2000 with the frame, so its position angle differs from
V/70A's printed one by a fraction of a degree. A row with no V/70A
astrometry and no Gaia row has no place, and the component stays
`unresolved`.

The route reads only a row that measures the record's own star
(`lookupGlieseOwnRow`): one whose `Comp` holds every letter of the record's
cell, or an unsplit row for a bare cell. The rows `lookupGliese` falls back
to otherwise ([The join key](/data/gliese/README.md#the-join-key)) are
refused: a system row not listing the letter, or the **alphabetically first
component**, a different star (GJ 282C would read `Gl 282 A`).

## The AT-HYG position fallback

A component the cascade leaves `unresolved` is position-matched against
AT-HYG through Stage 2's `pairPositionMatches`
([The position match](../resolve/README.md#the-position-match)),
with inheritance: a secondary whose own predicted match misses takes its
primary's row, inherited from it as `blend` at ρ = 0, else `partner`. The matched row becomes the
component's `athyg` when it had none, so `routePairs` returns new pairs; a row with no positive distance is
no parallax, and the component stays `unresolved`. The sibling-identity
guard's refusals come back as `siblingClaimed`, each naming the returned
pair's component and the HIP another letter binds; `attachStage3` freezes the
pairs in place, so those references, and the astrometry map's keys, stay the
result's own.

## The NSS inner pairs

What the pass decides, and its gates, is Stage 1's README's
([Sub-pair synthesis](../load/README.md#sub-pair-synthesis)); the NSS
conversion and regime it gates on are `../orbits/`'s. Each new
`DecomposedPair` is sub-resolution, named one hierarchy level below the
carrier (`A` → `Aa,Ab`, `Aa` → `Aa1,Aa2`), founded on the carrier's Gaia
NSS solutions (its `origin`, every one the file holds for the source), placed at the carrier's position (none when the
carrier has no astrometry), and both its sides take the carrier's
identifiers and its `ComponentAstrometry`. A pair synthesized for
one carrier counts as existing for the next, so two carriers never mint the
same children. A source founding inner pairs in two systems stops the build:
both would share its `gaia-dr3-nss:` lineage key
([Pairs lineage](../README.md#pairs-lineage)).

## System anchors

A pair whose own two sides measured nothing still has a distance: its
system's. `systemParallaxAnchors` (the parallax with its error) and
`systemPmAnchors` each walk the pairs in order and keep, per WDS id, the first side — primary,
then secondary — that measures the quantity, so a later all-unresolved row
reads an earlier row's value. A caller may read each side its own way
(`systemParallaxAnchors`' `read`, Stage 3's measurement by default). Each quantity picks independently, so a
system's parallax and its proper motion can come from different components.
Stage 4 reads the parallax anchor as a pair's distance when neither side
measured one ([The shape of a result](../orbits/README.md#the-shape-of-a-result)); Stage 5's
separation-limit test reads it with its error, through its own reading
([Distrusted Gaia fits](../optical/README.md#distrusted-gaia-fits)), its
common-proper-motion test the PM anchor.

## Counts

The `astrometry_*` routes fold from the astrometry stage's lines
(`astrometryCounts`, [Astrometry lineage](#astrometry-lineage)).
`stage3Counts` returns the other count-snapshot keys this stage completes, each
folded from the result through the one tally helper:
`synthesized_nss_inner_pairs`, which is its own, and the totals
its NSS inner pairs and AT-HYG fallback add to — `wds_pairs_total`,
`decomposing_pairs`, `components_total`, the `resolution_*` tiers (an inner
pair's children inherit their carrier's tier) and
`athyg_match_sibling_claimed_rejected` (Stage 2's position tier plus this
fallback), typed `Stage3Counts` so a key read is a key returned.
`stage3Rates` derives `gaia_resolve_rate`, the share of components bound to a
Gaia source — every `resolution_*` tier but `unresolved`, since each other
tier tags a component only when it binds a source
([What each tier decides](../resolve/README.md#what-each-tier-decides)) —
and `hip2_fallback_rate`, each through
`share`, `no-denominator` on zero components; `stage3Report` logs both,
`n/a` when absent. Every
key is held exactly to the committed snapshot
([Stage 7](../counts/README.md)), so a rate needs no pin of its own: it can
move only if a count does.

## Astrometry lineage

`build:binaries` writes each component's route as the `astrometry` lineage
stage, after `resolve` in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-astrometry-stage)), from
`astrometry-lineage-pure.ts` over the `Stage3Result`, NSS inner pairs
included. Rows are keyed on the component's pair row as `multiples.tsv` writes
it (`multiples:<system_id>/<comp>`, `componentRowKey`), the resolve stage's
key, so trace joins the two; `params` carry its Gaia source, `hip:` and bound
AT-HYG row (`athyg:<id>`).

| Code | Written for |
| --- | --- |
| `astrometry.route.<via>` | every component a route measured, once, one code per measured `ROUTED_VIA` tag, underscores as dashes; its evidence is the rows the values are read off (`from`) |
| `astrometry.route.unresolved.nothing-bound` / `.identifier-bound` | a component no route reached, split by whether it binds a Gaia source, HIP or AT-HYG row |
| `astrometry.refused.athyg-match-sibling-claimed` | an AT-HYG fallback match the sibling-identity guard refused, with the `hip:` another letter binds |
| `astrometry.calibration.zero-point.applied` / `.not-applied.<reason>` | every component binding a Gaia row with a parallax, whatever its route: the Lindegren zero-point (`zero_point_mas`), or why the parallax stays as published ([Gaia DR3 parallax calibration](/scripts/catalog/distance/gaia-calibration/README.md)) |
| `astrometry.calibration.inflation.applied` / `.applied.lower-limit` / `.not-applied.<reason>` | the same components: El-Badry's error `factor`, a lower limit where RUWE ≥ 1.4 or the source's closest WDS companion is at ≤ 5″ (`minRhoPerSource`), or why the error stays as published |

Both calibration rows cite the Gaia row as evidence. They record the values
Stage 1 already calibrated, so a route that reads the Gaia row reads the
corrected pair.

`astrometryCounts` folds the `astrometry_*` snapshot keys from the lines,
both unresolved codes into `astrometry_unresolved`. The fallback's refusals
stay in `stage3Counts`' `athyg_match_sibling_claimed_rejected`, a `resolve`
key that sums Stage 2's refusals with them.

`ASTROMETRY_INVARIANTS` allows an `identifier-bound` row only for the 4 it
names ([Invariants](/scripts/catalog/lineage/README.md#invariants)): one binds
a HIP that HIP2 does not carry, and Sirius B, with its sub-letters Ba and Bb,
a Gaia source the astrometry pull lacks. A new one fails
the build by key, and a fix that clears one fails until it is struck off.

`ASTROMETRY_LINEAGE_BUDGET` pins 2.85 MB and 2 s: 188,343 rows, 97,092 of
them the two calibration rows of 48,546 Gaia-bound components, came to
2,425,975 bytes gzipped in 778 ms, diffing against a baseline (2026-12-09).

## Choices the outputs rest on

- **`minRhoPerSource` reads `findOwningPair`'s row**, the first of the
  discoverer's rows naming the letter on that side, as Stage 2 does
  ([Choices the outputs rest on](../resolve/README.md#choices-the-outputs-rest-on)).
- **The fallback's matches are all found before any is applied.** Each
  component's skip reads only its own route, so the order they apply in
  changes nothing.
- **NSS carriers are taken in pair order, primary then secondary**, the
  first of equal depth kept, then synthesized in (WDS id, numeric source_id)
  order.

## What each route decides

Once a component has a Gaia source_id (or a bare HIP), Stage 3
(`routes-pure.ts`) picks the most trustworthy
astrometric measurement for it. Routes in `ROUTED_VIA`:

| Route | Gate |
| --- | --- |
| `gaia_nss_systemic` | The source_id has an `nss_two_body_orbit` row AND its Gaia 5p solution is flagged unreliable (`ruwe > 1.4` OR `ipd_frac_multi_peak > 2%`). Gaia DR3's `gaia_source` table refits these stars to the centre of mass, so the same row's values surface with the NSS provenance tag, telling Stage 4 to prefer NSS orbital elements over ORB6. |
| `hip2_long_baseline` (orbit-corrupted PM) | The system has any pair with min ρ ≤ 5″ AND `|pmRA_gaia − pmRA_hip2| > 50 mas/yr` OR same on Dec. Hipparcos averages a different window of the orbit than Gaia's 2014–2017 mission baseline; for bright close binaries with both available, HIP2 is closer to the systemic motion. |
| `gaia_5p` | Default. The 5p row is clean and no orbit-correction signal fires. |
| `hip2_long_baseline` (Gaia-saturated) | The component has no usable Gaia parallax — either no Gaia source resolved at all (Sirius A, α Cen, Algol, Procyon) or the Gaia row exists with ra/dec but `parallax=NULL` because Gaia couldn't fit a 5p solution (Castor STF1110 AB). HIP is known and HIP2 covers it; HIP2 is the only parallax source available. |
| `gliese_trigonometric` | No usable Gaia parallax and no HIP2 row, and the component's manifest record names a V/70A row with a trigonometric parallax ([The Gliese route](#the-gliese-route)). 22329+5348 A (Gl 863.1 A, 45.8 ± 3.0 mas); GJ 1245 A over its Gaia position-only row. |
| `athyg_position` | Post-pass after the Gaia / HIP2 / Gliese cascade, pair sides only. For components still `unresolved`, the WDS precise_coord position-matches an AT-HYG row (dual-epoch: PM-propagated J1991.25→J2000 then unpropagated for GJ-anchored rows that store ra/dec at J2000). Position comes from the row's stored ra/dec; parallax = 1000/dist_pc. Canonical case: ξ UMa — Gaia source absent from `gaia_dr3_astrometry.tsv` (G≈4.3 saturated), HIP 55203 absent from the committed HIP2 TSV, but AT-HYG carries the GJ-anchored distance 10.42 pc. |
| `unresolved` | None of Gaia 5p, HIP2, V/70A, or the AT-HYG position-match reach the component. |

The HIP2-discrepancy 5″ gate runs against the **minimum** WDS ρ across
every pair row a source_id participates in. A primary that's in both a
tight AB pair and a wide AC pair always takes the tight ρ, so the same
physical star routes through HIP2 consistently across every pair row of
its system, never differently per row.

Stage 3 reports per-route counts in build log order. `astrometry_via` is
also written to every `multiples.tsv` row in Stage 6 (with a Stage-6-owned
extra value, `system_inherited`, for components that inherit a
system-anchor position because their own row resolved to `unresolved`).
The `athyg_position` route also surfaces the matched AT-HYG row reference
on `ResolvedComponent.athyg`; Stage 6's photometry / proper-name
lookup consults that reference first, ahead of the gaia / HIP indexes,
so AT-HYG-HD-only rows still surface their absmag / spect / proper name.
