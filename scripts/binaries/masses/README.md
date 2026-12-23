# Stellar masses, and each orbit's mass ratio

A binaries component's mass in solar masses, read off its spectral type or its
absolute magnitude, each pair's total, and each orbit pair's mass ratio q. Stage 5's escape-velocity gate reads the totals
([What each tier decides](../optical/README.md#what-each-tier-decides)),
computed once by `pairMasses` before the stage runs. Stage 6 reads q from
`resolveMassRatio` ([The mass ratio](#the-mass-ratio)), and its Kepler
semi-major-axis estimate the primary's spectral-type mass
([What each column carries](../multiples/README.md#what-each-column-carries)).
The spectral type comes from `../components/`'s cascade.

## Files in this area

```
scripts/binaries/masses/
  mass-estimate-pure.ts (+ test)   spectralText (no type stated, or the
                                   text the parser reads),
                                   parseSpectralType and spectralMass:
                                   the branch a mass is read off (the
                                   main-sequence, giant and supergiant
                                   tables of Cox 2000
                                   (/data/papers/index.md#cox2000), the subgiant
                                   weighting, the white-dwarf and carbon /
                                   Wolf-Rayet defaults) or why there is
                                   none (no type, or one the parser
                                   cannot read); massFromSpectralClass,
                                   its mass alone;
                                   mainSequenceMassFromAbsmag, a dwarf's
                                   mass from M_V.
  mass-ratio-pure.ts (+ test)      resolveMassRatio, an orbit pair's q and
                                   which source gave it (#the-mass-ratio);
                                   mscMassEvidence, what the MSC states for
                                   a pair.
  pair-masses.ts                   pairMasses: both sides summed, an
                                   unparseable type at
                                   UNKNOWN_COMPONENT_MASS_MSUN.
  pair-masses.test.ts              The sum.
```

## The mass ratio

q = M₂ / (M₁ + M₂) divides an orbit's motion between its two stars; an orbit
without one is never drawn. One order serves every orbit pair, `Q_VIA`
(`../multiples-record-pure.ts`), and the tag of the source that answered is
the `q_via` column:

| `q_via` | q read off |
| --- | --- |
| `published` | the orbit's own solution (Gaia NSS `EclipsingSpectro`) |
| `msc_velocities` | K₁ / (K₁ + K₂), the two stars' line-of-sight velocity amplitudes, from the most complete MSC edition stating both (`pickBestMsc`) |
| `msc_masses` | the MSC's two mass estimates |
| `spectral_types` | both spectral types, the secondary's its own |
| `magnitudes` | the pair's two magnitudes at its distance, each read as a main-sequence dwarf's M_V (`spectralFromAbsmag`), then the main-sequence table |
| `system_type` | both spectral types, the secondary's the system's |
| `default` | ⅓, on the estimated-element routes only; whether it stays is `stellata-hooj.17.9.20` |
| `none` | nothing: a visual orbit no source reaches is left undrawn |

`SPECT_VIA_DESCRIBES` says which types are the system's: one read through a
Gaia source another star holds too, or AT-HYG's one string per system. Such a
type gives a secondary its primary's mass, so q = 0.5 whatever the pair is.
Only the secondary's is asked, since a blend's type is mostly its primary's.

Median |q error| against K₁ / (K₁ + K₂), over the 182 pairs with both types
and magnitudes (2026-12-23), which is what the order rests on:

| Secondary's type | Types | Magnitudes | MSC masses |
| --- | --- | --- | --- |
| its own | 0.021 | 0.026 | 0.006 |
| through a shared Gaia source | 0.110 | 0.061 | 0.012 |
| AT-HYG's | 0.039 | 0.014 | 0.002 |

The MSC's figure is partly circular, since it takes some masses from the same
velocities: on 32 pairs it apparently does not, 0.014 against the magnitudes'
0.019. Magnitudes misread an evolved star, whose light says more mass than it
has (Polaris Ab: 0.33, against the MSC's 0.11), and are not corrected for dust.

## The main-sequence anchors are an open decision

The main-sequence row disagrees with the dwarf table of
[Mamajek 2022](/data/papers/index.md#mamajek2022): A0V 2.9 against its
2.18 M☉, K5V 0.65 against 0.70. Which source to adopt is open,
`stellata-uadc.69.28`.

## `UNKNOWN_COMPONENT_MASS_MSUN` is high on purpose

A component whose type does not parse counts 3.0 M☉, not a typical star's
~1: an overestimated mass raises the escape velocity, so the gate stays
lenient and never rejects a bound pair for want of a spectral type.

## The parser is not the catalogue's

`parseSpectralType` is its own parser, not
`src/catalog-format/spectral/spectral-classify.ts`. The two disagree on 13 of
the 3,479 spectral strings Stage 5's pairs read, and both misread some of
them: Wolf-Rayet + O/B composites, `giant`, `sd:K…`, k-prefixed Am types.
Moving to `spectral-classify.ts` and fixing those masses is
`stellata-hhaw.45.17.12`; a change here moves `multiples.tsv` rows.
