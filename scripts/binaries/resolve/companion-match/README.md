# The companion match

Which catalogue star a WDS companion is, where no identifier says. Stage 2's
last route ([What each tier decides](../README.md#what-each-tier-decides),
`position_pm` / `position_nopm`): `resolveViaPosition` binds the primaries,
then asks this for each companion still without a Gaia source. The
[star-to-letter assignment](../assignment/README.md) still admits or refuses
what it finds.

## Files in this area

```
scripts/binaries/resolve/companion-match/
  companion-match-pure.ts     companionEvidence (what the catalogue holds
    (+ test)                  around one companion's place), cataloguedShares,
                              companionStar (the star it is), offsetFrame and
                              missOf (where the offset is laid off from, and
                              how far a star misses it), simbadIdentified.
  companion-odds-pure.ts      likelihoodRatio, cataloguedShare and
    (+ test)                  likeliestCandidate, the densities they weigh,
                              and the fitted constants.
  fit-fixture.ts              Test-only: the fits the constants are held to
                              and the measurements the limit rests on.
```

## The odds

No distance decides. `likelihoodRatio` is how many times likelier a catalogue
star near the place is found there if it is the companion than if it is an
unrelated star:

```
         how often a companion misses by this much
ratio =  ----------------------------------------- × brightness
           catalogue stars per square arcsecond
```

`brightness` is how often a companion's G differs from WDS's magnitude by this
much, over the share of catalogue stars at that G; 1 where either is missing.
Times the companions' [share in the catalogue](#the-share-in-the-catalogue) it is
the star's odds. `likeliestCandidate` sets against the likeliest star an
unrelated one, and every rival's odds; the star is the companion where that
`chance` is under `CHANCE_MAX` (1 %). So a 21″ miss is accepted for Alcor, beside Mizar
at 715.5″, on a 4.0 star in an empty field, and 1″ is refused where two stars fit
alike. A star with no Gaia source and no HIP counts as any other, and binds
nothing where it wins. A compound (`BC`) is several stars: another that fits is
one of its own, not a rival.

The form is [El-Badry 2021](/data/papers/index.md#elbadry2021)'s
chance-alignment ratio, on place and brightness.

## Where the offset is laid off from

From the primary's own star, both stars carried to the date of WDS's last
measure (`primary_star`): 06422+5038 C is 0.23″ from its place in 2019 and 2.73″
at J2000. Where the primary holds no star, or the row no date, from WDS's J2000
coordinate (`wds_coordinate`), five to ten times coarser, least at wide
separations. The primary's star is the one its row holds, else one its letter
holds on another row or the assignment gives it.

The miss is split along the separation, which WDS prints to 0.1″, and across it,
where θ's whole degree is ±8.4″ at 968″.

## The share in the catalogue

How often such a companion is a catalogue star at all (`cataloguedShares`), per
whole WDS magnitude, pairs at ρ ≤ 2″ apart, fitted each run over the very
companions the rule is asked about: the share that best explains the ratios their
own candidates have. Past 2″ it is 93 % at magnitude 8, 68 % at 10, 7 % at 11 and
under 1 % past 12, the catalogue's own magnitude limit. The companions SIMBAD
identifies are no guide to it: SIMBAD lists the ones with a source.

## The fits

`MISS_SCATTER` and `MAGNITUDE_DIFFERENCE` are maximum-likelihood fits over the
same companions, measured since 1990: 11,803 misses, 11,731 magnitudes. The
scatter past the printed steps follows a Cauchy curve, whose long tail holds the
measures that are simply wrong; magnitudes follow Student's t with two degrees
of freedom. `../../build-binaries.test.ts` refits both and fails when a constant
is no longer the fit to two figures.

## The limit

`CHANCE_MAX` is where the rule's matches stay as often right as the 1 % says: 17 of
the 4,504 it accepts are wrong, 0.4 %, and of the next 41 it would accept, stated at
1–3 %, 6 are. Over the companions SIMBAD identifies, their share fitted over themselves:

| Chance the rule states | Matched | Wrong |
| --- | --- | --- |
| under 0.1 % | 4,391 | 16 |
| 0.1–1 % | 113 | 1 |
| 1–3 % | 41 | 6 |
| 3–10 % | 20 | 5 |

At 1 % it finds 97.6 % of the stars the catalogue holds, at 0.1 % 95.2 %, and the
tighter limit removes 1 of the 17 wrong. The first band is wrong more often than it
states, 0.36 %: a star far off or far too bright for the pair is one the odds rule
out, so an error in SIMBAD's letter is the likelier cause, unchecked system by
system. Over the companions no
identifier binds, past 10″, it matches 1,152; with θ turned by 90° or 270°, where
every match is wrong, 1 and 0. `../../build-binaries.test.ts` pins all of it.

## A pair on one star

At ρ ≤ 2″ (`POSITION_TOLERANCE_ARCSEC`) with no star of the companion's own, the
pair may be one catalogue star, and which letter that star is belongs to the
assignment. So a companion the odds leave without one proposes the star within
2″ of its place: the primary's, or any where the primary holds none. A star the
primary holds and the position match itself found for it on this row is not
proposed. One it holds from another row or the assignment is, whatever the match
found here.
