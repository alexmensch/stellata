# The proper-motion rescue cascade

A proper motion for the rows the direction cascade leaves without one, so they
stop shipping static under the epoch scrub. The tangential term's fall-back
tier; the radial term's is `../radial-velocity/`, and the direction tiers that
supply a PM alongside their own position are [Direction resolution](../README.md#direction-resolution).

## Files in this area

```
scripts/catalog/distance/pm-rescue/
  pm-rescue.ts (+ test)   The cascade, its tier enum, the outcome partition
                          the counts pin, and the map crediting each tier to
                          the `velocityVia` bucket for the catalogue it
                          reached. Imports `refusedPublicationCited` from
                          ../gaia-distrust — the same rule the rv and
                          parallax cascades' skips call.
```

## What reaches it, and where it goes

`resolvePmRescue` fires only where the winning direction tier's own solution
carries no PM. The motion it supplies then carries **both** terms: the velocity,
and the tier's position forward to the scene epoch ([The rescued motion
advances the position too](#the-rescued-motion-advances-the-position-too)). Its routing today is the pinned table below;
the cohort figures in this section and the worked cases further down were
measured on the build before the V ≤ 11 magnitude term, when it reached **39**
rows in two shapes:

- **36** resolve to a Gaia row with a 2p (position-only) solution and have no
  HIP2 cover, so they take the `gaia_2p` route's PM-less anchor.
- **3** are Tycho-2 rows with no mean solution (`pflag='X'`, plus one
  supplement `flag='T'`), whose PM cells are empty.

**Most of the 2p population never arrives, because the parallax cascade parks
it.** A 2p fit states neither a parallax nor a proper motion, so the same defect
that would bring a row here also leaves it with no owned parallax — and a row no
parallax tier reaches builds no record at all ([Multi-layer distance refinement](../refinement/README.md#multi-layer-distance-refinement)).
Of AT-HYG's **1,537** 2p rows: **1,219** route
`hip2_saturated`, take HIP2's motion and were never static; **282** are parked
(272 of the 283 `distRefusedNoOwnedParallax` rows are 2p); **36** reach this
cascade. The cascade did not narrow — the catalogue stopped building the records.

Routing, pinned in `../../build-catalog-expected.json` as `pmRescue*`. The
cascade returns the shared shape (`../../cascade-result.ts`), so a skipped
candidate is a refusal on the result, not a tier: `pmRescueOutcome` splits the
`none` residual into `gaia_bibcode_skipped` (something was refused) and `none`
(nothing reached it), each a placement code of its own.

| Route | Key | Rows |
|---|---|---|
| `tycho2` | the record's own TYC | **<!-- count:build-catalog/placement.pm-rescue.tycho2 -->101<!-- /count -->** |
| `cns5` | its own GJ, non-Gaia citation only | **<!-- count:build-catalog/placement.pm-rescue.cns5 -->22<!-- /count -->** |
| `gliese` | the V/70A row measuring its own star (`lookupGlieseOwnRow`), rotated to J2000 (`glieseProperMotion`) | **<!-- count:build-catalog/placement.pm-rescue.gliese -->33<!-- /count -->** |
| `simbad` | bibcoded `pmra`/`pmdec`, non-Gaia citation only | **<!-- count:build-catalog/placement.pm-rescue.simbad -->120<!-- /count -->** |
| `gaia_bibcode_skipped` | — | **<!-- count:build-catalog/placement.pm-rescue.none.gaia-release-refused -->52<!-- /count -->** |
| `none` | — | **<!-- count:build-catalog/placement.pm-rescue.none.unreached -->53<!-- /count -->** |

The order is the direction cascade's own designation-joined order, with V/70A
above SIMBAD, so a first-order catalogue always outranks the second-order
index. V/70A supplies a motion and never a position: its places are good to
~6–10″ ([The astrometry columns](/data/gliese/README.md#the-astrometry-and-cross-name-columns)).
Both pipelines call this one function.

**`velocityVia` credits the catalogue, not the route to it.** A row's PM came
from Tycho-2 whether the direction tier or this cascade found it, so
`velocityTycho2Pm` (**<!-- count:build-catalog/velocityTycho2Pm -->173<!-- /count -->**) counts the direction tier's own Tycho-2 motions
plus this cascade's `tycho2` row above, against a `tycho2` direction tier of
**<!-- count:build-catalog/placement.direction.tycho2.mean -->68<!-- /count -->** mean, **<!-- count:build-catalog/placement.direction.tycho2.photocentre -->4<!-- /count -->** photocentre and **<!-- count:build-catalog/placement.direction.tycho2.observed -->8<!-- /count -->** observed positions, and the two counts answer different questions. `velocityZero`
(**<!-- count:build-catalog/velocityZero -->107<!-- /count -->**) is Sol, the **<!-- count:build-catalog/placement.velocity.clamped -->1<!-- /count -->** rows the sanity ceiling clamped, and the
rows this cascade leaves without a motion.

**Neither join widens, and that is measured rather than argued.** A 2p row is
a close pair by construction, so this cohort is exactly where
`../../classic-ids/README.md`'s warning bites — a TYC names the Tycho entry,
which for a close pair is the system rather than the component. It does not
bite here, on either side:

- all **5** Tycho-2 routes key on the full three-part TYC, and no TYC is
  carried by a second primaries row anywhere in the catalogue, so no rescued motion
  is shared across records by the join itself (ξ UMa A and B share a motion
  because Tycho-2 publishes the same photocentre solution under both component
  ids — `2520-2634-1` and `-2` state an identical `ra_mdeg` of 169.54548201 and
  identical `pm_ra`/`pm_de` — not because one row was reused);
- all **31** TYC-less cohort rows reach SIMBAD on their own `gaia_source_id`,
  none through the widening ladder's HIP / TYC / GJ rungs, so the pull's
  widening veto has nothing to adjudicate for this cascade.

Both hold today and neither is structural — a re-pull that widens more, or a
record seeded on one component of a Tycho entry, moves them. Re-derive against
the manifest before leaning on either.

## Why an owned PM on a blended row is admissible at all

A 2p solution says Gaia's own five-parameter fit did not converge on this
source, which on a close pair is the blend it could not separate. It does not
say the object has no measurable motion, and it forbids only a PM **from that
fit**.

Tycho-2's is a different measurement, not a better-behaved copy of the refused
one: its proper motions tie the 1991-epoch star-mapper positions to the
Astrographic Catalogue and ~140 other ground-based catalogues, a ~90-year
baseline against Gaia's 34 months. On an unresolved pair it measures the light
centre's mean motion, which averages the orbit rather than sampling one phase
of it — closer to the systemic motion the epoch-advance wants than a converged
short-baseline fit would be. That is the argument `hip2_pm_discrepant` already
makes one tier up.

**The one-solution pairing is not really broken.** A 2p Gaia position *is* the
blend's light centre at J2016, and a Tycho-2 mean PM *is* that same light
centre's motion; the two describe one object, which is what the rule protects
([Space-motion velocity](../README.md#space-motion-velocity)). Both `pflag='P'` rows in the
cohort — ξ UMa A and B — are the case in point: the flag warns that the mean
*position* is a light centre, the PM is the quantity being taken, and handing
both components the one Tycho-2 motion is what stops the advance shearing the
pair apart. They ship a tangential 36.81 km/s each.

## The rescued motion advances the position too

`positionOnMotion` (`../space-motion.ts`) re-advances the tier's position over
the rescued PM, so a row never tracks the right rate from a place its own tier
left stale. Only the **3** Tycho-2-shaped rows move: their position is the
observed `ra_icrs` cell, dated 1991, and everything else in the cohort is a Gaia
2p row already native to J2016.0, where the advance is a zero-Δt no-op.

| Row | Distance | \|μ\| | Moves |
|---|---|---|---|
| TYC 1269-128-1 (HD 285742) | 54.5 pc | 94.4 mas/yr | **2.337″** |
| TYC 158-2314-1 | 546.7 pc | 6.0 mas/yr | 0.144″ |
| TYC 1867-2317-1 | 835.9 pc | 4.4 mas/yr | 0.105″ |

**What says the advance is right is an identity, not the residual.** The rescued
PM is SIMBAD's on all three, and SIMBAD states its own J2000 position, so
advancing that over its own 16 yr is an independent J2016 estimate. Each row
then sits exactly the two catalogues' disagreement *at a common epoch* away from
it — 0.131″ / 0.403″ / 0.109″ — because the epoch term has cancelled and nothing
but the frame offset survives.

### Whether the rescuing source should supply the position too — no

`stellata-3bsf.35` asked this, on the measurement that HD 285742 sat **0.948″**
from SIMBAD's independent place while the other two sat at 0.395″ and 0.077″:
the residual looked like a real disagreement between a Tycho-1-era Tycho-2 cell
and a Gaia-EDR3 back-propagated SIMBAD one, and taking SIMBAD's position where
its PM had already rescued the row would have closed it.

**That 0.948″ was mostly epoch error, not disagreement.** It was measured while
the observed cell was read as J2000; it is at J1991.25, so 8.75 yr of this
star's 94.4 mas/yr motion was being scored as a frame offset. Corrected, the
three residuals are **0.131″ / 0.403″ / 0.109″** — no longer led by the
high-PM row, no longer PM-dependent at all, and inside what a Tycho-2 position
and a SIMBAD one are each worth. There is nothing left for a position swap to
close.

So the direction cascade keeps its general rank, first-order catalogue above
second-order index, with no exception carved for this shape. The costs the bead
weighed stand and are now unpaid for: `directionVia` would have moved
tycho2 41 → 38 and simbad 13 → 16, and tier rank would have become conditional
on what the rescue happened to find — a coupling the cascade has nowhere else.

## The Gaia-bibcode skip rule, and what it costs

CNS5 and SIMBAD both republish Gaia's own earlier fit of the same source under
a Gaia release bibcode — 87% of CNS5's proper motions cite one — so on a 2p row
the cascade **skips** those candidates and falls through. Admitting them would
return the motion DR3 declined to state, and on this cohort that is the same
value the printed cell held: across the 36 2p rows the spine's retired `pm_src`
reads `G_R2` on **17** and `GJ` on 17, and the printed cell matches the SIMBAD
value to the digit on **31** of the 36 (2 differ, 3 carry no SIMBAD PM at all).
Reading the printed cell back in and taking the DR2 tier are the same number
under different labels, and [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) retires that number
either way.

Tycho-2 and V/70A need no such check — both were complete before Gaia flew.

**The rule gates on the record's own 2p solution, not on the tier.** Where
there is no Gaia fit at all there is no blend to distrust and a Gaia bibcode is
an ordinary citation; all 3 Tycho-2-shaped rows route `simbad` on an
EDR3-cited PM for exactly that reason. This mirrors the rv cascade, which
keeps **<!-- count:build-catalog/placement.rv.simbad.gaia-release -->14,526<!-- /count -->** ordinary Gaia citations while skipping **<!-- count:build-catalog/placement.rv.refused.gaia-release -->440<!-- /count -->** on blended rows.

**The cost is the rows nothing else reaches, which stay static unless their system lends
them a motion** ([System motion](../../companions/post-passes/README.md#system-motion)). V/70A keeps
the nearest off that list: Gl 1245A and Gl 791.2, whose CNS5 and SIMBAD motions
both cite DR2, take the 1991 catalogue's instead. The rule is preferred for
the reason the rv cascade gives ([The Gaia-bibcode skip rule](../radial-velocity/README.md#the-gaia-bibcode-skip-rule))
— a value this build cannot defend does not become
defensible by arriving through an index — and [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)'s residual policy is explicit
that a residual is enumerated rather than silently absorbed. Admitting a
Gaia-bibcoded PM only where nothing else reaches the row is one condition; it
is not taken because it would key on what our pull happens to hold rather than
on the star.

## What the cohort's worked cases ship

| Star | Distance | Route | Tangential |
|---|---|---|---|
| EZ Aqr (Gl 866A) | 3.41 pc | `cns5`, UCAC4-cited | **52.63 km/s** |
| Gl 747A | 8.32 pc | `cns5` | 66.20 km/s |
| ξ UMa A / B | 10.42 pc | `tycho2` | 36.81 km/s each |
| Gl 1245A | 4.72 pc | `gliese` | 16.4 km/s |
| Gl 791.2 | 8.76 pc | `gliese` | 28.4 km/s |

EZ Aqr and Gl 747A route `cns5` rather than `simbad` because CNS5's GJ coverage
now reaches them, and the cascade's order prefers the catalogue to the index.
The value is unchanged on EZ Aqr — CNS5 and SIMBAD both carry 2314.8 /
2295.3 mas/yr, each crediting it to bibcode `2012yCat.1322....0Z`, the UCAC4
catalogue of [Zacharias 2012](/data/papers/index.md#zacharias2012) — so only
the credited route moved.

EZ Aqr is the case the rv cascade predicted: its 6,824.7 km/s SIMBAD velocity
is still rejected on its own, and the row keeps the 3.26″/yr motion the
whole-vector clamp would have taken with it
([The sanity thresholds](../radial-velocity/README.md#the-sanity-thresholds-are-the-filter-on-a-bad-simbad-value)).
