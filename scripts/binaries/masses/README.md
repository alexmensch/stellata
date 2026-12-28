# Stellar masses, and each orbit's mass ratio

A binaries component's mass in solar masses, read off its spectral type or its
absolute magnitude, each pair's total, and each orbit pair's mass ratio q. Stage 5's escape-velocity gate reads the totals
([What each witness decides](../optical/README.md#what-each-witness-decides)),
computed once by `pairMasses` before the stage runs. Stage 6 reads q from
`resolveMassRatio`, and the primary's mass behind a Kepler semi-major axis
from the same source where it gives one ([The mass ratio](#the-mass-ratio),
[What each column carries](../multiples/README.md#what-each-column-carries)).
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
                                   mass from M_V; secondaryShare, q off two
                                   masses.
  mass-ratio-pure.ts (+ test)      resolveMassRatio, an orbit pair's q, which
                                   source gave it, and the primary's mass by
                                   that source (#the-mass-ratio).
  msc-mass-evidence-pure.ts        mscMassEvidence, what the MSC states for
    (+ test)                       one drawn orbit
                                   (#which-msc-row-describes-an-orbit).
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
| `published` | the orbit's own Gaia NSS solution: `EclipsingSpectro`'s mass ratio, `SB2` / `SB2C`'s two velocity amplitudes |
| `msc_velocities` | K₁ / (K₁ + K₂), the two stars' line-of-sight velocity amplitudes, from the most complete MSC edition of the orbit stating both (`pickBestMsc`) |
| `msc_masses` | the MSC's two mass estimates, neither coded a lower limit ([Mass codes](/data/msc/README.md#mass-codes)); a sum over a subsystem may include one |
| `spectral_types` | both spectral types, the secondary's its own |
| `magnitudes` | the pair's two magnitudes at its distance, each read as a main-sequence dwarf's M_V (`spectralFromAbsmag`), then the main-sequence table |
| `system_type` | both spectral types, the secondary's the system's |
| `default` | ⅓, on the estimated-element routes only; whether it stays is `stellata-hooj.17.9.20` |
| `none` | nothing: a visual orbit no source reaches is left undrawn |

`SPECT_VIA_DESCRIBES` says which types are the system's: one read through a
Gaia source another star holds too. Such a type compares the primary with the
blend it is part of: q is 0.5 where both sides wear it, and off by the
companion's light where the primary has its own.
Only the secondary's is asked, since a blend's type is mostly its primary's.

Median |q error| against the MSC's K₁ / (K₁ + K₂), over the 85 orbit pairs with
both types and magnitudes, joined as the build joins them (2026-12-28):

| Secondary's type | Pairs | Types | Magnitudes | MSC masses |
| --- | --- | --- | --- | --- |
| its own | 85 | 0.015 | 0.021 | 0.004 |

Magnitudes outrank a system's type: over 110 more pairs whose secondary wore a
system's type out of AT-HYG, the types missed by 0.047 and the magnitudes by
0.026 (2026-12-26).

The MSC's figure is partly circular, since code `q` masses come from the same
velocities: over the 18 pairs it codes `v` or `a` on both sides, 0.012 against the
magnitudes' 0.014. All 85 are double-lined, so the table says nothing of a
faint companion's pair. Magnitudes misread an evolved star, whose light says more mass than it
has (Polaris Ab: 0.33, against the MSC's 0.11), and are not corrected for dust.

The primary's mass by the source that gave q also sizes a Kepler a, so the two
never rest on different masses for one star; velocities and `published` give
only the ratio, and a then reads the primary's spectral type.

A mass summed over a subsystem (code `s`) is used even where one star in it is
known only by its lower limit, as on 79 of the 1,202 pairs here (2026-12-26):
the sum still counts a companion that the magnitudes read as part of one dwarf.
K₁ / K₂ settles only three of the 79, and the sum is nearer on each: 0.403
against the magnitudes' 0.441 for 0.399 (00352-0336 AB), 0.467 against 0.382
for 0.541 (11560+3520 AB), 0.371 against 0.444 for 0.278 (21274-0701 AB).

## Which MSC row describes an orbit

The MSC and WDS letter the levels of a hierarchy differently, and
`mapMscLabels` does not always line them up: Castor's `Ca,Cb` (P 0.81 d) maps to
the MSC's 54-year `Cab,Cc`. So `mscMassEvidence` finds a row by the drawn orbit's
period, the velocities and the masses each on their own:

1. the pair's own label, within `SAME_ORBIT_PERIOD_RATIO` (1.1) — where the
   agreement of the 1,626 labelled pairs stops being steep;
2. else another label sharing a top letter with the pair, within the same ratio;
3. else its own label within `NESTED_ORBIT_PERIOD_RATIO` (4.7), the closest two
   nested orbits can be and stay stable
   ([Tokovinin 2018](/data/papers/index.md#tokovinin2018) Sect. 5.1), so a wide pair's revised period keeps
   its row and another level's never passes.

Nothing within those, or no period on either side, is no evidence, and the next
source answers. A row naming the pair the other way round has its sides
exchanged. Four K₁ / K₂ rows printed on the wrong stars are corrected in
`data/msc/msc_orbits_corrections.tsv`, and `../build-binaries.test.ts` fails on
any pair whose velocities mirror its masses.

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
