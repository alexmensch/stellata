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
  colour-index-pure.ts (+ test)  Table 5.9 G−B relation, B−V as the
                                 difference of the two relations, the
                                 synthetic tier's measured colour bound, and
                                 the five-tier ci cascade with its
                                 observed-vs-intrinsic verdict. Pure.
  brightness-colour-lineage-pure.ts
    (+ test)                     V, spectral class, B−V and de-extinction
                                 as a lineage stage: its codes, the
                                 BrightnessColour each walked row hands
                                 on, its one serialiser, its count block
                                 type and the build-log summary over it
                                 (#brightness-colour-lineage).
  gspc-source.ts                 GAIA_GSPC and HIP_PHOTOMETRY, the two
  hip-photometry-source.ts       tables declared (../../util/sources/).
  gspc-parse.ts (+ test)         data/gaia/gaia_dr3_gspc.tsv → source_id →
                                 synthetic Johnson B−V + the archive's
                                 validated-range flag.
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
([Brightness-colour lineage](#brightness-colour-lineage)): `gaia_riello` **<!-- count:build-catalog/brightness-colour.v.gaia-riello.gaia-colour -->956,593<!-- /count -->** at Gaia's own colour and
**<!-- count:build-catalog/brightness-colour.v.gaia-riello.combined-colour -->7,240<!-- /count -->** combined with Tycho-2's ·
`printed_hip` **<!-- count:build-catalog/brightness-colour.v.printed-hip.gaia-not-applicable -->951<!-- /count -->** where Gaia's relation does not apply
and **<!-- count:build-catalog/brightness-colour.v.printed-hip.brightest-of-dust-dimmed -->2<!-- /count -->** as a dust-dimmed star's brightest reading · `tycho2` **<!-- count:build-catalog/brightness-colour.v.tycho2.inside-bt-vt-range -->187<!-- /count -->** inside its counted
colour range and **<!-- count:build-catalog/brightness-colour.v.tycho2.outside-bt-vt-range -->6<!-- /count -->** outside · `gliese` **<!-- count:build-catalog/brightness-colour.v.gliese -->22<!-- /count -->** · `curated`
**<!-- count:build-catalog/brightness-colour.v.curated -->1<!-- /count -->**, residual `none` **<!-- count:build-catalog/brightness-colour.v.none -->636<!-- /count -->** — rows no tier lights, which park
as `no_v_magnitude`, so a shipped record never carries it (`ShippedBrightness`'s
type rules it out).

`resolveVMagnitude` returns the shared cascade shape
(`CascadeResult`, `../cascade-result.ts`): the value **and** the tier that
produced it, which the stage's lineage codes, the source row it read (the Gaia
row, or the HIP, Tycho-2 or Gliese row each `printedVLookups` answer cites),
and on any result the Riello transform's refusal of the row's Gaia photometry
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

That is the opposite call from [Where the colour bound comes from](#where-the-colour-bound-comes-from), which
refuses to extend Table 5.9 past Table 5.10 note (k). The difference is what sits
underneath: the ci cascade has three more tiers, so a refused row still gets
a colour, while a row this tier serves that carries no `gl` has **nothing
below it at all** — and V is a membership gate, so gating would cost that row
its record rather than its precision. A tier with no fall-through cannot
afford the same conservatism as one with three.

## The ci cascade

```
B−V = (G−V)(BP−RP) − (G−B)(BP−RP)    inside both relations' validity
  → printed `I/239` B−V               data/hipparcos/, keyed on the record's HIP
  → Gaia synthetic B−V                data/gaia/gaia_dr3_gspc.tsv, BP−RP ≤ 3.0
  → intrinsic spectral-class colour   rows with no Apsis or published Teff only
  → none                              the record bakes SOLAR_BV_FALLBACK
```

Per-tier routing over the shipped records: `gaia_relation` **<!-- count:build-catalog/brightness-colour.ci.gaia-relation.gaia-colour -->874,985<!-- /count -->** at Gaia's
own colour and **<!-- count:build-catalog/brightness-colour.ci.gaia-relation.combined-colour -->7,215<!-- /count -->** combined with Tycho-2's ·
`printed_hip_bv` **<!-- count:build-catalog/brightness-colour.ci.printed-hip-bv -->9,328<!-- /count -->** · `gspc` **<!-- count:build-catalog/brightness-colour.ci.gspc -->12,106<!-- /count -->** ·
`spectral_derived` **<!-- count:build-catalog/brightness-colour.ci.spectral-derived -->3,765<!-- /count -->** · `none` **<!-- count:build-catalog/brightness-colour.ci.none -->57,611<!-- /count -->**, which
bakes the solar colour. The relation carries the bulk; the two measured tiers under
it take the rows past its colour and saturation bounds, and the rest reach
neither and take a derived colour or none.

`resolveColourIndex` returns the shared cascade shape
(`../cascade-result.ts`): the tier, its value with the rows it rests on (the
spectral-derived tier cites the rows its class came from), and every candidate
it passed over with the gate that refused it and the row it read — the derived
tier's `apsis_teff_renders` cites the Apsis row whose Teff the shader renders
instead. **Whether the value is observed-convention is a function of the
tier**, `ciIsObserved(via)`, and not a convenience: build-time de-extinction
subtracts `A_V / R_V` from an observed B−V and must leave an intrinsic one
alone, and deciding that at the dust integral from anything but the tier
means deciding it a second time, in a place that no longer knows which tier
ran. The three measured tiers are observed; the spectral-class colour and the
solar value a `none` row bakes are intrinsic. `companionCiIsObserved` states
the same contract for promoted companions.

<a id="the-derived-tier-gate"></a>The derived tier is gated on `apsisTeff === null && publishedTeff === null`
because the shader is a two-tier read —
`iTeffApsis > 0 ? Ballesteros(iTeffApsis) : iCi`, a published Teff filling that
slot too — so a star with either never renders its baked `ci`. The measured tiers are ungated:
storing a measurement costs nothing and the field is read by more than the
shader.

### Why the GSPC tier does not gate on the flag

The synthetic photometry ships a per-band flag for whether the source sits
inside the range the Johnson standardisation was *validated* over. Gating on
it would leave the tier serving **zero** rows: the flag's region and this
tier's window do not intersect anywhere in this catalogue, which is bright
enough that 96% of it sits below the flag's own bright bound
([The GSPC validated-range flag](/data/gaia/README.md#the-gspc-validated-range-flag--1-means-in-range) has the measured
region). `gspcBMinusV` holds that as a tripwire: a flagged row the tier
would serve fails the build, naming the row, since it means the flag moved
upstream.

Ignoring a published validity bound is what [Where the colour bound comes
from](#where-the-colour-bound-comes-from) refuses to do for the Table-5.9 relation, so the difference matters:
**that bound is on a fit, this one is mostly on a correction.** The relation
is a polynomial in `BP−RP` whose extrapolation is unconstrained by anything.
GSPC's magnitudes are each star's own BP/RP spectrum integrated through the
passband — a measurement of that star — and
[Montegriffo 2023](/data/papers/index.md#montegriffo2023) Sect. 6.2 calls a
flag-0 magnitude *"an extrapolation of the adopted standardisation"*, i.e. of
the correction tying the result to the ground system, not of the integration.

**"Mostly" is load-bearing on the bright side.** Past the flag's `G` ≈ 10.7
edge, Sect. 3.2 of the same paper attributes the loss of millimag accuracy to a
BP/RP spectrometer configuration change at `G` ≈ 11.5 — that one degrades
XP's *internal* calibration, not just the standardisation on top. This whole
catalogue sits there, so the tier is knowingly using XP spectra outside their
best-calibrated regime, and the measurement below is what bounds the cost.

Against the Table-5.9 relation over the rows the relation *does* cover, the
flag makes no difference — flag-valid rows disagree by p50 0.020 / p99 0.141
(n=21,863), flag-invalid ones by p50 0.023 / p99 0.139 (n=242,534), and the
flag-invalid median holds between 0.037 (`G` 4–5) and 0.016 (`G` 11–12).
That is inside the composed σ of the two relations (0.030 ⊕ 0.063 = 0.070),
so the bright-side cost is real but small against the alternative, which for
these rows is a colour guessed from a spectral-class letter.

Against printed `I/239` B−V, binned by colour:

| BP−RP | n | p50 | p90 |
|---|---|---|---|
| 1.75 – 2.50 | 5,775 | 0.031 | 0.108 |
| 2.50 – 3.00 | 858 | 0.043 | 0.127 |
| 3.00 – 4.00 | 339 | 0.135 | 0.253 |
| 4.00+ | 40 | 0.338 | 0.444 |

`GSPC_BP_RP_MAX = 3.0` is that knee — the same discipline as
`GAIA_PHOTOMETRY_SATURATION_G`, a bound calibrated against a distribution
rather than adopted from a header. The paper backs it independently: the
flag's red edge sits at 2.6 because the Landolt/Stetson standard collections
thin out past `BP−RP` ≈ 2 and disagree by 3–5% there, but its Sect. 3.2 reports that
the handful of red giants they do carry over `1.5 < BP−RP < 3.5` *"match the
same locus of the bulk of the other stars ... within <10.0 mmag"*. The
standardisation was checked past its own flag, and held.

**The bound is red-only on purpose.** The flag's box closes at `BP−RP` −0.5
on the blue side and so does the relation, but nine unsaturated catalogue
rows sit blue of it, eight of those carry a GSPC row, and all eight carry a
HIP — so printed takes every one of them before this tier is reached. A blue
gate is unreachable today, and on the day a row did reach it, it would trade
a synthetic colour near −0.33 (the value those eight carry, and the right
one for the hot stars they are) for a spectral-class guess.

**Printed sits ABOVE synthetic**, inverting the tier order
[§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) states, and for the same reason the bound
exists: outside the standardisation the synthetic value is not tied to the
ground system, while `I/239` B−V is a calibrated measurement on it. Both
corpus rows carrying values from both tiers prefer printed — Barnard's Star
(pinned 1.57; printed 1.570, synthetic 1.694) and HD 75632 (pinned 1.39;
printed 1.385, synthetic 1.357) — and both fail the corpus at the ±0.03
tolerance under the contract's order. The synthetic tier's job is the ~9.2k
rows Hipparcos never observed, which no other measured source reaches.

**Neither |Δ|-against-the-relation figure on this page ranks the two tiers**,
and read side by side they appear to — synthetic disagrees with Table 5.9 by
p50 0.023 where [Where the colour bound comes from](#where-the-colour-bound-comes-from) has a printed cell
disagreeing by p50 0.052. Two reasons that is not a ranking. The references
differ: that section measures **AT-HYG's** cell, not the `I/239` tier.
And both are measured only where the relation itself applies, `BP−RP` ≤ 1.75
— which is precisely where neither of these tiers runs. Where they do
compete, past the relation's bound, there is no third measurement to rank
them by, so the ordering rests on the physical argument above and on the two
corpus rows that carry both.

### Where the colour bound comes from

Table 5.10 note (k) restricts `G − B` to **M giants** past `BP−RP` 1.75, and
this build cannot tell a giant from a dwarf on the no-Apsis population the
tier serves — `lumClass` is 255 for most of it. So 1.75, not the relation's
stated 4.0, is what `gaiaBMinusV` gates on.

Measured against **AT-HYG's** printed `ci` cell over the no-Apsis
population — not the `I/239` tier that replaced it, and both sides
observed-convention, so the comparison is like-for-like — the published note
is visible in the data:

| BP−RP | n | p50 | p99 | max |
|---|---|---|---|---|
| −0.5 – 0.4 | 22,406 | 0.041 | 0.368 | 2.768 |
| 0.4 – 0.8 | 15,642 | 0.063 | 0.545 | 1.876 |
| 0.8 – 1.2 | 3,304 | 0.094 | 0.685 | 1.441 |
| 1.2 – 1.75 | 1,672 | 0.222 | 0.776 | 2.241 |
| 1.75 – 2.5 | 504 | 0.209 | 0.951 | 1.385 |
| 2.5 – 3.0 | 133 | 0.574 | 2.104 | 2.668 |
| 3.0 – 4.0 | 189 | 1.258 | 2.727 | 3.911 |

Whole accepted range: **p50 0.052, p99 0.513, max 2.768** over 43,024 rows.

**The measured knee is at 2.5, not 1.75** — the published bound is the more
conservative of the two, and it is the one applied, because a note about
which luminosity class a fit covers is a statement about validity that a
disagreement distribution cannot overturn. It costs 912 no-Apsis rows
(2% of the population reachable at 4.0), which fall through to the two
measured tiers below rather than to a derived colour.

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
GCVS's: <!-- count:build-catalog/brightness-colour.v.gcvs-middle -->1,902<!-- /count --> records.
Gaia's V is a mean over 2014–2017, and for a star that spends most of its
cycle faint, or changed little in those years, a mean is not the middle. Measured 2027-01-02, half the amplitude either side of the ordinary
cascade's V put the peak more than 1 mag from GCVS's on 111 of 268 Miras, 7 of
621 semiregular stars and 1 of 302 Cepheids; R Leo peaked at V 6.90 against 4.4.

It applies where GCVS gives a period, a class other than eclipsing or
ellipsoidal, and both magnitudes in V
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
