# Which companion eclipses

An eclipsing star's card names the companion that passes in front of it. The
GCVS lists the star and the time between its eclipses, never the companion,
and a star can have several: Algol's Aa2 eclipses it every 2.87 d, while Ab
goes round in 680 d. `eclipseVerdicts` picks the drawn orbit that is the
eclipsing one, or none.

```
scripts/catalog/companions/eclipsing-pair/
  eclipsing-pair-pure.ts (+ test)  eclipseVerdicts: one EclipseVerdict per
                                   eclipsing star that is an end of a drawn
                                   orbit. coincidenceOdds and
                                   COINCIDENCE_RATE.
```

## The order

1. **A catalogue's flag.** The MSC marks a pair `E` in `obs_type`
   (`data/msc/`); Gaia's `EclipsingBinary` and `EclipsingSpectro` orbits are
   fitted to eclipses. A flag on a drawn orbit of the star names its
   companion. An MSC flag on any other pair of the system names none: the
   eclipsing companion is known and not drawn (ζ Phe, drawn only on its
   290-year orbit).
2. **The nearest period**, where no catalogue says. Of the star's drawn orbits
   and the system's MSC pairs that are not drawn, the one nearest the GCVS
   period, if it is drawn and beyond coincidence. An eclipse that repeats is
   an orbit, so an unrelated star crossing the line of sight is no candidate.

**An MSC pair is matched to a drawn orbit by period, never by its letters.**
The two catalogues letter a hierarchy's levels differently: the MSC's `Aa,Ab`
is Algol's 2.87 d pair, and the drawn `Aa,Ab` its 680 d one. The two match
when each is the other's nearest in period, beyond coincidence.

## The coincidence rate

`COINCIDENCE_RATE` (0.5 %) is how often an unrelated orbit may pass for the
one sought, the error rate the owner accepts
([§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it)).
`coincidenceOdds` counts it from every drawn orbit's period, so it moves with
the data. Measured 2027-01-01 on 1,446 eclipse periods against 3,999 drawn
orbits:

| Rate | Unrelated orbits passing | of those under 30 d | 37 true pairs kept | 25 others named |
| --- | --- | --- | --- | --- |
| 0.3 % | 0.27 % | 2.4 % | 35 | 0 |
| 0.5 % | 0.48 % | 4.2 % | 37 | 0 |
| 1 % | 0.98 % | 8.7 % | 37 | 0 |
| 5 % | 5.0 % | 44 % | 37 | 1 |

## The double check

Every verdict carries `byPeriod`, what the period alone answers, beside what
settled it, so the catalogues' flags test the period rule. On the 62 stars
with a drawn orbit the two never disagree: 24 companions named by the MSC, 2 by
Gaia and 11 by period; 20 stars whose eclipsing pair the MSC lists and nothing
draws; 5 with no companion near the eclipse period.
