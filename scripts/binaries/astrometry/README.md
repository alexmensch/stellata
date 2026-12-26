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
                               PARALLAX_VIA, routeAstrometry (one
                               component, a pair side or a standalone row,
                               through the catalogue's three cascades),
                               minRhoPerSource, and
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
`MeasuredAstrometry`: a position at its own epoch (`astrometryVia`, the source
of the place), a parallax (`parallaxVia`, the source of the distance, null
where none answered, with the parallaxes refused on the way), a proper motion,
and `from`, every row the three were read off. The three may come from three
sources. `routePairs` returns the pairs and a map from each to its
`PairAstrometry`; the map's keys are the returned pairs, not Stage 2's.

## The order is the catalogue's

`routeAstrometry` ranks nothing itself. It calls the catalogue's own
cascades, so a star both pipelines measure gets one position, one parallax and
one motion:

| Quantity | Function | Order |
| --- | --- | --- |
| position | `resolveDirection` | [Direction resolution](/scripts/catalog/distance/README.md#direction-resolution) |
| parallax | `resolveParallax` | [The cascade](/scripts/catalog/distance/parallax/README.md#the-cascade) |
| motion, where the position's source states none | `resolvePmRescue` | [What reaches it](/scripts/catalog/distance/pm-rescue/README.md#what-reaches-it-and-where-it-goes) |

The designation-keyed tiers look the component up by the TYC and GJ of its
manifest record (`manifestDesignations`): the record its Gaia source binds,
else the one its HIP names, the HIP being its own or the one its source
cross-matches to (`srcToHip`). V/70A is read only through a row measuring the
record's own star (`lookupGlieseOwnRow`): one whose `Comp` holds every letter
of the record's cell, or an unsplit row for a bare cell
([The join key](/data/gliese/README.md#the-join-key)).

## The binaries-only steps

Each has a reason the catalogue has no counterpart for:

- **A distance is 1/parallax, never a Bailer-Jones posterior.** Stages 4–5
  compare two components' parallaxes and their errors, and a posterior per
  member would give one system several distances.
- **A component with no parallax of its own takes its system's**
  ([System-inherited positions](../multiples/README.md#system-inherited-positions)),
  where the catalogue lends a record its bound sibling's
  (`pair_member_parallax`). Stage 3 never offers that tier.
- **A curated-out Gaia fit is refused wherever it is cited.** A source in
  `astrometry_exclusions.tsv` has no Gaia row, and SIMBAD and CNS5 repeat the
  same fit under a Gaia bibcode, so those values are refused too and the
  component takes its system's place (Sirius B). The catalogue build does not
  read that list: `stellata-hooj.47.3.5`.
- **AT-HYG's position match comes last**
  ([The AT-HYG position fallback](#the-at-hyg-position-fallback)), and only for
  a component no source above places. AT-HYG's own distance is read only for a
  star no shared source reaches, so it cannot hand a refused value back.

## The AT-HYG position fallback

A component the cascade leaves `unresolved` is position-matched against
AT-HYG through Stage 2's `pairPositionMatches`
([The position match](../resolve/README.md#the-position-match)),
with inheritance: a secondary whose own predicted match misses takes its
primary's row, inherited from it as `blend` at ρ = 0, else `partner`. The match says
which star the component is, not where or how far: a component on its
primary's row takes the primary's route, and any other the shared orders over
the row's own Gaia source, else its HIP's (`sourceForHip`), and its HIP,
refusals included. AT-HYG's printed position, motion and
distance (`athyg_position`) stand only for a row those orders do not place.
Such a component binds no source of its own, so a Gaia parallax it borrows
never anchors its system in Stage 5. The matched row becomes the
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
`athyg_match_sibling_claimed_rejected` (this fallback's sibling guard), typed `Stage3Counts` so a key read is a key returned.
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
| `astrometry.parallax.<via>` | every component with a parallax, once, one code per `PARALLAX_VIA` source; its evidence is `from` |
| `astrometry.parallax.refused.<reason>` | each parallax passed over, its `tier` in `params`: below the S/N floor, a larger error than the winner's, or a courier citing a refused publication |
| `astrometry.refused.athyg-match-sibling-claimed` | an AT-HYG fallback match the sibling-identity guard refused, with the `hip:` another letter binds |
| `astrometry.calibration.zero-point.applied` / `.not-applied.<reason>` | every component binding a Gaia row with a parallax, whatever its route: the Lindegren zero-point (`zero_point_mas`), or why the parallax stays as published ([Gaia DR3 parallax calibration](/scripts/catalog/distance/gaia-calibration/README.md)) |
| `astrometry.calibration.inflation.applied` / `.applied.lower-limit` / `.not-applied.<reason>` | the same components: El-Badry's error `factor`, a lower limit where RUWE ≥ 1.4 or the source's closest WDS companion is at ≤ 5″ (`minRhoPerSource`), or why the error stays as published |

Both calibration rows cite the Gaia row as evidence. They record the values
Stage 1 already calibrated, so a route that reads the Gaia row reads the
corrected pair.

`astrometryCounts` folds the `astrometry_*` snapshot keys from the lines, the
parallax sources as `astrometry_parallax_*`,
both unresolved codes into `astrometry_unresolved`. The fallback's refusals
stay in `stage3Counts`' `athyg_match_sibling_claimed_rejected`, a `resolve`
key.

`ASTROMETRY_INVARIANTS` allows an `identifier-bound` row only for the 4 it
names ([Invariants](/scripts/catalog/lineage/README.md#invariants)): one binds
a HIP that HIP2 does not carry, and Sirius B's three an excluded Gaia fit. A new one fails
the build by key, and a fix that clears one fails until it is struck off.

`ASTROMETRY_LINEAGE_BUDGET` pins 3.2 MB and 5 s: the routes, the parallax
sources and the two calibration rows of each Gaia-bound component come to
2,852,677 bytes gzipped on CI, 2,898,691 locally. The 5 s is CI's, off runs
whose diff was refused: 2.39–2.57 s in three (2026-12-23 to 26), and
1.13–2.79 s in seven at 2.37–2.38 MB, before the parallax rows. The spread is up
to about 1.2 s in the invariants or the gzip phase, its cause unverified; `stellata-hhaw.66.2` owns
the mechanism. CI has not timed this stage's diff: `resolve`'s, 1.14–1.62 s
([Resolve lineage](../resolve/README.md#resolve-lineage)), on top of the slowest
run comes to 4.4 s.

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

`astrometry_via` names the position's source. The gates are
[Direction resolution](/scripts/catalog/distance/README.md#direction-resolution)'s:

| Route | The catalogue's tier |
| --- | --- |
| `gaia_nss_systemic` | `gaia_nss_systemic`. The tag tells Stage 4 to prefer NSS orbital elements over ORB6. |
| `hip2_long_baseline` | `hip2_saturated` (Sirius A, α Cen, Algol, Procyon; a Gaia row with no parallax, Castor AB) and `hip2_pm_discrepant`. |
| `gaia_5p` | The same. |
| `gaia_2p` | The same: a position-only row keeps its place, and a parallax from a lower tier places it in depth. |
| `tycho2` / `cns5` / `simbad` | The same. HIP 111293 (22329+5348 A) sits on SIMBAD's position with V/70A's 45.8 ± 3.0 mas. |
| `athyg_position` | None: the binaries-only fallback, pair sides only. The WDS precise coordinate position-matches an AT-HYG row (PM-propagated J1991.25→J2000, then unpropagated for the GJ-anchored rows stored at J2000). |
| `unresolved` | None of them reach the component. |

The close-companion gate reads the **minimum** WDS ρ across every pair row a
source_id participates in (`minRhoPerSource`). A primary that's in both a
tight AB pair and a wide AC pair always takes the tight ρ, so the same
physical star routes the same way on every pair row of its system, on its
standalone row (`Stage3Result.closestCompanion`), and in the catalogue. A
source that will host a Gaia NSS inner pair counts one at 0″: `attachStage3`
founds those pairs once, unplaced, before it routes.

`astrometry_via` is also written to every `multiples.tsv` row in Stage 6, with
a Stage-6-owned extra value, `system_inherited`, for a component with no
parallax of its own. The `athyg_position` route also surfaces the matched
AT-HYG row reference on `ResolvedComponent.athyg`, which Stage 6's name lookup
consults first.
