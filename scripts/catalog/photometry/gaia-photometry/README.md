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
  star-colour-pure.ts       correctedFluxExcess (Riello 2021's C*),
    (+ test)                separatedColour (BP−RP off a Tycho-2 entry),
                            tycho2ColourOf (which entry is the star's),
                            starColour, the choice between the two, and
                            throughRelation, a relation at that choice.
```

`calibratedPhotometry` asks for every band present and finite, and `G` above
`GAIA_PHOTOMETRY_SATURATION_G`, and returns the values rather than a boolean,
so the algebra downstream reads the numbers the gate accepted.

## Whose colour it is

Gaia measures `G` by fitting each star's image, and BP and RP by summing the
light in a window a few arcseconds across. In a close pair `G` is one star's
and `BP − RP` is both stars'. `starColour` takes the colour from the star's own
Tycho-2 `BT − VT` (Riello 2021, Table C.2) where all four hold:

- **Gaia's colour is mixed**: the corrected flux excess C\* is above
  `MIXED_COLOUR_EXCESS`. C\* is BP plus RP light over G light, less its value
  for an isolated star of that colour
  ([Riello 2021](/data/papers/index.md#riello2021) Sect. 6, Table 2), whose
  own scatter is 0.006 at G 6. It follows from the three magnitudes, so no
  pull carries the archive's `phot_bp_rp_excess_factor`.
- **That colour is no redder than `GIANT_ONLY_BP_RP`** (1.75). A redder one
  belongs to a red star whoever its neighbour is, and `BT − VT` stops tracking
  `BP − RP` among M stars. Of the 12 stars past it that pass the other two
  tests, Tycho-2's colour is the further from Hipparcos's `Hp` on all 3 with
  one, and puts 4 brighter than the V Hipparcos prints for the whole pair
  (HIP 30546: 7.11 against 8.80). Below it, it is the nearer in every colour bin
  (2027-01-01).
- **Tycho-2 measured the star apart** (`separatedColour`): its entry has
  another within `MIXING_NEIGHBOUR_ARCSEC` (3.5″, the long side of the BP/RP
  window), a colour error under `TYCHO2_COLOUR_ERROR_MAX`, and `BT − VT` inside
  the relations' range, cut at 1.7 because past it they hold for M giants only.
- **The entry is the star's own light**
  ([below](#the-entry-must-be-the-stars-own-light)).

Its entry is the one its record's own TYC names. A record with none (every
magnitude-term one, most of a pair's fainter stars) takes the one Gaia's own
cross-match gives its source (`tycho2ColourOf`), unless another record owns
that entry or the source matches two, owned or not (`matchedEntries`).

Every other star keeps Gaia's colour, a mixed one included: an entry with no
near neighbour is the pair's light, and its V is a median 0.28 mag brighter
than the transform's (5,281 rows, 2027-01-01).

`G` stays Gaia's, so the V tier is `gaia_riello` and per-component either way.
Membership's magnitude term selects on Gaia's row alone
(`rielloVMagnitude`), before any Tycho-2 entry is known.

### The entry must be the star's own light

A TYC or a cross-match can name a neighbour's entry. So the G that entry's
bands predict (Riello 2021's `G − VT` in `BT − VT`) has to come within
`ENTRY_G_TOLERANCE` of the star's own. Over the 3,480 stars the other tests
pass, the gap's median is 0.04 mag and its 98th percentile 0.27. By gap, with
the same `Hp` residuals as the next section (2027-01-01):

| gap | n with `Hp` | Gaia's colour, median | Tycho-2's | Tycho-2's nearer |
|---|---|---|---|---|
| under 0.1 | 1,783 | 0.021 | 0.016 | 1,050 |
| 0.1 – 0.2 | 202 | 0.035 | 0.032 | 109 |
| 0.2 – 0.3 | 29 | 0.060 | 0.043 | 19 |
| above 0.3 | 14 | 0.051 | 0.120 | 5 |

Without it the companion of 22 PsA takes 22 PsA's entry, three magnitudes
brighter, and draws blue.

### Where the excess bound comes from

Hipparcos measured the components of many pairs separately in its own `Hp`
band (`I/239` `h_dm_com`), which neither colour enters. Residual of `G − Hp`
against Riello 2021's `G − Hp` relation at each colour, over the stars with all
three (2027-01-01):

| C\* | n | Gaia's colour, median / p90 | Tycho-2's, median / p90 |
|---|---|---|---|
| 0.02 – 0.05 | 709 | 0.013 / 0.035 | 0.014 / 0.048 |
| 0.05 – 0.1 | 600 | 0.012 / 0.039 | 0.016 / 0.047 |
| 0.1 – 0.2 | 565 | 0.016 / 0.055 | 0.015 / 0.047 |
| 0.2 – 0.3 | 272 | 0.016 / 0.066 | 0.015 / 0.045 |
| 0.3 – 0.5 | 379 | 0.021 / 0.070 | 0.014 / 0.042 |
| 0.5 – 1 | 410 | 0.026 / 0.083 | 0.018 / 0.054 |
| above 1 | 388 | 0.046 / 0.142 | 0.024 / 0.064 |

The two cross at 0.1. Tycho-2's own V is worse than either: above C\* 1 its
p90 against the `Hp`-derived V is 0.140, where the transform gives 0.115 at
Gaia's colour and 0.064 at Tycho-2's.

## Where the validity bound comes from

`GAIA_PHOTOMETRY_SATURATION_G = 4.0` is calibrated, not assumed. Joining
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
