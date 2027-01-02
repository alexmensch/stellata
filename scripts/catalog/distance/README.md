# Distance refinement and de-extinction

Direction resolution, build-time de-extinction, and the multi-layer
distance-override stack that refines the parallax cascade's inverted
distances.

Six subfolders carry their own topic and their own README: `parallax/`,
which owns the measured parallax every distance inverts; `gaia-calibration/`,
the published zero-point and error inflation of a Gaia DR3 parallax; `refinement/`, the
override stack above it and the authoring discipline for adding a layer
(read it before touching the stack); the space-motion velocity's two
fall-backs, `radial-velocity/` and `pm-rescue/`; and `dust/`, the build-time
de-extinction and its cancellation invariant with the runtime march. This
one owns the direction assembly, and the proper motion each direction tier
supplies alongside its own position.

## Files in this area

```
scripts/catalog/distance/
  direction-cascade.ts (+ test)   Per-row sky-direction resolution cascade
                                  (which position source wins, and the
                                  precision each carries). Its tiers' Gaia,
                                  HIP2 and NSS rows are read in ../sources/.
  velocity.ts (+ test)            The space-motion velocity assembly
                                  (velocityPcPerYr), its km/s ↔ pc/yr
                                  conversion, the sanity ceiling and escape
                                  threshold, and VelocityVia — which
                                  catalogue supplied the PM.
  space-motion.ts (+ test)        One star's motion from the cascades:
                                  resolveProperMotion (the direction tier's,
                                  else pm-rescue/'s), the only maker of a
                                  ResolvedProperMotion
                                  (#one-motion-per-star), resolveStar (a
                                  star's direction and that motion off its own
                                  identifiers), positionOnMotion, and the two
                                  further steps a record and a companion's
                                  mint take (ownMotionFrom):
                                  keptRadialVelocity (a term past the ceiling
                                  dropped) and spaceMotion (the clamp, and whether it is measured).
  gaia-distrust.ts (+ test)       `gaiaHas5pSolution`, `gaiaRowIs2p`,
                                  `gaia5pUnreliable` (with its RUWE and
                                  ipd_frac_multi_peak thresholds, which the
                                  anchor grade and the binaries'
                                  Stage 3 reuse) and
                                  `isGaiaCatalogueBibcode` — one predicate per
                                  way this build refuses a Gaia value on a
                                  blended row — and `refusedPublicationCited`, the one skip
                                  rule every courier tier calls (parallax, PM
                                  rescue, rv). Both terms of the velocity
                                  import them, so the radial and the tangential
                                  distrust a row for the same reason and a DR4
                                  release is one edit. `gaiaRowIs2p` is the
                                  condition both skip rules gate on, and reads
                                  a record with no Gaia row as NOT 2p — there
                                  is no fit behind it to distrust. Cascades
                                  hand `gaiaRefusals` the Gaia row itself, so
                                  2p is derived there and nowhere else.
  closest-companion-pure.ts       closestCompanionBySource: each Gaia source's
    (+ test)                      smallest separation, which the close-companion
                                  gate reads in both builds.
  parallax/                       The measured parallax every distance inverts
                                  — the cascade, its two precision constants,
                                  the bound-sibling index, and the two ledgers
                                  the build commits (/docs/catalog-driver.md#61-record-parity parked rows and the
                                  SIMBAD-sourced exclusion list). Its own
                                  README; refinement/'s override stack sits
                                  above it.
  gaia-calibration/               The Lindegren 2021 zero-point and El-Badry
                                  2021 error inflation of a Gaia DR3
                                  parallax, each range a state, and the
                                  calibrated row both builds load. Its
                                  own README.
  refinement/                     The override stack — Bailer-Jones, the LMC
                                  kinematic snap, the bounded-scope cutoff —
                                  its authoring discipline, and the
                                  post-build distance-regression check. Its
                                  own README.
  pm-rescue/                      The proper motion for a row whose direction
                                  tier carries none, carrying both the velocity
                                  and that tier's epoch advance. Its own README.
  radial-velocity/                The radial-velocity cascade and the
                                  Gaia-bibcode skip rule, with its own
                                  README.
  placement-lineage-pure.ts       Placement as a lineage stage: its codes,
    (+ test)                      the Placement each manifest row's walk
                                  hands on, its one serialiser (rows, or
                                  their lines), the parked ledger as a
                                  view of its park rows
                                  (#placement-lineage), and the one place
                                  each shipped tier is read off a placed
                                  row's layers: shippedDistVia,
                                  shippedVelocityVia, radialVelocityApplied.
  placement-counts-pure.ts        Placement's two count blocks — its codes'
    (+ test)                      fold, and placement-derived's shipped
                                  tiers — and their build-log summary
                                  (#placement-counts).
  dust/                           Build-time de-extinction against the
                                  dust grid of Edenhofer 2024
                                  (/data/papers/index.md#edenhofer2024), and
                                  the invariant tying it to the runtime
                                  march. Its own README.
```

## Direction resolution

`direction-cascade.ts` resolves every row's sky direction on ICRS axes at
the J2016.0 scene epoch — every tier propagates its own solution there, so
the epoch of the output is the scene's, never the source's — through the
one trust cascade, which the binaries' Stage 3 calls too
(`scripts/binaries/astrometry/routes-pure.ts`). Its thresholds
(RUWE > 1.4, ipd_frac_multi_peak > 2%, |ΔPM| > 50 mas/yr, companion ≤ 5″):

| Route | Gate | Rows |
| --- | --- | --- |
| `gaia_5p` | Default: the row resolves to a source_id with a 5p row (`data/gaia/gaia_dr3_astrometry.tsv`, J2016.0) and non-null parallax. | ~<!-- count:build-catalog/placement.direction.gaia-5p k4 -->930.4k<!-- /count --> |
| `gaia_2p` | The fall-through for a 2p position-only Gaia row with no HIP2 cover: the Gaia position, no proper motion of its own. | <!-- count:build-catalog/placement.direction.gaia-2p -->373<!-- /count --> |
| `gaia_nss_systemic` | Source has an NSS two-body orbit AND the 5p fit is flagged unreliable (RUWE / ipd). Same Gaia row values — DR3 refits `gaia_source` to the centre of mass for NSS sources — the tag carries provenance parity with Stage 3. | ~<!-- count:build-catalog/placement.direction.gaia-nss-systemic k3 -->32.1k<!-- /count --> |
| `hip2_saturated` | No usable Gaia parallax (no source_id, no 5p row, or parallax NULL) and HIP2 covers the HIP. The Gaia-saturated bright set: Sirius, Vega, α Cen, Capella, … (J1991.25). | ~<!-- count:build-catalog/placement.direction.hip2-saturated k2 -->2k<!-- /count --> |
| `hip2_pm_discrepant` | Gaia 5p present, a companion within 5″ ([the close-companion gate](#the-close-companion-gate)), and the Gaia and HIP2 PMs disagree by > 50 mas/yr on either axis — orbit-corrupted 5p PM; HIP2's long baseline is closer to systemic. | ~<!-- count:build-catalog/placement.direction.hip2-pm-discrepant -->42<!-- /count --> |
| `tycho2` | No Gaia astrometry row AND no HIP2 row, but the record carries a TYC. Tycho-2's **mean** position (`ra_mdeg`/`de_mdeg`), which the catalogue states at J2000. | <!-- count:build-catalog/placement.direction.tycho2.mean -->68<!-- /count --> mean, <!-- count:build-catalog/placement.direction.tycho2.photocentre -->4<!-- /count --> photocentre, <!-- count:build-catalog/placement.direction.tycho2.observed -->8<!-- /count --> observed |
| `cns5` | The above, with no TYC but a `gl` CNS5 carries. CNS5's own coordinates, advanced from the row's own `pos_epoch`. | <!-- count:build-catalog/placement.direction.cns5 -->3<!-- /count --> |
| `simbad` | The bottom tier: SIMBAD's bibcoded J2000 coordinates advanced 16 yr on its own bibcoded PM. Gl 863.1A is the corpus exemplar, and the tier's worst mover at 1372 mas/yr. | <!-- count:build-catalog/placement.direction.simbad -->75<!-- /count --> |
| `curated` | Sol alone — it carries no identifier any tier above can key on, so its curated record ([Curated records](../record/README.md#curated-records)) supplies the solution. The vector is arbitrary and unobservable: Sol's distance is zero, so the walk multiplies it to the origin whatever it points at. | <!-- count:build-catalog/placement.direction.curated -->1<!-- /count --> |

Epoch propagation advances the measured unit vector to the
`CATALOG_SCENE_EPOCH` (J2016.0) along the local east/north tangent basis
and renormalises; its accuracy budget is
[Proper-motion accuracy](/src/astro-core/README.md#proper-motion-accuracy).
Gaia rows are native J2016.0 → a zero-Δt no-op. The full tuple, radial
velocity included, belongs to future current-epoch propagation.
μ_α* inputs are the cos δ-applied rates straight from the tier — never
divide by cos δ.

<a id="the-close-companion-gate"></a>**HIP2's motion displaces a disagreeing Gaia one only beside a close
companion** (`HIP2_COMPANION_SEPARATION_ARCSEC`, 5″): an orbit is what corrupts
a Gaia 5p motion, and without one the disagreement is HIP2's own bad solution.
Tycho-2's proper motion, a third measurement, says so (2026-12-23): Gaia's is
the nearer to it on 27 of 34 stars with no companion that close, HIP2's on 15
of 26 with one. Both pipelines take each source's smallest
separation through `closestCompanionBySource`: the catalogue over
`multiples.tsv`'s rows, Stage 3 over the pairs it is about to route, a source
hosting a Gaia NSS inner pair at 0″ in both.
The parallax is a separate choice ([The parallax cascade](parallax/README.md#the-cascade)).

**Every tier states its own epoch, and it is measured rather than assumed.**
The two Tycho-2 cells were the trap: `ra_mdeg` is stated at J2000 while
`ep_ra`/`ep_de` date the OBSERVATIONS behind it, and `ra_icrs` is the observed
position, each coordinate at the date in `ep_*_icrs_since_1990` — so reading
the wrong pair of epochs over-advances the row by decades. [Which position to propagate from](/data/tycho2/README.md#which-position-to-propagate-from)
carries the measurement, and
[the epoch each source states](../measured-position/README.md#the-epoch-each-source-states)
is written once, there.

**`resolveDirection` selects a solution; it does not advance one.**
`DirectionSolution` carries the tier's measured position, its epoch and its own
motion; `resolveProperMotion` settles the motion the star ends up on.

<a id="one-motion-per-star"></a>**One motion per star, made in one place.** A
star's position and its velocity read one motion, and so do the binaries
pipeline's matches: a Gaia source with no motion of its own is matched on the
motion its star ships with. `resolveProperMotion` (`space-motion.ts`) and, for a curated record, `motionAsCurated` are
the only makers of a `ResolvedProperMotion`, whose type carries a key no other
module can write. `positionOnMotion` takes nothing else, and the record walk,
Stage 3's `MeasuredAstrometry.position`, the manifest stars and
`motionlessSources` all put their positions on a motion through it. A
`MeasuredPosition` can still be built with any motion by hand, as each source's
own is; `tests/source-ranking.test.ts` lists every module that reads two
sources' motions. The one input that
can differ is the companion separation: the catalogue and Stage 3 know it,
Stage 2 runs before any pair is bound and does not, so it matches the stars
[the close-companion gate](#the-close-companion-gate) moves to HIP2's motion
on Gaia's.

It returns the shared cascade shape (`../cascade-result.ts`): the tier and its
`DirectionSolution`, or `none` — the `no_position` park. A Gaia solution the
cascade passes over is a refusal on the result: `pm_disagrees_with_hip2` on a
`hip2_pm_discrepant` row, `no_5p_solution` on a 2p row HIP2 covers.

| Tier | Epoch of the position it reads |
|---|---|
| `gaia_5p` / `gaia_2p` / `gaia_nss_systemic` | J2016.0 — a zero-Δt no-op |
| `hip2_*` | J1991.25 |
| `tycho2` | J2000, not `ep_ra`/`ep_de` — **measured**: [Which position to propagate from](/data/tycho2/README.md#which-position-to-propagate-from) |
| `tycho2`, `pflag='X'` rows | the observed cell's own, RA and Dec apart (J1991.25 on the supplement) — no mean solution exists, so it is the only position the row has. Their PM comes from `pm-rescue/` instead, and advances this position like any other. Their code is `placement.direction.tycho2.observed`. |
| `cns5` | the row's own `pos_epoch` (2016.0 on 5,244 rows, 2000.0 on 406, 1991.25 on 138, 2015.5 on 36, 2016.55 on 3) |
| `simbad` | J2000.0 — **measured, not assumed**: over the 673 catalogue rows carrying both a SIMBAD position and a Gaia PM above 500 mas/yr, SIMBAD's position matches the Gaia one back-propagated to J2000 to a median 0.000″, and not one row is closer to J2016 |

Retiring the printed cell is what bought this: the tier it replaced held
AT-HYG's ra/dec unpropagated, and the worst case in the cohort (Gl 863.1A)
was **49.2″** from the star's J2016 place — 27.3″ because the printed cell
was not really J2000 to begin with, plus 22.0″ of genuine propagation.

Every tier's table is a required input: a missing or unsmudged file fails
the read ([Declaring a source](../../util/sources/README.md#declaring-a-source)),
and the per-route build-counts pins (`placement.direction.gaia-5p` … `placement.direction.curated`)
hold each tier's share.

The sky-position regression corpus (`sky-position-corpus.tsv` +
`/tests/integration/sky-position.test.ts`) pins the canonical high-PM set (Barnard's,
Kapteyn's, Groombridge 1830, 61 Cyg A/B, Keid) plus one row per non-Gaia
tier — Sirius + Vega for hip2_saturated, **Gl 863.1A** (HIP 111293, no
Gaia source and absent from HIP2) for simbad, which ξ UMa vacated when
its backfilled source_id reached a Gaia row. Every position is now the
**J2016.0** one: the corpus no longer carries an unpropagated row, and
Gl 863.1A's was re-pinned 49.2″ when its tier changed. At J2016.0 the
Gaia tier is a zero-Δt no-op, so those rows are a placement /
tier-routing pin — a wrong source or xyz-assembly sign shows up as tens
of arcsec. The propagation formula itself (PM sign / cos δ /
Δt-direction) is exercised by the 24.75-yr HIP2 tier and pinned
independently against SIMBAD J2000 in `direction-cascade.test.ts`.

**[§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)'s validation-independence rule has nothing to exclude here.** It
bites where a SIMBAD tier and a SIMBAD-based validator meet the same
field, and no validator reads a position: `simbad_sample.tsv` carries
`ra` / `dec` / `pmra` / `pmdec` columns, but `validate-simbad-sample.ts`
compares distance alone and the build-time regression check compares a
parallax-derived distance. So the <!-- count:build-catalog/placement.direction.simbad -->75<!-- /count --> simbad-tier rows verify themselves
against nothing. That changes when the distance cascade takes its own
SIMBAD tier, under validators that do check distance.

**<!-- count:build-catalog/placement.direction.tycho2.photocentre -->4<!-- /count --> tycho2 rows are a photocentre, not a star.** `pflag='P'`
means Tycho-2's mean solution is the blended light-centre of a double it
never split, so the position is the pair's, and
`placement.direction.tycho2.photocentre` is its code. It is counted rather than gated for the same reason the V
tier's out-of-range colour is: nothing sits below this tier for a TYC-keyed
row, so refusing the position would cost the record rather than improve it.
The same row's V is marked a system blend
([Which tiers give a system blend](../photometry/README.md#which-tiers-give-a-system-blend--vtierissystemblend)).

**The tycho2 tier's corpus row is HD 14039**, reached through the `hd:` ref
kind — its records are by construction the ones Gaia and HIP2 both miss, and not
one of the 41 carries a HIP, a Gaia source_id or a proper name, so the other
three ref kinds cannot name one. It is the tier's highest-PM member, which is
what makes it the row that pins the epoch.

## Space-motion velocity

Each record carries a space-motion velocity (`vx/vy/vz`, pc/yr, equatorial
Cartesian) alongside its J2016.0 position. Positions stay at the fixed
scene epoch on disk; the runtime epoch-advance pass
(`src/client/loaders/epoch-advance-pure.ts`) reads these once at load to
propagate every position to `getT()`. Full design:
[Current-epoch star positions](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t).

`velocityPcPerYr` (`velocity.ts`) assembles
`v = v_r·û + d·MAS_TO_RAD·(μ_α*·ê + μ_δ·n̂)` from the tier solution
`resolveDirection` selected (`DirectionSolution.position`), so position
and velocity come from one astrometric solution wherever that solution states
both. Where it states only a position, the PM comes from a designation-keyed
tier instead — and carries that position to the scene epoch as well as the
velocity, so the two still read one motion. The pairing rests on both
quantities describing the same object:
[Why an owned PM on a blended row is admissible at all](pm-rescue/README.md#why-an-owned-pm-on-a-blended-row-is-admissible-at-all).
The
east/north tangent basis is `equatorialTangentBasis`
(`src/astro-core/equatorial-basis.ts`), shared with `directionAtEpoch`,
`companion-promotion.ts`'s sep+PA projection, and the runtime's Tier-1
sky→ICRS orbit projection. μ_α* is cos δ-applied — never divide by cos δ.

Velocity source per row (pinned in build-counts as `velocity*`):

| PM source | Rows routed |
| --- | --- |
| Gaia DR3 5p PM | gaia_5p / gaia_nss_systemic tiers |
| HIP2 PM | hip2_saturated / hip2_pm_discrepant tiers |
| Tycho-2 PM | tycho2 tier, plus the rescue cascade |
| CNS5 PM | cns5 tier, plus the rescue cascade |
| V/70A PM | the rescue cascade alone |
| SIMBAD bibcoded PM | simbad tier, plus the rescue cascade |

**A tier with no PM of its own does not end the search.** The rows whose
direction tier carries none — Gaia 2p solutions, Tycho-2 rows with no mean
solution — re-key on the record's own designations through
`pm-rescue/`. `velocityZero` is what survives that: Sol, the rows the ceiling
clamps, and those the rescue leaves, before promotion's system-motion pass
([What reaches it](pm-rescue/README.md#what-reaches-it-and-where-it-goes)). The rescued motion then advances
the tier's position too (`positionOnMotion`), so a Tycho-2 row stating only its
observed position does not track its rate from a place some 24 years stale;
a Gaia row is already at J2016.0 and does not move.

`placement.velocity.above-escape` moved when the rv cascade took its SIMBAD tier — a
published-but-wrong velocity is what these thresholds are for, and which rows
moved is recorded in [The sanity thresholds](radial-velocity/README.md#the-sanity-thresholds-are-the-filter-on-a-bad-simbad-value).

Radial velocity comes from its own cascade — Gaia DR3 `radial_velocity` on a
row with a 5p solution, else a bibcoded SIMBAD `rvz_radvel`
(`radial-velocity/README.md`) — and is zero where neither tier
carries one. The 5p condition is the same one the PM rescue turns on: a 2p
row's RVS spectrum is as blended as its astrometry, and both cascades read it
off `gaia-distrust.ts`. A record at the **origin** (Sol, whose parallax
resolves `curated`) has its velocity forced to exactly zero (the advance pass
must leave the world origin fixed).

**Sanity ceiling + escape-velocity ratchet.** `v = d·μ` inflates a noisy
sub-arcsec/yr PM on a faint distant star into thousands of km/s, and a bad
`rv` cell shows up as a nonphysical radial term. Three tracked thresholds
guard this:

- A radial term that alone exceeds `VELOCITY_SANITY_CEILING_KM_S` is dropped
  **before** assembly (`radialTermExceedsCeiling`), leaving the row's measured
  PM intact — the clamp below would otherwise take a real proper motion down
  with a bad velocity. Counted `placement.rv.rejected-above-ceiling` and logged per star;
  [The sanity thresholds](radial-velocity/README.md#the-sanity-thresholds-are-the-filter-on-a-bad-simbad-value) carries the
  case that fixed the rule.
- `VELOCITY_SANITY_CEILING_KM_S` (1500, ~3× escape): a hard clamp — the
  velocity is zeroed (kept at J2016.0, same as no-PM rows) so the star
  doesn't streak under the advance. Counted `placement.velocity.clamped` (a subset of
  `velocityZero`); each clamped star is logged at build time.
- `GALACTIC_ESCAPE_VELOCITY_KM_S` (550): a **ratchet, not a clamp**. Unbound
  stars are genuinely exceptional (a handful of proven hypervelocity stars
  Galaxy-wide), so a large above-escape population is almost all artifact —
  but these rows are KEPT (a proven escaper must survive) and counted
  `placement.velocity.above-escape`, pinned in build-counts so the artifact tail stays
  visible. The count is the walk's: system distance coherence scales the
  velocity of a record it moves, and refuses only a move past the ceiling
  ([System distance coherence](../multiplicity/README.md#system-distance-coherence)). A drift forces review; a proven genuine escaper gets whitelisted
  rather than silently dropped. Finer per-row PM-S/N + RV-sanity filtering
  is future work (`stellata`-tracked).

**Pair coherence.** A bound pair's components share one systemic velocity;
otherwise the epoch-advance shears a *static* (Tier-3) pair apart. The
load-bearing guarantee here: a promoted companion inherits its anchor
primary's velocity at mint time (`companion-promotion.ts`), and any member of a
system left with no measured motion takes its nearest moving member's
([System motion](../companions/post-passes/README.md#system-motion)). A systemic-velocity post-pass additionally blends the
renderable-orbit pairs the build resolves (lone pair →
`v_sys = (1−q)·v_p + q·v_s`; hierarchy → root-anchor velocity). Tier-1/2
offsets are elements-owned (`BinaryOrbitField` repositions the secondary
from the primary each frame), so their baked velocities never affect the
render. A static pair whose members both measured a motion keeps both; how far
those shear is [Current-epoch star positions](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t),
and one velocity for them is `stellata-zau1`.

### The escape-speed threshold departs from its source

`GALACTIC_ESCAPE_VELOCITY_KM_S` is 550 against the 533 +54/−41 km/s of
[Piffl 2014](/data/papers/index.md#piffl2014), which is in the Galactic rest frame; the count compares it
against heliocentric space velocities. Nothing records why, and the value
and frame are an open decision (`stellata-uadc.69.13`).

## The proper-motion rescue cascade

The direction cascade leaves without a PM the rows on a Gaia 2p
(position-only) solution with no HIP2 cover and those on a Tycho-2 row with no
mean solution. `pm-rescue/` re-keys them on the record's own designations rather
than shipping them static. Its README carries the routing, why an owned PM on a
blend is admissible at all, and what the Gaia-bibcode skip rule costs.

**The rescued motion advances the position as well as the velocity**, through
the same `positionOnMotion` every tier's own PM goes through, so no row tracks a
rate from a place its tier left stale. [The rescued motion advances the position too](pm-rescue/README.md#the-rescued-motion-advances-the-position-too)
carries the check that says it lands right, and [Whether the rescuing
source should supply the position too](pm-rescue/README.md#whether-the-rescuing-source-should-supply-the-position-too--no) records why it does not.

`velocityVia` credits the catalogue rather than the route to it, so
`velocityTycho2Pm` counts this cascade's rows alongside the direction tier's.

## Placement lineage

`build:catalog`'s record walk is the stage after membership in the
[lineage](../lineage/README.md) contract (`placement-lineage-pure.ts`).
`readStars` hands on one `Placement` per manifest row, keyed on its origin key: each step the walk
ran, in walk order, up to the park that stopped it or the record it shipped.
`placementLineageRows` serialises it through an exhaustive `switch`, and
`placementLineageLines` turns those rows into the lines the build keeps
([Storage and cost](../lineage/storage/README.md)):

- every step writes its outcome code and its refused candidates, the
  candidate's tier in `params`; a refusal code names the rule, never the tier;
- parallax always, then `deferred.binary-component` for a row deferred to the
  companion carrying its Gaia source as its own, or `deferred.bridged-component`
  alone for one a same-as edge names as a companion
  ([Per-row pipeline](../parse/README.md#per-row-pipeline)), effect `none`;
- otherwise direction too, then the park for a parked row; a placed
  row adds the PM rescue where it ran, Bailer-Jones where it fired, the LMC
  step inside the LMC cone (the snap, or the gate that refused it), its
  radial velocity, and the speed band where the velocity passed the escape
  velocity or the sanity ceiling;
- a fact a count needs is a code of its own, never a `params` read: the
  Tycho-2 solution the direction tier read, whether a static row's only
  motion was refused, a Gaia rv's error band, a SIMBAD rv's citation;
- each row cites, as evidence, the source rows its cascade read
  (`CascadeResult`, `../cascade-result.ts`), and no measured value;
- the four park codes declare effect `park`, so a SID the build stops
  producing stays in the ledger, absent.

A park row carries the manifest's five identifier cells in `params`, since
those cells are the parked ledger's key and the parity gate's join, and
`parkedLedgerView` generates `data/membership/parked-ledger.tsv` from the
park rows alone, decoding only the lines whose code is a park code. Placement
founds no record, so it writes no identity rows.

Measured 2026-11-12: 3,888,456 rows (360 MB plain, 32.4 MB gzipped), 16.1 s
with a diff against a full baseline on a local build;
`PLACEMENT_LINEAGE_BUDGET` pins 34 MB and 60 s: a CI run with a diff took
26.5 s (2026-11-06), and one diffing a near-total re-code (904,855 keys)
46.2 s, 18.6 s of it the diff (2026-11-12).

## Placement counts

Placement's count block is its lines folded per live code
([Counts fold from lineage](../lineage/README.md#counts-fold-from-lineage)),
so its snapshot keys are its codes. A total several codes share is no key of
its own: the LMC cone's candidates are the snap plus its three refusals, Bailer-Jones's
eligible rows are `distance.bailer-jones` plus `distance.bailer-jones-geometric`
(a dust-dimmed star's), `distance.published` and `distance.bailer-jones-absent`,
and the Gaia rv tier is the sum of its five error bands.

`placement-derived` holds what no single code carries: the tier each shipped
distance and proper motion came from (`dist*`, `velocity*Pm`, `velocityZero`),
the LMC snap and own-parallax refusal by the tier each displaced or kept, the
low-precision inversions, the rows carrying a radial term, and the largest
Gaia rv error. Each is read off a placed row's layers by
`placementDerivedFold`, so it projects decisions the codes already record.

Two zeros are assertions, not counts. A shipped distance cannot reach no
tier: `DistVia` holds no `none`. A raw Gaia DR3 inversion cannot ship: an
eligible row with no Bailer-Jones posterior is placement's invariant
([Invariants](../lineage/invariants/README.md)), so the shipped-tier type
holds no `gaia_dr3_inversion`, and the fold throws once naming every such
row, as the invariant would.
