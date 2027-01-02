# Gaia photometry

What the published relations read from a Gaia row: whether its three bands
apply at all, and whose `BP − RP` stands for the star. The relations and the
cascades over them are [the parent's](../README.md#the-published-relations).

```
scripts/catalog/photometry/gaia-photometry/
  gaia-photometry-pure.ts   The GaiaPhotometry band bundle, the saturation
    (+ test)                bound, calibratedPhotometry (the validity gate
                            both relations share), `GatedValue` — a
                            relation's value or the gate that refused it —
                            and the ascending-powers polynomial evaluator.
  star-colour-pure.ts       possibleColours and colourRange (how far Gaia's
    (+ test)                colour may be from the star's own),
                            separatedColour (BP−RP off a Tycho-2 entry, with
                            its error), tycho2ColourOf (which entry is the
                            star's), COLOUR_ERRORS, starColour, the two
                            colours combined, and throughRelation, a relation
                            at that colour.
  colour-errors.test.ts     COLOUR_ERRORS estimated again from the committed
                            tables, and how often those errors cover the
                            differences seen.
```

`calibratedPhotometry` asks for every band present and finite, and `G` above
`GAIA_PHOTOMETRY_SATURATION_G`, and returns the values rather than a boolean,
so the algebra downstream reads the numbers the gate accepted.

## Whose colour it is

Gaia measures `G` by fitting each star's image, and BP and RP by summing the
light in a 3.5″ × 2.1″ window ([Riello 2021](/data/papers/index.md#riello2021)
Sect. 9.3). In a close pair `G` is one star's and `BP − RP` is both stars'.

**The colour is Gaia's and Tycho-2's combined, each weighted by its error**
(`starColour`), where the star's own Tycho-2 entry gives one ([Riello 2021](/data/papers/index.md#riello2021),
Table C.2, from `BT − VT`) and Gaia's has excess light. No limit decides
anything: how mixed Gaia's colour is, how well Tycho-2 measured its own, and
whether the entry is the star's at all each enter as error
([Each colour's error](#each-colours-error)). With no excess light, or no entry,
Gaia's colour stands alone.

`separatedColour` offers an entry only where Tycho-2 split the star from a
neighbour within 3.5″ (`MIXING_NEIGHBOUR_ARCSEC`), since any other entry mixes
the same light: past that, two windows each centred on its own star never
overlap at any scan angle. The paper expects blending always inside 1.05″ and
at some scan angles to 1.75″, each star's light against the other's window, and where `BT − VT` is in the relations' published range,
cut at 1.7 because past it they hold for M giants only. An unsplit entry's V is
the pair's: a median 0.28 mag brighter than the transform's (5,281 rows,
2027-01-01).

The entry is the one the record's own TYC names. A record with none (every
magnitude-term one, most of a pair's fainter stars) takes the one Gaia's own
cross-match gives its source (`tycho2ColourOf`), unless another record owns
that entry or the source matches two, owned or not (`matchedEntries`).

`G` stays Gaia's, so the V tier is `gaia_riello` and per-component either way.
Membership's magnitude term selects on Gaia's row alone
(`rielloVMagnitude`), before any Tycho-2 entry is known.

### Each colour's error

**Gaia's** starts from a physical fact: a neighbour only adds light. [Riello 2021](/data/papers/index.md#riello2021)
(Table 2) gives the BP plus RP light an isolated star has for its G and colour,
so the star's own colour is one at which an isolated star of its `G` gives no
more BP, and no more RP, than was measured (`possibleColours`). With no excess
light that is Gaia's colour alone. With excess it is a range, and `colourRange`
is the root-mean-square distance from Gaia's colour across it. Most neighbours
are near the star in colour and shift it by a small part of that range (`near`);
a share of them (`farShare`) shifts it by much more (`far`).

**Tycho-2's** adds three terms in quadrature: its own scatter about the star's
colour (`entryScatter`); the errors on BT and VT, through the relation's slope;
and `perGMiss` times how far the `G` the entry's bands predict ([Riello 2021](/data/papers/index.md#riello2021),
`G − VT`) misses the star's own, beyond what that prediction's error explains.
An entry holding a neighbour's light misses by magnitudes and gets almost no
weight: 22 PsA's companion matches 22 PsA's own entry, three magnitudes
brighter.

The five scales in `COLOUR_ERRORS` are not chosen. They are the values under
which the differences between the two colours are likeliest, over every star
whose one separated entry Gaia's cross-match names (7,113, 2027-01-01); either
half of the stars gives them within 10%. Hipparcos has no part in the estimate.
`colour-errors.test.ts` estimates them again and pins how often the errors
cover what is seen, so one too large fails like one too small. A right error
covers 0.68 and 0.95:

| range of Gaia's colour | n | within the 0.68 bound | within the 0.95 bound |
|---|---|---|---|
| 0 | 161 | 0.68 | 0.95 |
| under 0.05 | 2,314 | 0.72 | 0.96 |
| 0.05 – 0.1 | 845 | 0.66 | 0.94 |
| 0.1 – 0.2 | 887 | 0.62 | 0.91 |
| 0.2 – 0.4 | 1,064 | 0.68 | 0.93 |
| 0.4 – 0.8 | 1,185 | 0.71 | 0.97 |
| above 0.8 | 657 | 0.70 | 0.98 |
| all | 7,113 | 0.69 | 0.95 |

A star with less BP and RP light than an isolated one has no range and keeps
Gaia's colour; the first row, all such stars, shows that colour holds.

### Against Hipparcos

Hipparcos measured the components of many pairs separately in its own `Hp`
band, which neither colour enters: `I/239` `h_dm_com`, 24,590 rows, read from
VizieR's IDIA mirror and not kept in the repo. A component with an `Hp` error
up to 0.03 is joined to the Gaia source within 0.5″ of its J1991.25 place, the
source carried back on its own motion, where no other is within twice that
distance and `G` is within 1.5 mag of `Hp`. Residual of `G − Hp` against
[Riello 2021](/data/papers/index.md#riello2021)'s `G − Hp` relation at each colour, median /
90th percentile, by the range of Gaia's colour (2027-01-01):

| range | n | Gaia's colour | Tycho-2's | combined |
|---|---|---|---|---|
| 0 | 95 | 0.012 / 0.030 | 0.016 / 0.052 | 0.012 / 0.030 |
| under 0.05 | 1,707 | 0.013 / 0.030 | 0.015 / 0.047 | 0.013 / 0.030 |
| 0.05 – 0.1 | 621 | 0.012 / 0.041 | 0.016 / 0.050 | 0.012 / 0.040 |
| 0.1 – 0.2 | 596 | 0.015 / 0.057 | 0.015 / 0.055 | 0.014 / 0.047 |
| 0.2 – 0.4 | 596 | 0.017 / 0.066 | 0.015 / 0.051 | 0.015 / 0.044 |
| 0.4 – 0.8 | 601 | 0.025 / 0.085 | 0.017 / 0.058 | 0.018 / 0.053 |
| above 0.8 | 430 | 0.043 / 0.140 | 0.025 / 0.068 | 0.027 / 0.066 |
| all | 4,646 | 0.015 / 0.057 | 0.016 / 0.054 | 0.014 / 0.044 |

Tycho-2's own V is no substitute. Over the 412 of these stars whose BP and RP
light exceeds an isolated star's by more than their `G` light, the 90th
percentile of V against the `Hp`-derived one is 0.154 for Tycho-2's, 0.116 for
the transform at Gaia's colour and 0.066 at the combined one.

## Where the validity bound comes from

`GAIA_PHOTOMETRY_SATURATION_G = 4.0` is where the paper stops trusting its own
BP/RP check, "as for brighter magnitudes the effects of saturation are still too
large" ([Riello 2021](/data/papers/index.md#riello2021) Sect. 9.4). The catalogue's own
stars agree. Joining
HIP → source_id → (G, BP, RP) over the 98,920 rows carrying both a printed
`I/239` V and in-range Gaia photometry gives the median |V_printed −
V_transformed| per G bin:

| G | 2.5–3 | 3–3.5 | 3.5–4 | 4–4.5 | 5–5.5 | 7–8 | 9–9.5 | 10.5–11 | 11–11.5 |
|---|---|---|---|---|---|---|---|---|---|
| median &#124;ΔV&#124; | 0.056 | 0.041 | 0.022 | 0.012 | 0.012 | 0.013 | 0.013 | 0.026 | 0.039 |

The agreement is flat at ~0.012–0.013 mag — comfortably inside the relation's
own σ = 0.03017 — from G ≈ 4 upward, and degrades monotonically below it as
Gaia's CCDs saturate. The knee is at **G = 4.0**, where the median doubles
against the bin above it.

**The faint-end rise past G ≈ 10 is the printed side degrading, not the
transform**, so it earns no upper bound: Hipparcos photometry loses precision
toward its own limit while Gaia's improves. Reading that rise as a transform
failure and capping the tier there would hand the faintest stars to the
*worse* of the two sources.

Three joined rows sit at G > 15 against a bright printed V (|ΔV| up to 19.7).
Those are cross-walk mis-bindings, not photometry, and never reach this
cascade: the binding gates (`weighBinding`) refuse them in the manifest
generator, and the record build reads the surviving binding off the
manifest column rather than re-deciding it ([The identifier columns are read, never re-derived](../../membership/README.md#the-identifier-columns-are-read-never-re-derived);
[The binding gate](/data/classic-ids/README.md#the-binding-gate)
for the same gate on the label side).
