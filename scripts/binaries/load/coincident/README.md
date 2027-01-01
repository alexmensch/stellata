# Two companions at one place

WDS gives each companion of a primary its own letter, and now and then gives
one star two: a later observer's measure is entered as a new companion. Left
alone, the catalogue draws that star inside itself. A Stage 1 pass merges the
entries `data/binaries/coincident_companions.tsv` names as one star, and a
check after Stage 6 fails the build on any other pair of companions at one
place that nothing accounts for.

## Files in this area

```
scripts/binaries/load/coincident/
  coincident-companions-pure.ts   parseCoincidentCompanions (the table),
    (+ test)                      atOnePlace (#at-one-place),
                                  mergeOneStarEntries and xidsOnKeptLetters
                                  (#the-merge), coincidences and
                                  coincidenceCheck (#the-check).
  coincident-companions-source.ts COINCIDENT_COMPANIONS, the table declared.
```

## Why a verdict per pair, not a rule

Nothing in WDS tells one star entered twice from two stars it cannot print
apart, and each candidate discriminator fails on a real system:

- **The discoverer code.** HAT-P-8 B and C carry two codes and are two stars;
  06012+3516 C and D carry one and are one.
- **One Gaia source at the place.** Gaia does not split a close pair either:
  χ Cap E and F, two stars, show one source.
- **The listed magnitudes.** They differ by 1.5 for 08480+0308, one star, and
  by 0.02 for 14089-4328 D and E, two.

What does settle it is a measurement of one companion from the other. WDS has
such a row, or the MSC such a pair, for some; the table carries the rest, each
with its evidence.

## At one place

`atOnePlace` turns the two entries' last measures into places on the sky
relative to the primary, and holds where those are no farther apart than one
printed step: 0.1″ in separation and the arc 1° spans at that separation, added
in quadrature. The limit is a distance, not an angle, so close to the primary a
much larger angle passes: about 3.7° at 1.6″ and 30° at 0.2″, where 0.1″ is that
much of the circle. An entry
with no measured separation or angle is at no place.

## The merge

`mergeOneStarEntries` runs before anything reads the pair list. The star ships
under the earlier letter, its separation and angle from that letter's entry and
both magnitudes from the entry `magnitudes_from` names: the one whose companion
is closer to Gaia's G. A SIMBAD object held under the dropped letter moves to
the kept one.

The dropped entry is a `pairs.one-star` lineage row whose effect is `merge`, so
a SID keyed on the dropped letter merges into the star's
([Pairs lineage](../../README.md#pairs-lineage)).

The dropped letter must name nothing else. Another WDS row, an ORB6 or MSC
orbit, an MSC component or a curated row filed under it would lose its star, so
the merge throws naming it, and whoever adds the row decides what becomes of
it. It throws too when WDS no longer carries both entries or no longer puts them
at one place, and when SIMBAD holds an object under each letter. The table
refuses a second one-star row on either entry.

## The check

`coincidences` walks every pair `multiples.tsv` carries: Stage 5 kept it and
Stage 6 placed it, since a pair with no distance is drawn nowhere. Two companions of one primary at
one place need an account: a WDS row between them, an MSC pair of the two, or a
`two-stars` or `undecided` row in the table. Companions sharing a capital letter
(`A,BC` beside `AB`; `A,Ba` beside `A,Bb`) are levels or members of one
subsystem, not rivals for one star, and are passed over. Any other pair fails
the build by name, as does a row whose pair no longer needs a verdict.

To give a verdict, look for a measurement of one companion from the other in the
literature, then at how many sources Gaia DR3 has at the place and how bright.
`undecided` ships both.
