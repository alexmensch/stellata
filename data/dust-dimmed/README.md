# Dust-dimmed stars — published values

What the literature measured for the R Coronae Borealis stars and FG Sge,
where a survey's own number measures their dust
([which stars](/scripts/catalog/parse/gcvs/README.md#dust-dimmed-stars)).

```
published_values.tsv   One value per row: the star's GCVS name, the quantity
                       (teff_k, v_mag, dist_pc), the value and its source.
```

Hand-curated, and read by both builds through
`scripts/catalog/parse/gcvs/dust-dimmed-source.ts`, which refuses a quantity
stated twice; `gcvsIndex` refuses a star the class test does not name. V CrA's
values move nothing while it is parked for want of a parallax
([parked-ledger.tsv](/data/membership/README.md)).

## What each quantity is

- **`teff_k`** — effective temperature. [Crawford 2023](/data/papers/index.md#crawford2023)
  Table 2 collects them, most from abundance analyses of spectra, and says
  different methods differ by up to hundreds of kelvin for one star. A colour is no
  substitute: the same paper finds ordinary stars' colour–temperature relations
  "extremely likely" to shift these hydrogen-poor ones. FG Sge's is a fit to
  its 1983 photometry, before it made dust, by Jurcsik & Montesinos in 1999, as
  [Ohnaka 2022](/data/papers/index.md#ohnaka2022) reports it; that paper calls
  the temperature controversial and models 4,500 to 5,500 K. LT Dra has none.
- **`v_mag`** — V at the level the star holds between fades. GCVS prints the
  brightest V recorded, which for a pulsating star is the top of a pulse: 5.8
  against 6.36 for RY Sgr. The class's brightest absolute magnitude is about −5.2
  ([Tisserand 2022](/data/papers/index.md#tisserand2022)).
- **`dist_pc`** — R CrB alone. Its colour changed so much while Gaia observed
  it that the fit is not valid
  ([Tisserand 2024](/data/papers/index.md#tisserand2024)), RUWE 12.8. The
  distance assumes the absolute magnitude that paper favours, so it is the
  class's brightness and not a measurement of the star.

## Consumed by

`gcvsIndex` (`scripts/catalog/parse/gcvs/gcvs-index.ts`) attaches them to the
star's GCVS entry. V: [Dust-dimmed stars](/scripts/catalog/photometry/README.md#dust-dimmed-stars).
Distance: [A published distance comes first](/scripts/catalog/distance/refinement/README.md#a-published-distance-comes-first).
Temperature, for the drawn colour and the radius:
[The radius chain](/src/catalog-format/spectral/README.md#the-radius-chain).
