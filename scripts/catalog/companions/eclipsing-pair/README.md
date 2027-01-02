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
  eclipsing-pairs.ts (+ test)      decideEclipsingPairs over the sorted
                                   records: the drawn orbits off the
                                   resolved pairs, which of them are Gaia's
                                   eclipsing solutions (multiples.tsv's
                                   gaia_solution), the MSC's pairs, and the
                                   counts.
  coincidence-rate-gate.test.ts    What each coincidence rate would cost on the
                                   built catalogue (#the-coincidence-rate),
                                   pinned in coincidence-rate-expected.json.
  eclipse-geometry-pure.ts         Whether an orbit of known tilt brings its
    (+ test)                       two stars in line as seen from Sol.
  eclipse-geometry-gate.test.ts    That, on the built file's eclipsing pairs
                                   (#the-geometry-check). Pins how many have no
                                   tilt in eclipse-geometry-expected.json.
```

`../../stages/sorted-stage.ts` runs it after the pair resolution, and the
chosen pairs, each with the end the verdict was for, are
`build/catalog-pair-ends.json`'s `eclipsing` section. `build:binaries-runtime` copies each onto its record as
`FLAG_ECLIPSES`, and `build:catalog` refuses to emit one that is no
[relation](../relations/README.md); the viewer's cards read the flag ([Shared field formatters](/src/client/format/README.md)).

## The order

1. **A catalogue's flag.** The MSC marks a pair `e` or `E` in `obs_type`
   ([its observing codes](/data/msc/README.md#observing-codes)); Gaia's `EclipsingBinary` and `EclipsingSpectro` orbits are
   fitted to eclipses. A flag on a drawn orbit of the star names its
   companion. Where the MSC flags only other pairs of the system, none is
   named: ζ Phe is drawn on its 290-year orbit alone, and the flagged pair is
   its undrawn 1.67 d one. That pair can also be another star's (QZ Car Aa,
   beside the eclipsing Ab).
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
([§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it)).
`coincidenceOdds` counts it from every drawn orbit's period, so it moves with
the data. An unrelated orbit under 30 d is the likeliest to pass, since most
eclipse periods are that short. `coincidence-rate-gate.test.ts` measures each
rate on the built catalogue:

| Rate | Unrelated orbits under 30 d passing | Companions a flag names | Flagged stars the period answers otherwise or not at all | Companions the period alone names |
| --- | --- | --- | --- | --- |
| 0.3 % | <!-- count:coincidence-rate/0.3pct.shortPassingPct d1 -->2.9<!-- /count --> % | <!-- count:coincidence-rate/0.3pct.namedByFlag -->26<!-- /count --> | <!-- count:coincidence-rate/0.3pct.disagrees -->0<!-- /count --> | <!-- count:coincidence-rate/0.3pct.namedByPeriod -->10<!-- /count --> |
| 0.5 % | <!-- count:coincidence-rate/0.5pct.shortPassingPct d1 -->4.6<!-- /count --> % | <!-- count:coincidence-rate/0.5pct.namedByFlag -->26<!-- /count --> | <!-- count:coincidence-rate/0.5pct.disagrees -->0<!-- /count --> | <!-- count:coincidence-rate/0.5pct.namedByPeriod -->11<!-- /count --> |
| 1 % | <!-- count:coincidence-rate/1pct.shortPassingPct d1 -->9.0<!-- /count --> % | <!-- count:coincidence-rate/1pct.namedByFlag -->26<!-- /count --> | <!-- count:coincidence-rate/1pct.disagrees -->0<!-- /count --> | <!-- count:coincidence-rate/1pct.namedByPeriod -->11<!-- /count --> |
| 5 % | <!-- count:coincidence-rate/5pct.shortPassingPct d1 -->44.2<!-- /count --> % | <!-- count:coincidence-rate/5pct.namedByFlag -->26<!-- /count --> | <!-- count:coincidence-rate/5pct.disagrees -->0<!-- /count --> | <!-- count:coincidence-rate/5pct.namedByPeriod -->12<!-- /count --> |

## The double check

Every verdict carries `byPeriod`, what the period alone answers, beside what
settled it, so the catalogues' flags test the period rule. On the stars
with a drawn orbit they disagree on <!-- count:build-catalog/eclipsingPeriodDisagrees -->0<!-- /count -->:
<!-- count:build-catalog/eclipsingNamedByMsc -->24<!-- /count --> companions named by the MSC,
<!-- count:build-catalog/eclipsingNamedByGaia -->2<!-- /count --> by Gaia and
<!-- count:build-catalog/eclipsingNamedByPeriod -->11<!-- /count --> by period;
<!-- count:build-catalog/eclipsingFlaggedElsewhere -->20<!-- /count --> unnamed because the MSC flags another pair of
the system; <!-- count:build-catalog/eclipsingUnknown -->5<!-- /count --> with no companion near the eclipse
period.

The `eclipsing*` counts of the catalogue's `multiplicity-derived` block pin each of
those, `eclipsingPeriodDisagrees` the disagreements, which the build log names.

## The geometry check

An eclipse needs the stars to line up as seen from Sol, so a pair's own tilt
and radii test the choice. They cannot make it:
<!-- count:eclipse-geometry/withoutTilt -->16<!-- /count --> of the <!-- count:build-runtime-binaries/pairs_eclipsing -->37<!-- /count --> named pairs have no measured tilt. `eclipse-geometry-gate.test.ts` holds every
eclipsing pair of known tilt to it and names the ones that do not line up. Each
is a suspect tilt or radius rather than a wrong companion, since its period is
the eclipses': υ Sgr at 50°, W Ser, and two whose companion's size is not
measured (HR CMa, δ Cir).
