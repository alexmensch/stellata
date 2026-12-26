# The parallax cascade

The measured parallax behind every record's distance. The last [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) cascade to
retire its printed cell, and the only one whose residual is a membership event:
rv and PM fall back to a null — zero motion, the star stays where it is —
whereas a record with no distance cannot be placed at all.

[Multi-layer distance refinement](../refinement/README.md#multi-layer-distance-refinement) owns the two override layers
that sit *above* this cascade; this file owns which parallax they override.

## Files in this area

```
scripts/catalog/distance/parallax/
  parallax-cascade.ts (+ test)  The cascade, the two precision constants, and
                                the `DistVia → BuildCounts` key map. The
                                `DistVia` enum itself is a record field, so it
                                is the record module's
                                (/src/catalog-format/record/catalog-pure.ts). Its skip rules are `refusedPublicationCited` from
                                ../gaia-distrust, fed the publications the
                                tiers above refused.
  pair-member-parallax.ts       The `pair_member_parallax` index: multiples.tsv
    (+ test)                    pair rows × the DR3 astrometry table, per WDS
                                root. Built once before the walk, in
                                ../../parse/read-stars-inputs.ts.
  simbad-sourced-ledger-tsv.ts  The `simbad_plx` records, by the two keys a
    (+ test)                    SIMBAD-based validator joins on — /docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers's
                                validation independence, and the file's codec
                                (SIMBAD_SOURCED_DISTANCES). Written by
                                ../../stages/walk-stage.ts, read by
                                ../../validate/validate-simbad-sample.ts.
  parked-ledger-pure.ts         The /docs/catalog-driver.md#61-record-parity dropped list's closed
    (+ test)
                                reason enum and its row. The parity gate
                                matches a row on recordKey
                                (../../lineage/identity/identity-pure.ts).
  own-parallax-pure.ts (+ test) ownParallaxDistance: a record's own parallax
                                as a distance and its error;
                                comparedParallaxDistances, two of them for a
                                gap; ownDistanceErrors, it over every record
                                (#a-records-own-parallax).
  own-distance-errors-tsv.ts    build/own-distance-errors.tsv's codec
    (+ test)                    (OWN_DISTANCE_ERRORS) and its rows.
  parked-ledger-tsv.ts          Its codec (PARKED_LEDGER), apart so a module
                                needing only the enum reaches no file. The
                                rows are a view of placement lineage's park
                                rows (../placement-lineage-pure.ts), the
                                consumer
                                ../../membership/membership-manifest-gate.test.ts.
```

## The cascade

`resolveParallax` runs per row inside `readStars`, and `dist = 1000 / plx`
unless an override layer replaces it. Counts pin as `dist*`. It returns the
shared cascade shape (`../../cascade-result.ts`): the tier and its parallax, or
`none`, and on either every parallax the floor or a skip rule refused, with
the tier and the reason. A `none` with refusals parks as
`refused_no_defensible_parallax`; one without, `no_parallax_published` —
unless a `multiples.tsv` secondary carries the record's Gaia source as its
own (`companionOwnGaiaSources`), when the walk defers it to the companion promotion
mints ([Per-row pipeline](../../parse/README.md#per-row-pipeline)).

The first three tiers are direct measurements, and
[the smallest error among them wins](#the-smallest-error-wins); the rest answer
in order.

| Tier | Key | Rows |
|---|---|---|
| `gaia_dr3_inversion` | the record's own DR3 parallax, calibrated ([Gaia DR3 parallax calibration](../gaia-calibration/README.md)) | see note |
| `hip2_parallax` | its own HIP, above the S/N floor | |
| `gliese_plx` | its own GJ in V/70A, trigonometric only | |
| `cns5_plx` | its own GJ, non-Gaia citation only | |
| `simbad_plx` | bibcoded, neither skip rule firing | |
| `pair_member_parallax` | a bound sibling's clean DR3 fit, calibrated | |
| `gliese_photometric_plx` | V/70A's colour/spectral estimate — not astrometry | <!-- count:build-catalog/distGliesePhotometricPlx -->15<!-- /count --> |
| `curated` | Sol alone | <!-- count:build-catalog/distCurated -->1<!-- /count --> |
| `none` | — | [§ 6](/docs/catalog-driver.md#6-parity--the-gate-on-any-membership-change) ledger drop |

**V/70A appears twice, and the order is the whole point.** Its resulting
parallax is trigonometric on about half its rows and a photometric or
spectroscopic estimate on the rest ([The parallax is half the column](/data/gliese/README.md#the-parallax-is-half-the-column-and-the-other-half-is-not-astrometry)),
so the two ship as separate tiers: the measurement above
SIMBAD, the estimate at the bottom of the cascade. Reading the column
unconditionally put an estimate above every bibcoded measurement of the star
itself, which is what Gl 92.1 / HD 14039 measured — 41.0 mas under `n_plx=r`
inverted to **24.390 pc**, against SIMBAD's bibcoded 29.9357 ± 0.1389 (S/N 216)
at **33.405 pc**, ~27% further out. 21 records moved onto a real parallax that
way. `distGliesePhotometricPlx` ratchets DOWN: each of its <!-- count:build-catalog/distGliesePhotometricPlx -->15<!-- /count --> is a record
waiting for someone to measure its parallax.

The estimate sits below even the bound-sibling tier, which is the only place the
ranking is not obvious. A sibling's fit measures a *different* star — but it
measures one, at this distance, and a colour-magnitude estimate measures
nothing. It is also **circular** here in a way no other tier is: a distance
derived from colour and spectral type, inverted, then used to derive the
record's own absolute magnitude, assumes the answer.

ξ UMa (Gl 423 A/B, V 4.33/4.80) is what the bottom tier keeps, and it is kept
rather than parked because nothing else reaches it: Gaia fitted position only
for both components, HIP 55203 is absent from HIP2 as orbit-corrupted, and CNS5
and SIMBAD both serve the withdrawn DR2 parallax the skip rule refuses. Its
distance is V/70A's 96.0 mas — 10.4167 pc, which is also what the printed cell
said, `dist_src=GJ` having been a transcription of this catalogue all along.
`distVia` is now what says so out loud.

Most `gaia_dr3_inversion` rows are then superseded by `bailer_jones`, which is
counted in its place rather than alongside it, so the two never double-count.
`lmc_kinematic` likewise replaces whatever tier a supergiant resolved.

<a id="the-smallest-error-wins"></a>**The smallest error wins among Gaia, HIP2 and V/70A's trigonometric
parallax**, in both pipelines, which call this one function. A tie keeps the
table's order, and a parallax with no stated error loses to any stated one. A
candidate listed above the winner is a `larger_error` refusal on the result.
Gaia's errors are the calibrated, inflated ones.

Gaia is the best measurement almost everywhere, and the exceptions are the
bright stars its detectors saturate on. Of the 104,797 records with both a Gaia
parallax and a HIP2 one above the floor, HIP2's error is the smaller on 441:
377 at G < 6, 424 with RUWE > 1.4 (2026-12-23). Checked against another member
of the same WDS system with a clean Gaia fit, which 37 of the 441 have, HIP2 is
the nearer on 22, and its 90th-percentile error is 22% against Gaia's 51% and
43% for the inverse-variance mean of the two. δ And (HIP 3092) is the shape:
Gaia 31.57 ± 0.45, HIP2 30.91 ± 0.15, its companion 30.95 ± 0.04 mas.

The rule compares stated errors, and an unreliable Gaia fit understates its
own. Of the RUWE > 1.4 records where Gaia's error is still the smaller, 591
have such a companion and Gaia is the nearer on 413, so the comparison holds
there too. Whether a fit may be trusted at all is `stellata-hooj.47.3`.

A record Gaia loses ships 1/parallax: Bailer-Jones publishes posteriors over
Gaia parallaxes alone, so its override never fires there. The correction given
up is a median 0.4% on the 441, against a median 6.3% for the change of
source. HIP2's S/N is below 5 on 12 of them, which
`distLowPrecisionParallax` counts.

**The bottom tier lends rather than serves.** Every tier above it states a
measurement of *this* record; `pair_member_parallax` states one of its bound
sibling's. That is why it sits below even the second-order indices — a
neighbour's fit is a weaker claim than a poor citation of the star's own — and
above `none` only because the alternative is no record at all. The physical
warrant is the one system distance coherence already ships
catalogue-wide ([System distance coherence](../../multiplicity/README.md#system-distance-coherence)): a
bound pair's components share a distance to a part in a million. It borrows
that pass's anchor gate outright (`isCoherenceAnchorGrade` — parallax > 0,
RUWE ≤ 1.4, `ipd_frac_multi_peak` ≤ 2 on the 0–100 scale, G ≥ 3.0), plus this
cascade's own S/N floor, so a sibling that could not anchor a system cannot
place a member either.

σ Orionis is the case the tier was built for. Its own source publishes no
parallax at all and reads `ipd_frac_multi_peak` 37; HIP2 states 3.04 ± 8.92 mas
(S/N 0.34), which the floor refuses. The same WDS root holds HIP 26551 D on its
own clean 5p solution — 2.4744 ± 0.0622 mas published, RUWE 1.0689, `ipd` 0,
2.5054 mas once the zero-point is applied (G 6.77, below El-Badry's
inflation range) — inverting to 399.1 ± 9.9 pc. [Schaefer 2016](/data/papers/index.md#schaefer2016)'s orbital
parallax, 387.5 ± 1.3 pc,
agrees at 1.16 σ. Both say the 328.9 pc the floor refused is ~20% wrong.

<a id="the-tiers-reach-is-bounded-by-measurement-quality-not-by-our-request"></a>**The tier's reach is bounded by measurement quality, not by our request**, and
the index counts that where it decides it rather than over the parked set —
which moves with every membership change and so cannot be quoted. Over the
16,126 pair-row sources the per-root dedup admits:

| Count | Today | Why it is not a candidate |
|---|---|---|
| `pairMemberParallaxEntries` | **<!-- count:build-catalog/pairMemberParallaxEntries -->10,445<!-- /count -->** | kept: anchor-grade, above the floor |
| `pairMemberSiblingNotAnchorGrade` | <!-- count:build-catalog/pairMemberSiblingNotAnchorGrade -->9,521<!-- /count --> | RUWE, a blended image, or a saturated G — `isCoherenceAnchorGrade` |
| `pairMemberSiblingNoParallax` | <!-- count:build-catalog/pairMemberSiblingNoParallax -->1,754<!-- /count --> | Gaia has the source and published none |
| `pairMemberSiblingBelowSnFloor` | <!-- count:build-catalog/pairMemberSiblingBelowSnFloor -->3<!-- /count --> | anchor-grade, inversion undefined |
| `unpulled` | **none**: the build fails, naming each source and its `multiples.tsv` row | the pull carries no row for the source at all |

The five are a partition, so the table sums to the dedup's input and a new
refusal path has to be classified before it can hide in prose. That input
exceeds the request's own id count ([The request is a union](../../astrometry-request/README.md#the-request-is-a-union-and-why-that-is-not-a-compromise))
because the dedup is per ROOT: a source under two WDS
roots is a candidate for each, and counted once for each. **`unpulled` is the
gated one**: it is the astrometry request under-covering the binaries'
candidates, which hold every pair member, the one cause a re-pull can fix, so `buildPairMemberParallaxIndex`
lists those sources and `loadReadStarsInputs` fails the build on any, before
the walk (`unpulledSiblingsMessage`). It is a check on an input index rather
than on a record, so it sits beside lineage, not in it. `notAnchorGrade` dominating is the finding — four in five of the 7,858
refusals are on fit quality, not on coverage.

**The live tier size is `distPairMemberParallax`**
(`../../build-catalog-expected.json`), and it is smaller than the index by
orders of magnitude: a candidate only serves a record whose own cascade reached
nothing, and most roots holding one hold no such record.

**A sibling's parallax is read on the sibling's OWN `gaia_source_id`**, and the
index drops a repeated one per root. Stage 2/3 bind a single blended source to
every component row of a sub-arcsec pair, so a root's rows routinely repeat the
primary's id; reading the astrometry table on it twice would hand a member back
the fit it already carries, dressed as a sibling's.

**Sol takes the curated tier**: it carries no identifier any tier keys on,
and its distance is zero rather than a parallax. The tier answers with the
`OriginPlacement` its curated record states, the one record that supplies the
direction, V and spectral cascades' curated tiers too
([Curated records](../../record/README.md#curated-records)).

## A record's own parallax

`ownParallaxDistance` is the record's own measurement whichever tier placed
it: [the smallest error](#the-smallest-error-wins) among its Gaia DR3 parallax,
calibrated ([Gaia DR3 parallax calibration](../gaia-calibration/README.md)) and
flagged or not, its HIP2 one and its V/70A trigonometric one, both above the
S/N floor (`resolveOwnParallax`), inverted with the error propagated; `null`
when it has none.
`comparedParallaxDistances` is two records' own distances for a gap between
them, two Gaia ones on their common footing
([Comparing two rows](../gaia-calibration/README.md#comparing-two-rows));
system distance coherence weighs its depth gaps by it
([System distance coherence](../../multiplicity/README.md#system-distance-coherence)).
`build:catalog` writes each record's own error, the inflated one on a Gaia
parallax, for every shipped record, by SID, to `build/own-distance-errors.tsv`, `none` for a record with no parallax, over
the sorted records once promotion has minted every companion; rule 4 of
[the catalogue invariants](../../validate/invariants/README.md) bounds a
component's depth by it.

## Two precision lines, and why only one is a gate

`PARALLAX_SN_FLOOR = 1` and `PARALLAX_LOW_PRECISION_SN = 5` measure different
failures, which is why the tighter one does not gate:

- **Below S/N 1** the parallax is not distinguishable from zero, so its inverse
  is unbounded above. Inverting is not imprecise but *undefined*, and the value
  is refused. Ungated, this tier puts 19 rows past 1,000 pc and one at
  25,000 pc off a parallax of S/N 0.11 — a V 5.89 naked-eye star — which is the
  catastrophic inversion the SU Cru report is about. None survives the floor.
- **Between 1 and 5** the inversion is biased (the ~20% fractional-error bound;
  [Bailer-Jones 2015](/data/papers/index.md#bailerjones2015)) but still carries information. These rows have no second
  source, so refusing would cost each its record rather than its precision.
  They ship, counted as `distLowPrecisionParallax`.

That count is the whole mechanism keeping the low-precision population visible
for a Gaia DR4 revisit. It is deliberately a count and not a committed list: the
set is one predicate away — `plx / e_plx < PARALLAX_LOW_PRECISION_SN` over every
tier the count covers — and a derived file would drift against a refresh while
reading as authoritative.

**It counts the SHIPPED tier, so Bailer-Jones rows are out of it**: where the
posterior supersedes the inversion, the posterior is what handles a low-S/N
parallax, and flagging those rows would report a bias the record does not carry.
The LMC snap replaces the distance outright, likewise. Every other tier is in.

**The floor gates every tier below Gaia.** It used to gate HIP2 and the sibling
index alone, on a measurement rather than a scope decision: no row of any other
index this cascade reads stated a parallax below S/N 1 that a record could
reach — CNS5 0 of 5,908, Gliese 0 of the 1,904 trigonometric rows it admits,
and SIMBAD's 53 sub-floor rows barely reachable on a tier only 116 records took.
**Rebasing the value cohort onto the membership manifest made that tier serve
4,067 records, and 8 of those 53 became reachable**: parallaxes of S/N
0.01–0.33, each indistinguishable from zero, inverting to 54,000–714,000 pc.
They landed past `readStars`'s `MAX_DIST_PC` cutoff — the one exit that
is not a [§ 6.1](/docs/catalog-driver.md#61-record-parity) park, and which now fails the walk — so eight manifest rows neither shipped
nor parked. Extending the floor, which this paragraph already named as the
available override, is what closed it; the refused rows park
`refused_no_defensible_parallax` like any other. CNS5 and Gliese still lose
nothing to it, which is the same measurement restated as a gate.

The Gaia tier stays deliberately ungated, because B-J's posterior sits above it
for exactly the low-S/N case (47 rows of the astrometry table are sub-floor); a
gate there would strip a record of B-J eligibility and park it despite a
posterior existing for it.

## The skip rules — one principle, two publications

**A courier may not re-serve a value attributed to a publication a tier above it
already refused.** The Gaia rule shipped first (`../radial-velocity/`,
`../pm-rescue/`) and reads like a Gaia-specific policy; it is not, and the
parallax cascade is where the general shape became visible.

- **Gaia releases, on a 2p row.** DR3 published a position for the source and
  *withdrew* the parallax DR2 had. A CNS5 or SIMBAD value citing a release is
  that withdrawn fit returning. Where the record carries no Gaia solution there
  is no blend to distrust and the citation is ordinary, so the rule gates on the
  2p solution rather than on the tier.
- **[van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007), where the S/N floor refused
  HIP2.** For a HIP-bearing record SIMBAD's parallax usually *is*
  [van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007)'s. Without this rule the
  floor refuses a value and the tier below re-admits the identical number
  stripped of the error bar the refusal was based on — measured at **574**
  records matching to the digit. HIP 37 is the shape: HIP2 states 2.62 ± 2.55
  mas, SIMBAD serves 2.62.

Both rules are one call, `refusedPublicationCited`, at every courier tier — CNS5 as well as
SIMBAD, so CNS5's 192 van Leeuwen-cited parallaxes are held to the second rule
too. None of them reaches a record whose HIP2 the floor refused, so the CNS5
arm refuses nothing on today's inputs.

**A SIMBAD-sourced distance is excluded from SIMBAD-based validation**, which
is [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)'s validation-independence rule reaching this field for the first time —
no earlier cascade had a SIMBAD tier under a validator that checks the same
quantity. Both validators honour it: `distance-regression-check` reads
`distVia` in-process, and `validate-simbad-sample` reads
`data/membership/simbad_sourced_distances.tsv`, because it runs off `catalog.bin`,
which carries no tier. Without it <!-- count:build-catalog/distSimbadPlx -->381<!-- /count --> records would report a residual of zero
against the parallax they were derived from and bias the metric toward
agreement that was never measured.

Gliese `V/70A` is subject to neither, for two different reasons — which is why
it is two tiers rather than one ([The cascade](#the-cascade)). Its **trigonometric** parallaxes
predate both instruments, so no later reduction stands behind them to withdraw.
Its photometric and spectroscopic ones are not measurements at all, so there is
nothing to withdraw either; that same fact is what ranks them last.

**Both indices cite Gaia by two different forms** and `../gaia-distrust.ts`
must hold both: SIMBAD names the VizieR table (`2018yCat.1345....0G`), CNS5 the
release paper (`2018A&A...616A...1G`, on 45 of its parallaxes). A set holding
one form lets the other walk a withdrawn value straight through. DR1/TGAS is
deliberately *not* in that set — its astrometry is a joint solution over Gaia
**and** the Hipparcos/Tycho-2 positions, so it is a different measurement rather
than the same fit returning.

## Why the residual drops rather than degrading

[§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)'s residual policy allows a deliberate ledgered drop, and this is the cascade
that needs it. The alternative was admitting a Gaia-release parallax wherever it
was the row's last tier, which was weighed and rejected on measurement rather
than on principle:

Checked against Hipparcos — an independent instrument — on the 270 refused rows
where both exist, the withdrawn Gaia value sits a median **2.19 σ** from the
Hipparcos one where Hipparcos is trustworthy (S/N ≥ 10), inside 2 σ only 44% of
the time, a median **13.6%** apart in absolute terms. Worst cases are not
marginal: HIP 100241 reads 26.776 mas against 10.810 ± 0.540 (29.6 σ); HIP 80553
reads 0.099 mas — 10 kpc — against 9.500 mas, or 105 pc. The disagreement tracks
Gaia's own blend flag, the worst offenders at `ipd_frac_multi_peak` 39–79%. The
withdrawal was justified, so these are refusals of a measurement known to be
wrong, not of an old one.

**The residual is not the nearby cohort**, which is the thing worth checking
before dropping anything: only 24 rows sit inside 50 pc on the printed cell, and
that cell *is* the refused value. All 24 have exactly one parallax across CNS5,
SIMBAD and Gliese and it cites Gaia DR2; 11 have none at all. Of the 11 the
refused value places inside 25 pc, **8 are absent from CNS5** — a
volume-complete 25 pc census whose compilers held the same DR2 data and declined
to list them. Their only claim to proximity is the measurement that measures
wrong. The 20 carrying GJ 3xxx/4xxx supplement numbers neither CNS5 nor V/70A
indexes are the Gliese shortfall the spine retirement already tracks; closing it
needs a dedicated nearby-star parallax programme, not a re-pull.

Records the pipeline stops producing are **presence events, not retirements**
(`docs/sid.md`), so every dropped record keeps its SID and reinstates on the
same identity when Gaia DR4 fits these blends. The drop is a park, and the
reason code says so.

**One ledger holds every [§ 6.1](/docs/catalog-driver.md#61-record-parity) park.** A row the V cascade never lights parks
as `no_v_magnitude`, and one no direction tier states as `no_position`,
alongside the two parallax reasons — a single enumerated file per membership
event is what [§ 6.1](/docs/catalog-driver.md#61-record-parity)'s no-silent-drops rule can be gated on. The `reason` column
says which.

**A park is a ledger entry, never a walk-gate drop.** The walk's one other
exit, the `MAX_DIST_PC` cutoff, throws: a row past it means a refreshed
reference table disagreeing with the tiers above it, which is a different and
unintended event. Parks are pinned at their measured counts, one
`placement.park.*` code per reason, enumerated in
`parked-ledger.tsv` and gated by
`../../membership/membership-manifest-gate.test.ts`, which subtracts the ledger
from the manifest by key before comparing designation multisets.

<a id="companion-promotion-may-not-walk-a-refused-measurement-back-in"></a>**Companion promotion may not walk a REFUSED MEASUREMENT back in.**
multiples.tsv states a distance for every component, and for a row carrying the
refusal that distance IS the refused parallax inverted — σ Ori Aa's pair row
reads `astrometry_via=hip2_long_baseline` at 328.947368 pc, which is 3.0400000
mas, the HIP2 value the floor refused to eight significant figures. That is the
shape the gate refuses; the bound-sibling tier now places HIP 26549 itself off
HIP 26551 D's clean fit, so it is no longer a row the gate sees. Promoting such
a row re-serves a refusal through a courier, the general rule at the head of
[The skip rules](#the-skip-rules--one-principle-two-publications). The refusal is counted per astrometry route,
`promotion.dropped.parked-record.other-route` (**<!-- count:build-catalog/promotion.dropped.parked-record.other-route -->0<!-- /count -->**) and
`promotion.dropped.parked-record.gaia-5p` (**<!-- count:build-catalog/promotion.dropped.parked-record.gaia-5p -->0<!-- /count -->**), and it matches on the measurement: `refusalStated` compares the
row's stated distance against every parallax a skip rule refused on that record,
indexed by the id the pair row names it with.

**Refusing withholds no measurement of the component's own.**
`promotion.fit.owned` — a refused row satisfying `hasIndependentFitRoute`, an
identifier of its own on a per-component route — is **<!-- count:build-catalog/promotion.fit.owned -->0<!-- /count -->**. It asks about the ROUTE,
not the placement `resolveIndependentAstrometry` builds on it — a measurement
is what refusing withholds, and a row can state one with no xyz of its own. A
refused `hip2_long_baseline` row carries the unplaced primary's HIP, inherited,
which is exactly why its stated distance IS the refusal. A non-zero count is a row
to read, not a broken gate: the parked record arriving on its own identifier
(σ Ori's shape, in `../../companions/companion-promotion.test.ts`) counts, and
its own fit IS the refused parallax, so refusing it withholds nothing.

**Count these over the rows the gate SEES, not over the parked set.** Joining
the parked ledger to `multiples.tsv` on `hip`/`gaia_source_id` reaches many more
rows, `gaia_5p` ones among them, which contradicts nothing above: those are pair
rows of records parked for either parallax reason, most of which the gate never
evaluates, because only rows with a refused parallax are indexed at all
and the match is on the value rather than on the shared id. A per-via figure
over that wider join is not a statement about the refusal.

**Keying it on the identifier instead is a bug, because a blended id is shared
far more widely than the value is.** Stage 2/3 bind one source to every
component of a sub-arcsec pair, so a parked primary's id sits on siblings whose
stated distance is the ANCHOR's rather than the refusal. α Her is the case: its
B, Ba and Bb rows all carry HD 156015's source_id — the blend SIMBAD publishes a
Gaia-release parallax for, 9.9114 ± 0.4882 mas, which the 2p skip rule refuses —
while stating 110.253583 pc, Rasalgethi's own HIP2 distance and 8.5% off the
refused 100.894 pc. Refusing on the shared id stranded three components of a
system whose primary ships, and cost 04475+4324 B and τ Oph B the same way. Each
reinstates its SID on the measurement match landing.

**The two populations are five orders of magnitude apart**, which is what makes
a numeric tolerance a measurement rather than a judgement. Over every row the
gate sees, one re-serving a refusal agrees with the inversion to between 2e-11
and 8.2e-8 relative — the loose end being a `dist` cell that came through
AT-HYG's four decimals rather than a full-precision inversion — while the
nearest row stating a genuinely different measurement sits 2.1e-2 away.
`REFUSED_PARALLAX_MATCH_REL_TOL` = 1e-5 sits in that gap, ~100x above the worst
true match and ~2000x below the closest false one.

**Only rows no tier placed and at least one refused are indexed at all**
(`refusedRecord`), parked or deferred to their companion, and having
nothing to match against is the whole reason. A `no_parallax_published` row has
no refused measurement for a pair row to be carrying; a `no_v_magnitude` row was
placed by a tier that stood behind its value and only went unlit, and a
`no_position` row lit and unplaced.

**A refused parallax does not take its system with it**, so the filter may not
be argued from the system leaving together. HD 156015's parallax is refused while
Rasalgethi — the primary of its WDS root — ships, which is how a gate keyed on
the shared id stranded three components beside a primary that was never in
doubt.

**Most rows it refuses are the parked primary's siblings, not the parked record
arriving twice.** Stage 2/3 bind one blended source to every component row of a
sub-arcsec pair ([The cascade](#the-cascade), on why the sibling index dedups on exactly
this), so the parked primary's `gaia_source_id` and HIP sit on its siblings'
rows too, and those rows state the same refused distance. WDS 01425+5000 is the
shape: comp A and comp B both read HIP 7979 / source 405578335904111744.

That is why the refusal runs **before** companion promotion's HIP and Gaia
inheritance gates rather than after. Those gates exist to strip an id a
component only borrowed, minting `synth-<wds_id>-<comp>` in its place — so a
sibling reaching them would ship as `synth-01425+5000-B` at exactly the
distance the cascade threw out, with no id left to recognise it by. Each such
row is a **presence event** in the SID ledger naming DR4 as the reinstating
event, never a dissolution: the pair is unchanged, only its placement is
unavailable (a `retire` event in `data/sid/events.tsv`).
