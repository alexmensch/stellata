# Gaia's variability, where GCVS gives no period

Gives a star Gaia DR3's period, swing and class when GCVS states none for it,
whether or not GCVS names the star. Called by `../../stages/sorted-stage.ts`
after the [GCVS cross-match](../gcvs/README.md) and before the
[pulsation anchors](../pulsation-anchor/README.md), which then hold these
Cepheids and RR Lyrae to their phase too.

## Files in this area

```
scripts/catalog/parse/gaia-variability/
  gaia-variability-source.ts  GAIA_VARI_SUMMARY, each source's brightest and
                              faintest G, BP and RP, and the four
                              GAIA_VARI_* period tables, as source_id →
                              days. vari_cepheid and vari_rrlyrae are
                              ../pulsation-anchor/'s.
  gaia-variability-pure.ts    fillGaiaVariability, which attaches the fields
    (+ test)                  and variabilityFrom, the catalogue each
                              record's variability came from; vSwing;
                              GaiaVariabilityCounts.
```

## The rule

GCVS's period, swing and class stand wherever it gives a period and a swing.
Otherwise the first table holding the star decides (`GAIA_VARI_TABLES`):

| Table | Period | Class |
|---|---|---|
| `vari_cepheid` | fundamental mode, else first overtone | `VAR_TYPE_CEPHEID` |
| `vari_rrlyrae` | the same | `VAR_TYPE_RR_LYRAE` |
| `vari_eclipsing_binary` | 1 / `frequency` | `VAR_TYPE_ECLIPSING`, with the close-pair mark |
| `vari_long_period_variable` | 1 / `frequency` | `VAR_TYPE_SEMIREGULAR` |
| `vari_ms_oscillator` | 1 / `frequency1` | `VAR_TYPE_DSCT` |
| `vari_rotation_modulation` | `best_rotation_period` | `VAR_TYPE_OTHER` |

On stars both catalogues cover, the periods agree within 1 % (10 % for Miras)
for 284 of 289 Cepheids, 156 of 160 RR Lyrae, 281 of 288 Miras and 755 of 970
eclipsing stars (2027-01-02). `vari_short_timescale` is not read: 1 of its 341
shared eclipsing stars agrees.

**A dust-dimmed star takes none of this** and ships steady
([Dust-dimmed stars](../gcvs/README.md#dust-dimmed-stars)). Gaia gives two of
them a period, RT Nor and SV Sge, fitted to light their dust was dimming.

## The swing

V at the star's faintest G, BP and RP less V at its brightest, each end through
the Riello relation at its own colour (`rielloVMagnitude`,
[The V cascade](../../photometry/README.md#the-v-cascade)), with no fitted
factor. The star's own V does not move. Each band's extreme is its own, so the
three need not be from one moment.

`vari_eclipsing_binary`'s model depths are not used: they reach 10.5 mag on an
8th-magnitude star.

**A star with no swing ships no variability**: one end outside the relation (G
brighter than 4, or a colour past its range), or a faint end no fainter in V
than the bright one, as GCVS's own zero amplitudes are read.

## Every record's source was asked

`fillGaiaVariability` refuses the build where a record binds a Gaia source that
`refresh:gaia-variability` did not ask about. The pull asks for the magnitude
pull's sources and the astrometry request's, so a source in the build's
astrometry map was asked.
