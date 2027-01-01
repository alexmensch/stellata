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
  star-colour-pure.ts       possibleColours and gaiaColourError (how far
    (+ test)                Gaia's colour may be from the star's own),
                            separatedColour (BP−RP off a Tycho-2 entry, with
                            its error), tycho2ColourOf (which entry is the
                            star's), starColour, the choice between the two,
                            and throughRelation, a relation at that choice.
  star-colour-calibration.test.ts
                            Tycho-2's stated error against what it misses by
                            on the stars Gaia measured alone.
```

`calibratedPhotometry` asks for every band present and finite, and `G` above
`GAIA_PHOTOMETRY_SATURATION_G`, and returns the values rather than a boolean,
so the algebra downstream reads the numbers the gate accepted.

## Whose colour it is

Gaia measures `G` by fitting each star's image, and BP and RP by summing the
light in a 3.5″ × 2.1″ window ([Riello 2021](/data/papers/index.md#riello2021)
Sect. 9.3). In a close pair `G` is one star's and `BP − RP` is both stars'.

**The colour with the smaller error wins** (`starColour`), between Gaia's own
and the one the star's Tycho-2 entry gives ([Riello 2021](/data/papers/index.md#riello2021),
Table C.2, from `BT − VT`). No limit decides it: how mixed Gaia's colour is, how
well Tycho-2 measured its own, and whether the entry is the star's at all each
enter as error ([Each colour's error](#each-colours-error)).

`separatedColour` offers an entry only where Tycho-2 split the star from a
neighbour inside that window (`MIXING_NEIGHBOUR_ARCSEC`), since any other entry
mixes the same light, and where `BT − VT` is in the relations' published range,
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

**Gaia's** (`gaiaColourError`) comes from one physical fact: a neighbour only
adds light. [Riello 2021](/data/papers/index.md#riello2021) (Table 2) gives the BP plus RP light
an isolated star has for its G and colour, so the star's own colour is one at
which an isolated star of its `G` gives no more BP, and no more RP, than was
measured (`possibleColours`). With no excess light that is Gaia's colour alone
and the error is 0. With excess it is a range, and the error is the
root-mean-square distance from Gaia's colour across it, the neighbour's colour
being unknown. A red star's range stays narrow on the blue side, so a red giant
keeps its colour.

**Tycho-2's** adds three terms in quadrature: the relation's published scatter,
0.068; the errors on BT and VT, through its slope; and how far the `G` the
entry's bands predict ([Riello 2021](/data/papers/index.md#riello2021), `G − VT`) misses the
star's own. An entry holding a neighbour's light misses by magnitudes, so it
loses: 22 PsA's companion matches 22 PsA's own entry, three magnitudes brighter.
On the 1,709 separated stars whose excess is within 0.02 of none, the miss in colour grows one
for one with that miss in `G`:

| miss in G | n | miss in colour, rms | stated error, rms |
|---|---|---|---|
| under 0.1 | 1,501 | 0.058 | 0.088 |
| 0.1 – 0.2 | 147 | 0.124 | 0.172 |
| 0.2 – 0.4 | 48 | 0.240 | 0.321 |
| above 0.4 | 13 | 0.435 | 0.654 |

`star-colour-calibration.test.ts` recomputes the check on the committed tables.

### Against Hipparcos

Hipparcos measured the components of many pairs separately in its own `Hp`
band, which neither colour enters: `I/239` `h_dm_com`, 24,590 rows, read from
VizieR's IDIA mirror and not kept in the repo. A component with an `Hp` error
up to 0.03 is joined to the Gaia source within 0.5″ of its J1991.25 place, the
source carried back on its own motion, where no other is within twice that
distance and `G` is within 1.5 mag of `Hp`. Residual of `G − Hp` against
[Riello 2021](/data/papers/index.md#riello2021)'s `G − Hp` relation at each colour, median /
90th percentile (2027-01-01):

| | n | Gaia's colour | Tycho-2's | the rule's |
|---|---|---|---|---|
| every separated star | 4,646 | 0.015 / 0.057 | 0.016 / 0.054 | 0.014 / 0.044 |
| where the rule takes Tycho-2's | 2,312 | 0.021 / 0.079 | 0.016 / 0.054 | |
| where it keeps Gaia's | 2,334 | 0.013 / 0.034 | 0.016 / 0.053 | |

Tycho-2's own V is no better than today's transform: against the `Hp`-derived V
of the 410 most mixed stars its 90th percentile is 0.152, where the transform
gives 0.115 at Gaia's colour and 0.067 at Tycho-2's.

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
