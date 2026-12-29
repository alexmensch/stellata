# System placement — one distance per group of stars that belong together

Between Stage 3's astrometry and Stage 6's rows, each WDS system is split into
the groups Stage 5's verdicts leave, and each group is given one distance and
one motion. Stages 4, 5 and 6 read that placement and nothing else for a
star's depth: Stage 4 turns an orbit's angular size into AU on it, Stage 5
lends it to a side that measured no parallax, Stage 6 draws at it.
`../build-binaries.ts` calls `settleSystems`.

## Files in this area

```
scripts/binaries/placement/
  settle-systems.ts (+ test)      settle, the rounds, and settleSystems, them
                                  over Stages 4 and 5 (#settling).
  place-systems-pure.ts (+ test)  systemStars (what each system's components
                                  measure, gathered once), placeSystems
                                  (#one-distance, #real-depth), closerSides
                                  (#a-star-two-others-claim) and
                                  primaryPlacement, the first round's.
  system-groups-pure.ts (+ test)  The links that hold a group together
                                  (#groups), and its primary's tokens.
  distance-alone-pure.ts (+ test) distanceAlone, the distance one star's own
                                  parallax gives it (#parallax-to-distance),
                                  and chosenGaiaSource.
  star-measurements-pure.ts       starMeasurements: every parallax and motion
                                  on file for one component
                                  (#what-counts-as-a-measurement).
  agreement-pure.ts (+ test)      agreeingSet and weightedMean, for parallaxes
                                  and motions alike.
  placement-pure.ts               SystemPlacement, what the stages read, and
                                  its lookups.
  placement-lineage-pure.ts       SYSTEM_PLACEMENT_CODES and
                                  placementLineageLines
                                  (#system-placement-lineage).
  placement-fixture.ts            Test-only: a system from the parallaxes,
                                  places and verdicts a test names.
  posterior-fixture.ts            Test-only: a Bailer-Jones index.
```

## Groups

Stage 5 alone decides which stars belong together. A group is what the kept
pairs join, with three links no pair row states:

- a compound to its first letter: `AB`'s light is led by A, so `AB,C` ties C to
  A. B joins only through a kept pair of its own;
- a letter to the first of its parts (A to Aa). Ab joins through the Aa,Ab
  pair, so a part that pair rejects is outside;
- what WDS lists in the system but ties to the rest by no row at all, 61 Cyg's ST
  or σ Ori's Ja,Jb, to the system's primary. Nothing can check it, so it stays a
  member (`unconfirmed`), unless it measures a distance of its own.

A star Stage 5 rejects from the primary is in another group, and a companion
kept to that star is with it, at its distance and not the primary's.

## What counts as a measurement

`starMeasurements` starts from the parallax Stage 3 chose for the component, the
smallest error among its own
([The order is the catalogue's](../astrometry/README.md#the-order-is-the-catalogues)),
and adds the star's other direct ones: its Gaia, HIP2 and V/70A
trigonometric rows above the S/N floor. A courier's or photometric parallax is
read only as Stage 3's choice. One measurement two components share counts
once, and V/70A's by value, since it prints a system's figure on each star's row.

A Gaia fit the catalogue's distrust gate flags is **disturbed**, an NSS
solution refitting it or not: the row's parallax is still the single-star one.

A parallax reached only through an AT-HYG position match is **borrowed**: it is
another catalogue entry's, matched by place. It ranks behind every one the
members' own identifiers reach, so it can join a mean but never outrank a
star's own fit (06422+5038 A, 588.3 pc, against a match's 85.2).

## One distance

1. Each star is its Stage 3 parallax. The distance starts from the best of
   them: sound, then disturbed, then borrowed, and within each the smallest error. It need not be
   the primary's, which is often the disturbed one (HIP 19206: 22.40 ± 0.41 mas
   flagged, against its companion's clean 28.11 ± 0.02). But where the primary
   measures its own parallax, not a borrowed one, at `PRIMARY_PARALLAX_SN_MIN`
   (5) σ or better, only a star within `START_DISTANCE_RATIO_MAX` (1.5) times
   its distance may start: a background star Stage 5 keeps often has the
   smallest error, and would carry the system off (13490-4229 A, 24.6 pc,
   to C's 88.5). Of 128 El-Badry pairs whose parallaxes disagree by 3σ or more,
   one differs by over 1.5 times (1.55). A star past the ratio still joins by
   step 2 where the primary's error allows it: five groups sit over 1.5 times
   from a primary measured at 5 to 6σ.
2. Every other star joins, best first, if it is within 3σ of **each** star
   already in, two Gaia parallaxes on their common calibration footing
   ([Comparing two rows](/scripts/catalog/distance/gaia-calibration/README.md#comparing-two-rows)). Agreeing with the first alone lets in two that contradict each
   other, and pulls the mean tens of σ off both.
3. The joined stars' other measurements join by the same test. A star whose
   best parallax was left out brings none: Proxima's V/70A value agrees with
   α Cen and its Gaia one does not.
4. The group sits at the inverse-variance mean of what joined. A star left out
   is drawn there too, not at its own parallax, unless its depth is real.

**A primary nothing measures gives no distance.** With neither a parallax nor a
proper motion on its first component, that component's parts or a blend it leads,
nothing shows that a measured companion belongs to it. Members with a parallax
keep their own; the others are not drawn (04295+2617, whose D is a background
star at 1,223 pc).

A placement also says whether any **sound** parallax is among those it rests on
(`basis`). Stage 5's separation limit reads a lent distance only where one is.

The group's motion is the same kind of mean, over the Gaia and HIP2 proper
motions, two agreeing when they differ by no more than 3σ plus the fastest
orbit two stars their distance apart could have. It is read only for a
component that states none.

## Parallax to distance

A `ComponentPlacement` carries both what was measured (`parallax`) and where
that puts it (`distPc`). Stage 5 weighs parallaxes against their errors, so it
reads the first; Stage 4 sizes an orbit and Stage 6 draws on the second.

- **A group resting on one parallax sits where the catalogue puts that star
  alone** (`distanceAlone`): a Gaia one at its Bailer-Jones posterior, a member
  of the Large Magellanic Cloud at the Cloud's distance, both by the
  catalogue's own `refineDistance`
  ([Multi-layer distance refinement](/scripts/catalog/distance/refinement/README.md#multi-layer-distance-refinement)).
  HD 269154 (05127-6716) is drawn at 49,594 pc; its 1/parallax is 65,103, past
  `MAX_DIST_PC`.
- **A mean of several is inverted.** No published posterior treats an average,
  so a weak one keeps the bias of 1/parallax.

Of <!-- count:build-binaries/system-placement.placed -->12,909<!-- /count --> placed groups, 4,291 sit at a posterior and one at the Cloud's
distance (2026-12-28); the inversion would put 411 of them over 1 % off, 58
over 10 %. A Gaia parallax with no posterior on file stops the build, naming
the source: the pull covers every source this step reads.

## Real depth

A wide, near system can be deeper than its parallaxes' errors. A kept star at
3σ or more from its group's distance keeps its own where the depth is at most
`REAL_DEPTH_RATIO_MAX` (5) times its separation on the sky: a pair tilted at
random is deeper than that 2 % of the time, and a parallax that is merely wrong
is far deeper. A borrowed parallax sets no star apart. Of the kept stars that disagree, nine in ten are over 50 times.

Those set apart are placed again as groups of their own, with whatever reaches
the rest only through them. Stars that agree share a distance (Fomalhaut and its
C, beside TW PsA), and one that disagrees with its near neighbour and not by real
depth is drawn at that neighbour's (AT Mic B at A's, 0.21 pc behind AU Mic).
`SYSTEM_PLACEMENT_INVARIANTS` names every such group.

## Settling

Which stars belong together depends on their distances, and the distance on
which belong. `settleSystems` starts with every component at its system's
primary's own parallax, runs Stages 4 and 5, places the systems on their
verdicts, and repeats until a round keeps the pairs the one before it did. All a
round hands the next is that set, so the orbits and verdicts returned are the
ones made at the placement returned.

**A round asks again only of the systems where the last one flipped a pair.**
A pair's orbit and verdict read nothing outside its own WDS system, so a system
that kept the same pairs twice running would be judged on the same inputs. An
input to Stage 4 or 5 that reaches across systems breaks this: `settle` would
then return verdicts made at an earlier placement. Pairs still flipping after `MAX_ROUNDS`
stop the build by name.

### A star two others claim

A component that measures nothing can be paired with two stars at different
distances, and each pair would reject it at the other's. So a pair is judged at
what the **closer** kept pairs say of its two sides (`closerSides`), never at
its own or a wider one's: the nearer star claims it, the odds of a chance
alignment growing with the square of the separation. 06171+0957 D goes with C
at 5″, not with A at 116″. A group whose primary nothing measures lends its
measured members' distance here though it is drawn at none, or 19132-0327's BC
would hold A and D, 1,700 pc apart, in one system. It is also what makes the rounds settle, as no
pair's verdict feeds back into itself.

## System-placement lineage

`build:binaries` writes the placement as the `system-placement` lineage stage,
after `orbits` in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-system-placement-stage)).
A row is keyed on a component's row in the first pair naming it
(`multiples:<system_id>/<comp>`): a group's on its first component's.

| Code | Written for |
| --- | --- |
| `system-placement.placed` | each group of two or more with a distance: its components, parallax and error, its distance (`pc`) and the route to it (`pc_via`: `inversion`, `bailer_jones`, `lmc_kinematic`), the rows averaged and any posterior as evidence |
| `system-placement.apart` | each group real depth sets off from its system, the same fields |
| `system-placement.unplaced.primary-unmeasured` / `.nothing-measured` | each group with no distance |
| `system-placement.left-out` | each component whose parallax disagrees with the distance it is drawn at, beside the group's |
| `system-placement.unconfirmed` | each member with no parallax whose every pair only the magnitude backstop kept |

A star Stage 5 rejected is an optical pair, in the `pairs` stage.

`SYSTEM_PLACEMENT_LINEAGE_BUDGET` pins 1.5 MB and 2 s: 34,387 rows came to
872,712 bytes gzipped, written in 282 ms (2026-12-28).
