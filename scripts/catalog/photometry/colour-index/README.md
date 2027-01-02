# B−V

Which colour a record ships: the cascade, and the two Gaia quantities only it
reads. The relations it shares with V are
[the parent's](../README.md#the-published-relations).

```
scripts/catalog/photometry/colour-index/
  colour-index-pure.ts (+ test)  Table 5.9 G−B relation, B−V as the
                                 difference of the two relations, the
                                 synthetic tier's measured colour bound, and
                                 the five-tier ci cascade with its
                                 observed-vs-intrinsic verdict. Pure.
  gspc-source.ts                 GAIA_GSPC declared (../../../util/sources/).
  gspc-parse.ts (+ test)         data/gaia/gaia_dr3_gspc.tsv → source_id →
                                 synthetic Johnson B−V + the archive's
                                 validated-range flag.
```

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
(`../../cascade-result.ts`): the tier, its value with the rows it rests on (the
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
