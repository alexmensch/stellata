# Pulsation anchors

Holds each Cepheid and RR Lyrae star to an observed time of maximum light, so
the viewer draws it where it really is in its cycle on the model clock's date.
Called by `../../stages/sorted-stage.ts`, straight after the
[GCVS cross-match](../gcvs/README.md).

## Files in this area

```
scripts/catalog/parse/pulsation-anchor/
  gaia-pulsators-source.ts    GAIA_VARI_CEPHEID and GAIA_VARI_RRLYRAE, each
                              read as source_id → the Julian Date of a
                              G-band maximum (epoch_g + 2,455,197.5).
  pulsation-anchor-pure.ts    holdsPhase, the classes anchored;
    (+ test)                  anchorPulsations, which attaches PhaseFields
                              and returns PulsationAnchorCounts; and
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
each supplies.

Gaia goes first because its maxima are recent, 2014 to 2017, where `M0` is a
median 38 years older for Cepheids and 41 for RR Lyrae, and a small error in
the period grows with every cycle since. Carrying `M0` forward at the GCVS
period to Gaia's maximum, on shared stars whose two periods agree within 1 %
(2027-01-02), misses by:

| | stars | median miss, cycles |
|---|---|---|
| Cepheid | 279 | 0.047 |
| RR Lyrae | 156 | 0.109 |

Gaia's maximum is a G-band one and the drawn light is V. Its time scale is
barycentric coordinate time, about 80 s ahead of the clock's: under 0.5 % of
the shortest cycle here.

## The phase the record ships

`phaseAtJ2000`, the cycle fraction at J2000.0 with 0 at maximum light, formed
in float64 from the anchor and **the period as the record stores it**
(`wireVariability`, `../../record/`). Any other period would put the star
off its own anchor by the difference times every cycle between.

## How far the phase can be trusted

Near the anchor, to the anchor's own error. Away from it the phase drifts, as
no star keeps one constant period: at the rate the table above shows, a median
of 1.7 cycles per thousand years for Cepheids and 4.1 for RR Lyrae.

| Date | Cepheid | RR Lyrae |
|---|---|---|
| 2027 | 0.02 cycle | 0.05 cycle |
| AD 3000 | 1.7 cycles | 4 cycles |
| 3000 BC | 9 cycles | 20 cycles |

Past about half a cycle the drawn phase says nothing about the real star, so
at either end of the clock a star pulses at its right rate and an arbitrary
phase. Stars with an unsteady period drift sooner: RR Lyrae itself misses by
0.46 cycle between its `M0` and Gaia's maximum.
