# Pulsation anchors

Holds each Cepheid and RR Lyrae star to an observed time of maximum light, so
the viewer draws it where it really is in its cycle on the model clock's date.
Called by `../../stages/sorted-stage.ts`, after the
[GCVS cross-match](../gcvs/README.md) and
[Gaia's variability](../gaia-variability/README.md) have given each star its
period.

## Files in this area

```
scripts/catalog/parse/pulsation-anchor/
  gaia-pulsators-source.ts    GAIA_VARI_CEPHEID and GAIA_VARI_RRLYRAE, each
                              read as source_id → its period (pf, else
                              p1_o) and the Julian Date of a G-band
                              maximum (epoch_g + 2,455,197.5).
  pulsation-anchor-pure.ts    holdsPhase, the classes anchored;
    (+ test)                  anchorPulsations, which attaches PhaseFields
                              and returns PulsationAnchorCounts, the
                              anchors by source and GCVS's measured
                              miss; and
                              phaseAtJ2000, the phase an anchor gives.
```

## Which stars

`VAR_TYPE_CEPHEID` and `VAR_TYPE_RR_LYRAE` with a period. No other class is
anchored: Mira and semiregular cycles wander, and an eclipsing star's GCVS
epoch is its minimum, mid-eclipse.

## Which maximum

1. **Gaia DR3's `epoch_g`**, from `vari_cepheid` or `vari_rrlyrae`, whichever
   holds the source. GCVS and Gaia call two stars by the other's class
   (V363 Cas, V1719 Cyg); a maximum is a maximum under either name.
2. **GCVS's `M0`** otherwise (`gcvsEpochJd`).
3. **Neither**: the star has no phase. The record says so with `NO_PHASE`, and
   the viewer draws it at maximum on J2000, as it draws every class not
   anchored.

`pulsationAnchors` in `../../build-catalog-expected.json` pins how many stars
each supplies: <!-- count:build-catalog/pulsationAnchors.gaia -->451<!-- /count -->, <!-- count:build-catalog/pulsationAnchors.gcvs -->37<!-- /count --> and <!-- count:build-catalog/pulsationAnchors.none -->6<!-- /count -->.

Gaia goes first because its maxima are recent, 2014 to 2017, where `M0` is a
median <!-- count:build-catalog/cepheidGcvsMiss.medianYears d1 -->38.0<!-- /count --> years older for Cepheids and <!-- count:build-catalog/rrLyraeGcvsMiss.medianYears d1 -->41.6<!-- /count --> for RR Lyrae, and a small error in
the period grows with every cycle since.

Gaia's maximum is a G-band one and the drawn light is V. Its time scale is
barycentric coordinate time, about 80 s ahead of the clock's: under 0.5 % of
the shortest cycle here.

## The phase the record ships

`phaseAtJ2000`, the cycle fraction at J2000.0 with 0 at maximum light, formed
in float64 from the anchor and **the period as the record stores it**
(`wireVariability`, `../../record/`). Any other period would put the star
off its own anchor by the difference times every cycle between.

## How far the phase can be trusted

Near the anchor, to the anchor's own error. Away from it the phase drifts: the
printed period is rounded, and no star keeps one constant period. Where a star
has both maxima, GCVS's `M0` carried at the shipped period to Gaia's maximum
measures the drift, which the build pins (`cepheidGcvsMiss`,
`rrLyraeGcvsMiss`), in cycles:

| | Stars | Median gap, years | Median miss | Miss over 0.1 | Miss over 0.25 |
|---|---|---|---|---|---|
| Cepheid, gaps of 5 to 17 years | <!-- count:build-catalog/cepheidGcvsMiss.recentStars -->58<!-- /count --> | <!-- count:build-catalog/cepheidGcvsMiss.recentMedianYears d1 -->11.6<!-- /count --> | <!-- count:build-catalog/cepheidGcvsMiss.recentMedianCycles d3 -->0.025<!-- /count --> | <!-- count:build-catalog/cepheidGcvsMiss.recentOverTenth -->4<!-- /count --> | <!-- count:build-catalog/cepheidGcvsMiss.recentOverQuarter -->2<!-- /count --> |
| RR Lyrae, gaps of 5 to 17 years | <!-- count:build-catalog/rrLyraeGcvsMiss.recentStars -->33<!-- /count --> | <!-- count:build-catalog/rrLyraeGcvsMiss.recentMedianYears d1 -->11.0<!-- /count --> | <!-- count:build-catalog/rrLyraeGcvsMiss.recentMedianCycles d3 -->0.074<!-- /count --> | <!-- count:build-catalog/rrLyraeGcvsMiss.recentOverTenth -->9<!-- /count --> | <!-- count:build-catalog/rrLyraeGcvsMiss.recentOverQuarter -->4<!-- /count --> |
| Cepheid, every gap | <!-- count:build-catalog/cepheidGcvsMiss.stars -->284<!-- /count --> | <!-- count:build-catalog/cepheidGcvsMiss.medianYears d1 -->38.0<!-- /count --> | <!-- count:build-catalog/cepheidGcvsMiss.medianCycles d3 -->0.048<!-- /count --> | | |
| RR Lyrae, every gap | <!-- count:build-catalog/rrLyraeGcvsMiss.stars -->160<!-- /count --> | <!-- count:build-catalog/rrLyraeGcvsMiss.medianYears d1 -->41.6<!-- /count --> | <!-- count:build-catalog/rrLyraeGcvsMiss.medianCycles d3 -->0.115<!-- /count --> | | |

**Today.** Gaia's maxima are about as far from the 2020s as the first two rows'
gaps, so they say what to expect of a Gaia-anchored star now: most are close, and
about one Cepheid in fourteen and one RR Lyrae in four is off by more than a
tenth of a cycle. A star anchored to `M0` has drifted for longer. Where its
period is printed short the phase carries no information: V0429 Ori's rounding
alone (0.5017 d, `M0` in 1937) is several cycles. Polaris rests on an `M0` from
1945.

A star that has drifted keeps its anchor. Without one it would be drawn at an
arbitrary phase, never a better one.

**At the ends of the clock** no phase means anything; only the rate of pulsing
does. Scaling the every-gap medians gives, in cycles:

| | AD 3000 | 3000 BC |
|---|---|---|
| Cepheid, a fixed error in the period | 1 | 6 |
| Cepheid, a period changing steadily | 30 | 800 |
| RR Lyrae, a fixed error in the period | 3 | 14 |
| RR Lyrae, a period changing steadily | 60 | 1,700 |

The first of each pair grows with time and the second with its square. Both are
low: a miss is counted to the nearest maximum, so it never reads above half a
cycle.

**The shipped period is GCVS's even where Gaia's differs.** Over the 5-to-17-year
gaps GCVS's period lands as close to Gaia's maximum as Gaia's own does
(2027-01-02): over 0.1 cycle out, 4 Cepheids against 6, and 9 RR Lyrae against
13.
