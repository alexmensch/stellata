# Photometry

Per-record photometric quantities derived from Gaia DR3 broadband
magnitudes: the Johnson V and B−V cascades, and the published relations
behind them. The contract is [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers); the per-row
pipeline that consumes this is [Per-row pipeline](../parse/README.md#per-row-pipeline).

## Files in this area

```
scripts/catalog/photometry/
  gaia-photometry/               The Gaia bands, their validity gate and
                                 whose colour the relations read
                                 (own README).
  v-magnitude-pure.ts (+ test)   Riello 2021 (/data/papers/index.md#riello2021)
                                 G−V relation, the gated
                                 transform over it, the V cascade, which
                                 tiers yield a system blend, and
                                 `PRINTED_V_TIERS` — the printed tiers' order,
                                 stated once. `printedV` walks it for the
                                 cascade AND for both binding gates, so the
                                 record side and the label side cannot drift
                                 on reachable evidence; every tier arrives in
                                 one `printedVLookups` bundle built from the
                                 parsed HIP, Tycho-2 and Gliese tables, since
                                 a site supplying only some of them narrows a
                                 gate silently. Pure.
  colour-index/                  The B−V cascade: Table 5.9's G−B relation,
                                 the Gaia synthetic photometry and the tiers
                                 over them (own README).
  brightness-colour-lineage-pure.ts
    (+ test)                     V, spectral class, B−V and de-extinction
                                 as a lineage stage: its codes, the
                                 BrightnessColour each walked row hands
                                 on, its one serialiser, its count block
                                 type and the build-log summary over it
                                 (#brightness-colour-lineage).
  hip-photometry-source.ts       HIP_PHOTOMETRY declared (../../util/sources/).
  hip-photometry-parse-pure.ts   data/hipparcos/hip_main_vmag.tsv → HIP →
    (+ test)                     printed Johnson V and B−V, as two maps off
                                 one walk, plus `printedByHip` — the one
                                 HIP-keyed read of either. The ci cascade
                                 calls it for B−V, and the binaries' Stage 1
                                 for the V it gates the HIP cross-walk on; V
                                 reaches its other readers (the V cascade,
                                 both binding gates, the astrometry request)
                                 as `printedVLookups`'s `printed_hip` tier,
                                 which calls it too.
                                 The same walk lists every HIP and HD the
                                 slice publishes and its HIP → HD pairing,
                                 which ../primaries/primaries-tables.ts reads as
                                 I/239, and each double-star entry's
                                 reference component (`m_hip`'s first
                                 letter) with the other component's
                                 measured ρ / θ, which the binaries' Stage 1
                                 indexes: one parse for every reader.
  photometry-fixture.ts          Test-only GaiaPhotometry builders, plus
                                 `printedVOf` / `NO_PRINTED_V` —
                                 a `printedVLookups` over literal maps. A
                                 module, not an export from a test file: all
                                 three suites here build these rows, both
                                 relations are functions of BP−RP alone so
                                 `atColour` belongs with them, and suites in
                                 ../classic-ids/ and ../membership/ weigh a
                                 binding candidate against the printed
                                 tiers. `PI_AQL`, the measured pair the colour
                                 tests in both pipelines read.
```

## The published relations

Both transforms come from **one table** — [Carrasco 2022](/data/papers/index.md#gaiadr3doc)
Sect. 5.5.1, Table 5.9 — as polynomials in `BP − RP`. Its `G − V` row is
[Riello 2021](/data/papers/index.md#riello2021)'s App. C cubic (Tables C.1–C.2); its `G − B` row is
a DR3-era fit the paper does not carry:

| Relation | Degree | σ | Stated range |
| --- | --- | --- | --- |
| `G − V` | cubic | 0.03017 | −0.5 … 5.0 |
| `G − B` | quartic | 0.0633 | −0.5 … 4.0, M giants only past 1.75 |

That shared provenance is what makes `B − V = (G − V) − (G − B)` a published
quantity rather than a composed guess: same independent variable, same fit
population, and `G` cancels out of the difference entirely.

Both cascades read G and `BP − RP` through `starColour`
([Whose colour it is](gaia-photometry/README.md#whose-colour-it-is)), which
applies the gate the relations share and combines Gaia's colour with the
star's own Tycho-2 entry's, each weighted by its error. Each
relation then applies its own colour range on top.

## The V cascade

```
V = G − f(BP−RP)      Riello 2021 (/data/papers/index.md#riello2021), inside the relation's validity,
                       BP−RP being Gaia's, or combined with Tycho-2's
  → printed HIP V      data/hipparcos/hip_main_vmag.tsv (I/239 Vmag)
  → Tycho-2 V          VT − 0.090(BT−VT), SP-1200 Sect. 1.3, on the record's TYC
  → Gliese Vmag        data/gliese/gliese_v70a.tsv, on the record's GJ
  → curated            Sol alone
```

Two kinds of variable leave this order: a star [its own dust dims](#dust-dimmed-stars)
and a [pulsating one](#pulsating-stars) GCVS prints a V range for.

Per-tier routing, the stage's count block over every row that reached the V step
([Brightness-colour lineage](#brightness-colour-lineage)): `gaia_riello` **<!-- count:build-catalog/brightness-colour.v.gaia-riello.gaia-colour -->954,947<!-- /count -->** at Gaia's own colour and
**<!-- count:build-catalog/brightness-colour.v.gaia-riello.combined-colour -->7,230<!-- /count -->** combined with Tycho-2's ·
`printed_hip` **<!-- count:build-catalog/brightness-colour.v.printed-hip.gaia-not-applicable -->770<!-- /count -->** where Gaia's relation does not apply
and **<!-- count:build-catalog/brightness-colour.v.printed-hip.brightest-of-dust-dimmed -->2<!-- /count -->** as a dust-dimmed star's brightest reading · `tycho2` **<!-- count:build-catalog/brightness-colour.v.tycho2.inside-bt-vt-range -->126<!-- /count -->** inside its counted
colour range and **<!-- count:build-catalog/brightness-colour.v.tycho2.outside-bt-vt-range -->3<!-- /count -->** outside · `gliese` **<!-- count:build-catalog/brightness-colour.v.gliese -->22<!-- /count -->** · `curated`
**<!-- count:build-catalog/brightness-colour.v.curated -->1<!-- /count -->**, residual `none` **<!-- count:build-catalog/brightness-colour.v.none -->635<!-- /count -->** — rows no tier lights, which park
as `no_v_magnitude`, so a shipped record never carries it (`ShippedBrightness`'s
type rules it out).

`resolveVMagnitude` returns the shared cascade shape
(`CascadeResult`, `../cascade-result.ts`): the value **and** the tier that
produced it, which the stage's lineage codes, the source row it read (the Gaia
row, or the HIP, Tycho-2 or Gliese row each `printedVLookups` answer cites),
and on any result below `gcvs_middle`, which answers before Gaia is read, the Riello transform's refusal of the row's Gaia photometry
(`uncalibrated` or `colour_out_of_range`), citing that row. The tier also rides on the record,
because it answers a question no consumer can answer from the magnitude alone.

**There is no SIMBAD tier**, though [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) projected
one. Gliese reaches every row Tycho-2 misses, and for the handful that would
have fallen through to SIMBAD the pull holds fluxes in `B`, `J`, `H`, `K`,
`R`, `g`, `r`, `i` and `G` and no `V` at all — so the [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) rule that a SIMBAD
tier serves only cohorts no first-order catalogue reaches leaves it nothing
to serve. Nor is CNS5 a candidate: it publishes no Johnson V either
(`data/gliese/README.md`).

### The Tycho-2 tier runs outside its published colour range

[ESA 1997](/data/papers/index.md#esa1997) (SP-1200) states
`V = VT − 0.090(BT−VT)` over −0.2 < `BT−VT` < 1.8; the build counts against
a wider [−0.25, 2.0] (`TYCHO2_BT_MINUS_VT_MIN` / `MAX`), a bound with no
recorded source — which to count against is an open decision
(`stellata-uadc.69.5`). Rows outside it sit on both the red and the blue side,
where the linear form runs bright against the printed cell it replaces.
`tycho2VMagnitude` transforms them anyway, and the stage codes them apart,
`v.tycho2.outside-bt-vt-range`, so a shift upstream moves the count snapshot.

That is the opposite call from [Where the colour bound comes from](colour-index/README.md#where-the-colour-bound-comes-from), which
refuses to extend Table 5.9 past Table 5.10 note (k). The difference is what sits
underneath: the ci cascade has three more tiers, so a refused row still gets
a colour, while a row this tier serves that carries no `gl` has **nothing
below it at all** — and V is a membership gate, so gating would cost that row
its record rather than its precision. A tier with no fall-through cannot
afford the same conservatism as one with three.

## Dust-dimmed stars

A star its own dust hides or dims
([which ones](../parse/gcvs/README.md#dust-dimmed-stars)) ships the light of the
star, so the reading through the least dust wins, not the highest tier. Its V
is the published level it holds between fades (`published`,
[`v_mag`](/data/dust-dimmed/README.md#what-each-quantity-is)) where a paper
states one: R CrB 5.8, RY Sgr 6.36, UW Cen 9.33, S Aps 9.7, V CrA 9.75.
Otherwise it is the brightest of

- the Gaia-derived V;
- the printed Hipparcos V;
- GCVS's V at maximum light (`gcvs_max`), which no other star reads.

R CrB shows why: Gaia's 2014–2017 mean sat inside its 2007–2018 minimum, V
9.38, where GCVS prints 5.71 at maximum. Each dimmer reading is a
`dimmed_by_dust` refusal, and each reading a published level displaces a
`published_level_stated` one. Where none of the three reads the star, the ordinary
cascade runs (WX CrA, on Tycho-2).

Dust also reddens, so its B−V comes from whichever of Gaia and Hipparcos read
the star brighter (`clearerCatalogue`): R CrB takes Hipparcos's 0.608, not the
1.34 Gaia saw through the minimum, and RS Tel keeps Gaia's. That catalogue's
tiers go first (`CLEARER_CI_TIERS`), Gaia's relation and its synthetic colour
both ahead of the printed one where Gaia is the clearer; GCVS states no colour.
The viewer draws the star from its published temperature, where there is one,
as it draws any other from its Apsis one.

## Pulsating stars

A star the viewer pulses ships the middle of the V range GCVS prints for it
(`gcvs_middle`), ahead of every tier above, so the drawn maximum and minimum are
GCVS's, with the light of any companion inside them
([A pulsating anchor](../companions/post-passes/README.md#a-pulsating-anchor)): <!-- count:build-catalog/brightness-colour.v.gcvs-middle -->1,902<!-- /count --> records.
Gaia's V is a mean over 2014–2017, and for a star that spends most of its
cycle faint, or changed little in those years, a mean is not the middle. Measured 2027-01-02, half the amplitude either side of the ordinary
cascade's V put the peak more than 1 mag from GCVS's on 111 of 268 Miras, 7 of
621 semiregular stars and 1 of 302 Cepheids; R Leo peaked at V 6.90 against 4.4.

It applies where GCVS gives a period, a class other than eclipsing,
ellipsoidal or [nova](../parse/gcvs/README.md#outbursting-stars), and both magnitudes in V
([The level a star swings about](../parse/gcvs/README.md#the-level-a-star-swings-about)).
Every other variable keeps the ordinary cascade: no fixed offset turns a `p`,
`Hp` or `B` range into V. The colour order is untouched.

Physical radius derives from absolute magnitude, so a star's drawn size follows its new
level.

## Which tiers give a system blend — `vTierIsSystemBlend`

A printed tier publishes one magnitude per catalogue entry, and a close pair is
one entry, so `printed_hip`, `tycho2` and `gliese` V all sum every component
the catalogue failed to split, and so do `gcvs_max`, `gcvs_middle` and `published`. A Gliese cell naming a component V/70A never
resolved also falls back to the system entry (`Gl 165A` reads the `Gl 165 AB`
row). `gaia_riello` does not: Gaia deblends a large part of
the sub-arcsec population into per-component sources, and on 2,971 of the pairs
whose secondary row carries the primary's source_id the transformed V lands
nearer WDS's component-A magnitude than the pair blend in ~46% of cases —
against ~13% for the printed tier, which is the signature of Gaia having
resolved the pair the cross-match could not.

Anything subtracting a companion's flux from a record must gate on this or it
double-counts: [Anchor flux conservation](../companions/post-passes/README.md#anchor-flux-conservation) is the
consumer, and `RIELLO_G_MINUS_V_SIGMA` is the decisive margin its subset solve
compares hypotheses at, since a Gaia-derived V is only good to that σ.

**absmag is derived from this V, never tabulated.** `absoluteMagnitude` (`src/astro-core/perceptual-magnitude.ts`)
runs once on the final distance the override stack settled, so a distance
override cannot place a star at a new distance while lighting it for the old
one — that class of bug is unreachable rather than guarded against.

## The bright rescue tier is a condition, not a magnitude cut

[§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) defines the bright tier as *rows whose Gaia
photometry is missing or outside the transform's validity*, and the
`v.printed-hip.gaia-not-applicable` branch is exactly that set — saturated sources, rows with a
band missing, and colours outside the published range all land there without
anything applying a magnitude threshold from outside. A star is never
routed by how famous it is. The tier's other branch is a dust-dimmed star whose
printed V is its brightest reading ([Dust-dimmed stars](#dust-dimmed-stars)).

## Brightness-colour lineage

`build:catalog`'s record walk writes a second [lineage](../lineage/README.md)
stage beside placement (`brightness-colour-lineage-pure.ts`). `readStars`
hands on one `BrightnessColour` per manifest row that reached V, keyed on
its origin key, and `brightnessColourLineageRows` serialises it through an
exhaustive `switch`:

- a row a later placement step parked (`no_v_magnitude`, `no_position`)
  writes the V cascade alone; one parked on parallax never reached V and
  writes nothing here;
- a shipped record writes V, spectral class, B−V and the de-extinction, in
  walk order;
- each cascade writes its outcome code and a `refused` row per candidate
  it passed over, the candidate's tier in `params` (a SIMBAD spectral
  refusal adds the `namespace` that reached the row); a refusal code names
  the rule, never the tier. A printed V tier is its own outcome code;
  Tycho-2's splits by whether `BT−VT` sat inside the range the reduction
  is counted against (`v.tycho2.inside-bt-vt-range` /
  `outside-bt-vt-range`), and `spectral.simbad.*` by the namespace that
  found the row;
- every row cites, as evidence, the source rows its cascade read
  (`CascadeResult`, `../cascade-result.ts`), and no measured value;
- the dust row names the map in its code and which values it corrected
  (`absmag-and-ci`, or `absmag-only` where the B−V is intrinsic), with
  `params.av` the A_V subtracted, to `AV_PARAM_DECIMALS` places
  (`dustParams`, which promotion's dust rows share). Its
  source row is the whole grid, so it cites none.

The stage founds no record, writes no identity rows, and every code's
effect is `none`. It covers the walk's values: a minted companion's
absmag, colour and A_V come from its `multiples.tsv` row, and promotion writes
their rows ([Promotion lineage](../companions/promotion-lineage/README.md#promotion-lineage)).
A walked record whose absmag a later pass changes carries that pass's row
too: coherence's `coherence.moved.brightness`
([Coherence lineage](../multiplicity/README.md#coherence-lineage)) and
promotion's `promotion.existing.*` for re-curation and anchor dimming.

Its count block is its lines folded per live code (`countedStageLineage`,
[Counts fold from lineage](../lineage/README.md#counts-fold-from-lineage)),
filed in the count snapshot as stage `brightness-colour`; the V codes count
every row that reached the V step, a parked one included, and the spectral, colour
and dust codes the shipped records. `brightnessColourSummary` is the build
log's lines over it.

Measured 2026-11-08 on the full tree: 4,004,719 rows (444 MB plain), 38.6 MB
gzipped in 4.1 s without a diff, 1.1 s of it reading the spill back — larger
than placement's, since nearly every record cites its Gaia row on both its V
and its colour row and writes a dust row. The walk's spill writes (~0.2 s)
fall outside that window. `BRIGHTNESS_COLOUR_LINEAGE_BUDGET` pins 42.4 MB and
60 s: a CI run took 25.3 s with no diff, main holding no baseline for the
stage yet (2026-11-08). Its first diffed run adds a diff phase CI has not
measured; placement's, over a file of similar size, takes 12.5 s in CI
([Placement lineage](../distance/README.md#placement-lineage)), which puts it near 38 s. Held in memory beside placement's, these
lines took `build:catalog` past its 3,481 MiB budget
([CI heap budget](../../util/heap-budget/README.md)), so the walk spills them
to a `LineSpill` ([Storage and cost](../lineage/storage/README.md)).

## Citation

[Riello 2021](/data/papers/index.md#riello2021) App. C, Table C.2 for
`G − V`; [Carrasco 2022](/data/papers/index.md#gaiadr3doc) Sect. 5.5.1, Table 5.9 for
`G − B`. DR3 ships EDR3's photometry
unchanged, so the EDR3 calibration is the one that applies. The coefficients,
σ, and colour range are pinned as literals in the test rather than imported
from the module, so a transcription slip fails rather than round-trips.

The test also pins the relation's **maximum, −0.02680**, which is a contract
with a consumer outside this folder rather than anything read here:
`refresh:gaia-magnitude` (`scripts/refresh/magnitude/`) selects catalogue membership on
`G` alone, and that selection is complete for a `V` floor only while the
relation keeps `V` fainter than `G` everywhere it applies. A successor
calibration whose peak went positive would oblige that pull to carry a margin
([Why the floor carries no margin](/data/gaia/README.md#why-the-floor-carries-no-margin)).
