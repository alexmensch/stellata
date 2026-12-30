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
  companion-match-pure.ts     matchCompanion (one pair's companion star),
    (+ test)                  offsetFrame and missOf (where the offset is laid
                              off from, and how far a star misses it),
                              simbadIdentified, cataloguedShares and
                              catalogueMagnitudes, the two shares read off
                              each run's own inputs.
  companion-odds-pure.ts      companionOdds, decisiveCandidate, the densities
    (+ test)                  they weigh, and the fitted constants.
  fit-fixture.ts              Test-only: the fits the constants are held to.
```

## The odds

No distance decides. For each catalogue star near the place, `companionOdds` is
how many times likelier it is to be the companion than an unrelated star:

```
        share in the catalogue × how often a companion misses by this much
odds =  ----------------------------------------------------------------- × brightness
                      catalogue stars per square arcsecond
```

`brightness` is how often a companion's G differs from WDS's magnitude by this
much, over the share of catalogue stars at that G; 1 where either is missing.
The likeliest star is the companion where chance and every rival star together
are under `CHANCE_MAX` (1 %) as likely. So a 21″ miss is accepted for Alcor,
beside Mizar at 715.5″, on a 4.0 star in an empty field, and 1″ is refused where two
stars fit alike. A compound (`BC`) is several stars: another that fits is one of
its own, not a rival.

The form is [El-Badry 2021](/data/papers/index.md#elbadry2021)'s
chance-alignment ratio, on place and brightness.

## Where the offset is laid off from

From the primary's own star, both stars carried to the date of WDS's last
measure (`primary_star`): 06422+5038 C is 0.23″ from its place in 2019 and 2.73″
at J2000. Where the primary holds no star, or the row no date, from WDS's J2000
coordinate (`wds_coordinate`), ten times coarser.

The miss is split along the separation, which WDS prints to 0.1″, and across it,
where θ's whole degree is ±8.4″ at 968″.

## The share in the catalogue

How often a companion of WDS's magnitude is a catalogue star at all, over the
companions SIMBAD identifies (`cataloguedShares`), per whole magnitude: 97 % to
magnitude 9, 80 % at 10, 11 % at 11, 2 % past 12. The catalogue's own magnitude limit
makes it, so it is counted each run and never typed in.

## The fits

`MISS_SCATTER` and `MAGNITUDE_DIFFERENCE` are maximum-likelihood fits over the
same companions, measured since 1990: 11,803 misses, 11,731 magnitudes. The
scatter past the printed steps follows a Cauchy curve, whose long tail holds the
measures that are simply wrong; magnitudes follow Student's t with two degrees
of freedom. `../../build-binaries.test.ts` refits both and fails when a constant
is no longer the fit to two figures.

With θ turned by 90° or 270°, where every match is wrong, the rule accepts at most 1
companion past 10″, against 1,161 at the true angle (2026-12-30).

## The limit

`CHANCE_MAX` is the loosest limit at which the odds mean what they say, measured
on 11,825 companions SIMBAD identifies, 7,229 of them on a star the catalogue
does not hold (2026-12-30). Where the rule puts chance at 0.1–1 %, 0 of 112
matches were wrong; at 1–3 %, 3 of 37; at 3–10 %, 3 of 18. At 1 % it finds 97.7 %
of the stars the catalogue holds. A tighter limit removes none of the 15 matches
SIMBAD disputes, all within 0.8″ of WDS's place, and at 0.1 % finds 95.3 %.

## A pair on one star

At ρ ≤ 2″ (`POSITION_TOLERANCE_ARCSEC`) with no star of the companion's own, the
pair may be one catalogue star, and which letter that star is belongs to the
assignment. So a companion the odds leave without one proposes the star within
2″ of its place: the primary's, or any where the primary holds none. A star the
position match has just found for the primary on the same row is not proposed
again.
