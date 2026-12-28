# Stage 5 — physical or optical, in TypeScript

The TypeScript Stage 5 of the binaries pipeline: every `DecomposedPair` Stage 3
returned (`../astrometry/`) classified physical or optical, tagged with the
witness that decided, keyed by its pair; `../build-binaries.ts` calls it. What
each witness decides, its thresholds and why: [What each witness decides](#what-each-witness-decides).

## Files in this area

```
scripts/binaries/optical/
  witnesses-pure.ts (+ test)      WITNESSES, the ranked witnesses (#one-rank),
                                  and what derives from them: OPTICAL_VIA (each
                                  tag), OPTICAL_VIA_PROPERTIES (whether a tag
                                  keeps its pair, and its lineage code's
                                  description), OPTICAL_KEPT_VIA,
                                  OPTICAL_REJECT_VIA, isRejectedVia;
                                  judgePair, one pair's Judgement, keeps and
                                  tagOf read off it; DISAGREEMENTS and
                                  disagreementOf (#disagreements). The curated,
                                  flag, orbit and magnitude tests, one line
                                  each, sit in their entries.
  evidence-pure.ts                PairEvidence, everything a witness may read
                                  of a pair; Testimony, what it may answer.
  parallax-sides-pure.ts          Each side's parallax as Stage 5 may read it:
    (+ test)                      gaiaFitDistrusted, sideParallax,
                                  (#distrusted-gaia-fits), excusedByNssOnly
                                  (#the-decisive-gap) and distanceParallaxMas,
                                  the pair's one best distance.
  separation-pure.ts (+ test)     SEPARATION_LIMIT_PC, separationAu, sigmaApart, and
                                  the separation-limit, decisive-gap and
                                  disturbed-gap witnesses.
  wide-binary-pure.ts (+ test)    The wide-binary witness, and the parse of
                                  El-Badry 2021's table.
  wide-binaries-source.ts         WIDE_BINARIES, that table declared.
  escape-velocity-pure.ts         Escape and transverse velocity, and the
    (+ test)                      safety factor every velocity test shares;
                                  boundSpeedLimitKmS, the two together.
  gaia-gates-pure.ts (+ test)     The both-Gaia and Gaia-against-HIP2
                                  witnesses.
  baseline-motion-pure.ts         baselineDrift and the two witnesses that
    (+ test)                      read it (#long-baseline-motion).
  radial-velocity-pure.ts         The radial-velocity witness.
    (+ test)
  pm-budget-pure.ts (+ test)      subPairMotion: the orbital motion a
                                  pair's components carry from the tighter
                                  sub-pairs of their system.
  evidence-fixture.ts             Test-only: a pair's PairEvidence from the
                                  facts a test names.
  attach-optical.ts (+ test)      stage5Evidence (every pair's evidence),
                                  attachStage5 (its judgement), Stage5Result,
                                  opticalTally, stage5Rates.
  stage5-report-pure.ts           The build-log lines, read off the result.
```

## One rank

A **witness** is a pure function of one pair's evidence that answers
`physical`, `optical` or `silent`. `silent` is both "no data" and "data too
weak to say", and is never folded into a verdict. `WITNESSES` is one ordered
tuple: its order is the rank, the pair's verdict is the first answer that is
not silent, and the last witness (magnitude) has no silent answer, so every
pair gets one. Each entry declares only the answers it can give, and the
compiler refuses a test that returns another; the tags derive from those
declarations.

## Disagreements

Each witness has a **voice**. Once a `strong` witness decides a pair, every
`strong` one under it, and the separation limit (`dissents`), is asked too. Where
one said the opposite, `disagreementOf` names the pair of them,
`<decider>_over_<dissenter>`, the highest-ranked dissenter only, and the pairs
lineage writes `pairs.disagree.*` beside the pair's verdict row, its `params`
naming every answer heard. The count snapshot pins each such code, so evidence
that starts to conflict fails the build by name rather than flipping a verdict
unseen. A `quiet` witness is heard only when it decides, and a curated rejection
hears nobody.

`DISAGREEMENTS` derives the possible pairs from the rank and from what each
witness can say. The names carry the rank, so a re-rank drops some: those move
to a retired list in `../pairs-lineage-pure.ts`, as the retired tiers' codes do.

## The shape of a result

`Stage5Result.optical` maps each pair to one `Judgement`: the **decider**, the
witness that answered first and what it said, and the other answers **heard**.
Whether the pair is kept (`keeps`) and its tag (`tagOf`) are read off the
decider, so they cannot disagree; Stage 6 drops the pairs not kept.

## What each pair is classified on

`attachStage5` gathers, per pair: its Stage 4 orbit route, its Stage 3
astrometry (the moved-apart witness reads the primary's proper motion and the
secondary's route), what the closer kept pairs of its system say of its two
sides — a parallax for the one with none, a motion for a primary with none
([A star two others claim](../placement/README.md#a-star-two-others-claim)) — its total mass,
and its tighter pairs' motion. The masses are an input, computed once before the
stage (`../masses/`), and so is El-Badry 2021's table: `../build-binaries.ts`
reads it for this stage alone. Read with Stage 1's inputs it would loop
through its own request, since `build:astrometry-request` runs Stage 1.

The parallax witnesses (separation limit, both-Gaia, Gaia-against-HIP2) read each side's
own fitted Gaia row (5- or 6-parameter), HIP2 row and, where it states the star's smallest error, V/70A row from the identifier indices, not the route Stage
3 picked.

### Distrusted Gaia fits

A Gaia fit the catalogue's distrust gate flags (`gaia5pUnreliable`: RUWE >
1.4 or ipd_frac_multi_peak > 2%), and that no NSS solution refits to its
centre of mass (`gaiaFitDistrusted`), may keep a pair and, but for one test, never reject one.
An unresolved inner companion skews such a parallax, which splits a real pair
far more often than it joins two unrelated stars (ρ Her A, itself a 0.3″
pair, reads 1 mas nearer than B and its own HIP2 row).

- **Rejections read trusted parallaxes only** (`sideParallax`): a clean Gaia
  fit and the star's own HIP2 row, ranked by the shared order
  ([The smallest error wins](/scripts/catalog/distance/parallax/README.md#the-smallest-error-wins)),
  a HIP2 value below the S/N floor refused. V/70A's parallax is read only where
  it beats every other the star has, a distrusted Gaia fit's included: 03305+2006
  B's 62.4 ± 10.3 mas would otherwise split it from A on a fit of 27.4 ± 0.5. A side measured only by a distrusted fit
  cannot reject, and no lent distance stands in for it.
- **A lent distance is no exception.** The separation limit reads one only where
  a sound parallax is among those it rests on.
- **One gap lets them in**: 10σ, on a pair nothing stronger speaks for
  ([A disturbed gap](#a-disturbed-gap)).
- **Agreement still keeps**: the both-Gaia witness keeps on concordant fits
  whatever their flags, and is silent only where a flagged fit
  would reject. Stage 3's HIP2 substitution for an orbit-perturbed Gaia proper
motion therefore does not reach the escape-velocity gate; whether it should is
`stellata-hhaw.45.17.13`, open.

### The decisive gap

A gap of 10σ or more decides alone; a smaller one is weighed further down
(`separation`), where a listing or the pair's own motion can outrank it. The
10σ margin is the whole allowance for systematic error: Gaia's errors run
small beside a bright or close companion, and of 1,222 pairs that move
together with parallaxes within 15 % of each other, 57 differ by over 3σ and
2 by over 10 (`build-binaries.test.ts` pins the three). So no case carries an error floor of its own.

No lent distance stands in for a side here, and a fit the distrust gate
flags is not read even where a Gaia NSS solution refits it
(`excusedByNssOnly`): the row's parallax is still the single-star one, which the
unmodelled orbit skews.

### A disturbed gap

A disturbed fit is often wrong by a few σ and seldom by ten, so where no strong
witness speaks, a gap past the decisive margin rejects the pair with
flagged fits let in (`disturbed_gap`). It reads each side's parallax as the
system placement does ([What counts as a measurement](../placement/README.md#what-counts-as-a-measurement)),
one borrowed through a position match included, so a pair cannot be kept on
two parallaxes the placement then finds 10σ apart. A side with none is held to
the distance lent to it, where that or the other side's is unsound. Checked on the pairs an orbit, a listing
or motion decides: at 3–10σ it would split 348 real pairs to catch 18 chance
ones, and at 10σ up 33 to catch 302 (`build-binaries.test.ts` pins both).

### Comparing two Gaia rows

Every Gaia row arrives calibrated from Stage 1
([Gaia DR3 parallax calibration](/scripts/catalog/distance/gaia-calibration/README.md)),
but **a witness comparing two Gaia rows reads them on their common footing**
(`comparedParallaxes`): a calibration step counts only where both rows took it,
else both sides' published values. The separation limit (both sides measured
by Gaia) and the both-Gaia witness, its collocation test included, compare this
way. A Gaia row against a HIP2 row or a lent distance stays calibrated.
γ¹ For AB is the pin: B alone taking the zero-point split a pair WDS has
moving together since 1880.

## Counts

`opticalTally` folds every pair's tag through the one tally helper;
`stage5Rates` derives `optical_rejected_rate` from it, the rejecting tags
over every classified pair, through `share` (`no-denominator` when none was
classified), which `stage5Report` logs, `n/a` when absent. The stage files
no snapshot keys of its own: each tag is a `pairs.optical.<tag>` lineage
code, its underscores as dashes, written per pair
([Pairs lineage](../README.md#pairs-lineage)), and the snapshot pins those
codes' fold.

## Choices the outputs rest on

- **Constants come from `src/astro-core/`**: `AU_PER_PC` at full precision
  and `KM_S_PER_AU_YR` derived from the AU and the Julian year.
- **The budget walks the system's pairs in pair order**, summing in that
  order.

## What each witness decides

In rank order, top first:

| Tag | Rule |
| --- | --- |
| `curated_rejected` | The pair row is listed in `data/binaries/optical_pair_rejections.tsv`: published follow-up refutes the companion (Proxima's SCZ 1 Ca,Cb). Rejects before any other witness, an orbit included. |
| `fitting_orbit_kept` | Stage 4 selected real orbital elements — every `ORBIT_VIA` member but `none` (gaia_nss, orb6, orb6_spectroscopic, msc). An empirical orbit fit is the strongest evidence of physical association and wins over every gate below, including the separation limit — a close pair's Gaia parallaxes are routinely blend-corrupted, so a few-pc parallax split does not beat a tracked relative orbit, and NSS orbits that could leak onto a genuinely wide (unbound) companion are already blocked upstream by Stage 4's separation-sanity gate. Needed for Sirius A-B (grade-2 ORB6 orbit past a 9.9-mag WD gap) and the nearby CPM pairs (η Cas, 61 Cyg, Struve 2398) whose orbital PM split would otherwise trip the velocity gate. |
| `parallax_gap_rejected` | Both sides' own trusted parallaxes, on common footing, differ by `DECISIVE_GAP_SIGMA` (10σ) or more of the combined error and put the sides over `SEPARATION_LIMIT_PC` (1 pc) apart ([The decisive gap](#the-decisive-gap)). |
| `wide_binary_kept` | [El-Badry 2021](/data/papers/index.md#elbadry2021) lists the pair's two bound Gaia sources with a chance-alignment ratio under `CHANCE_ALIGNMENT_RATIO_MAX` (0.1), the paper's own high-confidence cut (about 90 % bound). The ratio is one of densities, not a probability, and can pass 1. Its candidates are chosen on parallax and proper-motion agreement that allows for orbital motion and for underestimated Gaia errors, and weighed against the local density of chance pairs, neither of which a parallax comparison of the pair alone does. A larger ratio, or no listing, is silent: the catalogue leaves pairs out for many reasons besides being unrelated. Kept: γ¹ For AB. |
| `motion_kept` / `_rejected` | WDS's first and last measures, a century apart for many pairs, against the primary's proper motion: a companion moves with its primary, a background star stays on the sky ([Long-baseline motion](#long-baseline-motion)). Kept: 27 G. Eri AB, both of whose Gaia fits an inner companion disturbs; γ And A,BC. |
| `wds_flag_kept` / `_rejected` | A WDS note flag: `{T, V, Z}` keep, `{S, U, X, Y}` reject, a pair with both rejecting. Other flags are silent. The cataloguers' judgement, often made on one early proper motion, so what the pair is now measured to do outranks it. |
| `disturbed_gap_rejected` | The decisive gap's test with a distrusted Gaia fit's parallax let in, on a pair no witness above speaks for ([A disturbed gap](#a-disturbed-gap)). |
| `separation_rejected` | The pair's two components sit more than the physical bound-pair limit apart in 3D (`SEPARATION_LIMIT_PC = 1.0`) — a line-of-sight optical double. Each component's distance is its own parallax (Gaia, HIP2 or V/70A), or the one closer kept pairs place it at when it has none; the on-sky term is the WDS ρ at the reference distance, the radial term the parallax-derived depth gap counted only when significant (`RADIAL_SEPARATION_SIGMA = 3.0` of the combined error). Fires off a well-measured own parallax (`SEPARATION_POE_MIN = 5.0`). Pollux F: own ~297 pc against a partner placed at ~10.4 pc. |
| `gaia_pair_kept` / `_rejected` | Both components carry a fitted Gaia row (5- or 6-parameter). Two components bound to one source carry the same row, which agrees with itself and keeps the pair. A 3σ parallax disagreement on combined error (`BOTH_GAIA_PLX_GATE_SIGMA = 3.0`) rejects only when the implied 3D separation also exceeds the physical limit — the same guard as the Gaia-against-HIP2 witness, so a close visual pair's blend-corrupted Gaia parallaxes can't split a within-limit pair. A within-limit disagreement (and an agreement) falls to the escape-velocity sub-gate, which rejects a transverse velocity too large to be bound — `v_transverse > ESCAPE_VELOCITY_SAFETY_FACTOR (2.5) × sqrt(2·G·M/r)`. `v_transverse` is from the PM difference (a lower bound on v_rel, so the gate can only reject); `M` is the pair's spectral-table mass (`pairMasses`, generous default when unknown); `r` is the same projected+radial separation. A component hosting a tighter resolved sub-pair carries orbital motion in its catalog PM, so the reject threshold is raised by those pairs' slow motion ([The motion of tighter pairs](#the-motion-of-tighter-pairs)). The budget applies ONLY when the pair's parallaxes POSITIVELY establish 3D collocation (Δd + 2σ inside the tidal limit): 22039-2451 AC at 47 pc qualifies and re-keeps; AR Cas AF/AG at 203 pc have pc-scale depth uncertainty, get no budget, and their correct unbound-association rejections stand. |
| `mixed_parallax_kept` / `_rejected` | Exactly one component has a fitted Gaia row; the other has a HIP2 or V/70A parallax anchor (Gaia-saturated bright primary). Gaia parallax vs HIP2 anchor at 3σ combined error (`ASYMM_PLX_GATE_SIGMA = 3.0`), rejecting only when the implied 3D separation also exceeds the physical limit — a HIP2-vs-Gaia zero-point offset can't split a bound pair. Backstop for a poe < 5 Gaia parallax; the well-measured Sirius A-C/D/E/F-shaped splits (anchor 378 mas vs Gaia <1 mas → a ~kpc split) reject upstream on the decisive gap. |
| `moved_apart_kept` / `_rejected` | WDS epoch-baseline common-proper-motion test, only for pairs whose secondary carries no independent parallax (`borrowsItsPlace`: nothing places it, or it binds no Gaia source or HIP and sits where its AT-HYG match does) — the population the parallax witnesses never cross-checked in 3D. A bound companion shares the primary's space motion, so its relative sep/PA is near-stable from `date_first` to `date_last`; a background star is sky-static and drifts by ≈ \|PM_primary\| × Δt. Rejects when the observed tangent-plane drift ≥ `CPM_DRIFT_REJECT_FRACTION (0.5)` × predicted slip; keeps when within the `CPM_DRIFT_KEEP_FLOOR_ARCSEC (2.0)` measurement floor; in between falls through. Gated on predicted slip ≥ `CPM_SLIP_MIN_ARCSEC (10.0)` so low-PM primaries — and the ~10k legitimate faint wide companions the AT-HYG match exists to render — fall through unchanged. A primary with no own PM borrows the motion of the group closer kept pairs put it in: it moves with that group, so the group's motion is the slip a background secondary would show. Canonical reject: 61 Cyg AH, a historical background star the system's 5.2″/yr PM slid past. |
| `radial_velocity_rejected` | Both sides' Gaia rows state a radial velocity, and the two differ by more than the pair could hold ([Radial velocity](#radial-velocity)). |
| `magnitude_kept` / `_rejected` | Backstop. `|Δmag| ≤ 5` keep, otherwise reject. Used only when every other witness is silent (typically Tycho-only systems where neither component has Gaia astrometry). Pairs with no usable mags either are kept on the absence-of-evidence-is-not-evidence-of-optical principle. |

### Radial velocity

Two velocities reject a pair where they differ by over `RV_DIFFERENCE_SIGMA` (3)
of their combined error **and** by more than the sum of:

- 2.5 × the escape velocity at the larger of the two sides' Gaia parallaxes,
  the nearer distance giving the larger escape velocity;
- the motion of the tighter pairs the two stars sit in, slow and fast alike
  ([The motion of tighter pairs](#the-motion-of-tighter-pairs)), with none of
  the proof of nearness the both-Gaia witness asks for;
- `RV_COMPANION_ALLOWANCE_KM_S` (5 km/s), what a hidden companion of either
  star may add.

Each of the three errs to keeping. Two stars at one velocity are common, so it
never keeps. It ranks last but for the magnitudes because it is the witness most
often wrong. Tried on the pairs no other weak witness can judge, nearly all with
a flagged Gaia fit, it rejects 5 of 171 that an orbit, a listing or motion shows
to be real and catches 13 of 19 that motion shows to be optical
(`build-binaries.test.ts` pins both). A tighter threshold loses the true
rejections as fast as the false ones.

### The motion of tighter pairs

A star in a tighter pair of its own moves around that pair's centre, so its
measured motion is not the wide pair's alone. `subPairMotion` sums the circular
speed of each tighter pair either component sits in, sized by its stated axis,
else (fast) by its period or (slow) by its ρ at the system's distance. It
returns two sums, because the two measurements feel them differently:

- **slow** sub-pairs show in both a proper motion and a radial velocity. Each
  counts as no closer than 10 AU, so an unmeasured separation cannot make the
  sum run away;
- **fast** ones, under about twice Gaia's 1,034-day baseline, average out of a
  proper motion but move a radial velocity the most. The both-Gaia witness
  leaves them out; radial velocity counts them. 58 Crv A turns in 44.5 days,
  and its velocity sits far from its wide companion C's for that reason alone.

### An orbit filed under the wrong pair

ORB6 files some spectroscopic orbits of an unseen inner companion under the
wide visual pair the star heads (η Boo AB, 114″ apart, on a 494-day orbit). So a
spectroscopic orbit is silent where the pair's ρ, at `distanceParallaxMas`,
outruns the largest orbit its period allows: `separationFitsPeriod`, the bound
Stage 4 holds Gaia's orbits to
([What each route decides](../orbits/README.md#what-each-route-decides)). A visual
orbit is fitted to the pair's own positions, so a ρ too wide for it means a
wrong distance, never a wrong pair. The orbit itself still ships on the wide
pair (stellata-hooj.17.9.22).

Two physical-boundness criteria underpin the parallax witnesses, both mechanical:

- **Separation limit.** Bound stellar pairs can't exceed the
  Galactic tidal-disruption limit for field binaries (~1 pc); a wider 3D
  separation is a line-of-sight optical double. The gate compares the
  pair's own two components against each other (not a cross-pair anchor),
  so a real inner binary of an optically-projected member — both
  components at the same true distance — is kept. Radial separation is
  counted only when the parallax difference clears the combined-error
  threshold, which keeps a HIP2-vs-Gaia systematic (AU Mic B/C's 0.89 pc
  apparent gap) from splitting a bound pair.
- **Escape velocity.** A bound pair needs `v_rel < sqrt(2·G·M/r)`.
  Only the transverse component is measurable (Δpm × distance), so the
  gate is a lower bound and can only reject. Masses come from
  `../masses/` spectral estimates (~2× uncertain ⇒ ~1.4× on
  v_escape), so the 2.5× safety factor keeps genuine orbital motion
  (v_transverse < v_escape) from tripping it — η Cas AB: v_transverse
  ≈ 2.9 km/s vs v_escape ≈ 8 km/s, kept.

### Long-baseline motion

`baselineDrift` reads the two WDS measures as offsets and returns three
lengths: the **drift** (how far the companion's offset moved), the **slip** (how
far the primary moved on the sky meanwhile, so how far a star fixed on the sky
would have drifted) and the **residual** (how far the offset ended from where
that fixed star would be). Both witnesses that ask about motion read it. WDS
measures θ from the north of the observation's own date
([data/wds](/data/wds/README.md)), so each is turned to J2000's north first
(`positionAngleToJ2000`).

`motion` is asked from a baseline of `MOTION_BASELINE_MIN_YR` (20 yr) and a proper
motion of `MOTION_PM_MIN_MASYR` (20 mas/yr) up. Two allowances bound what a real
pair may drift:

- **the measures' error**, 3 × hypot(0.3″, 0.0071 ρ): two θ printed to the
  whole degree (1°/√6), and an assumed 0.3″ on the difference of two ρ;
- **the orbit** (`orbitalAllowance`): `ESCAPE_VELOCITY_SAFETY_FACTOR` × the
  escape velocity over the baseline, at `distanceParallaxMas`. It is `unknown`
  where nothing states the distance or ρ is 0. The best-measured parallax is
  the likeliest distance, and here a wrong one can err either way: too near
  keeps a drift no orbit explains, too far rejects one it does. Radial velocity
  takes the nearer of the two instead, because it only ever rejects.

| Answer | Drift | Residual | And |
| --- | --- | --- | --- |
| physical | within the error and the orbit | past both | the drift is at most half the residual |
| physical | within the error and the orbit | past the error alone | the drift is at most a tenth of the residual |
| optical | past the error and the orbit | within the error | the residual is at most half the drift, the orbit's allowance known |
| silent | anything else | | |

"Moved, but not as a fixed star would" is silent on purpose: crude first
measures make real pairs look like that. An unknown orbit adds nothing to a
keep, which needs none when the pair did not move at all, and never rejects.

In a close, near pair the orbit's allowance can outrun the slip, so a drift
inside it tells nothing apart; such a pair must all but stand still
(`STILLNESS_PREFERENCE`). θ Cyg B drifted 2″ where a fixed star would have been
left 30″ away, and is kept; Sirius D drifted a quarter of a fixed star's miss,
and is silent.

**A companion that may not exist is never kept.** WDS codes a dubious double X.
Two measures that agree say nothing to that doubt, so unless the secondary
binds a Gaia source of its own the pair is not kept on motion. It may still be
rejected.

**A borrowed motion never keeps.** A primary with no proper motion of its own
is read at its group's. A companion that fell behind by just that much
shows the primary does move so, and is rejected. Two stars that held still
against each other show nothing of the kind: A of 20242+1113 passes in front of
both B and C, and B and C have not moved. That pair is silent.

Against the pairs a stronger witness decides, motion agrees with 1,511 orbits and
disagrees with 1, and agrees with 591 decisive gaps and disagrees with 9
(`build-binaries.test.ts` pins both).

**The two stars' own motions check it.** A keep also needs them to differ by
under a set fraction of the primary's, a rejection by that or more, else the
witness is silent: a background star has a motion of its own, which can offset
the slip, and a crowded field can hand the last measure to another star. The
secondary's motion is its trusted Gaia fit's, else the one WDS prints. Two
trusted Gaia motions are held to `GAIA_PM_DIFFERENCE_FRACTION` (20 %); any other
pairing, against the primary's motion as the drift read it, to
`ROUGH_PM_DIFFERENCE_FRACTION` (50 %). With no second motion on file the drift decides alone. Of the pairs with an orbit and no second Gaia motion, WDS's
printed one passes for 97 %; of those motion rejects, it fails for 99 %. 36 Oph E is what it
stops: 33″ of drift against A's 148″ fits an orbit at 2.5 escape velocities, and
WDS prints E as all but still.

<a id="two-gaia-fits-that-disagree-twice"></a>**Two Gaia fits that disagree twice stop a keep.**
A small drift shows the companion is not fixed on the sky, never that it is
bound. So a pair is not kept on motion where its two Gaia fits, flagged ones
included, put the stars apart in both distance and motion: a decisive gap
([The decisive gap](#the-decisive-gap)) of at least
`GAIA_PARALLAX_DIFFERENCE_FRACTION` (20 %) of the larger parallax, and proper
motions at least `GAIA_PM_DIFFERENCE_FRACTION` apart. Asking for
both spares a real pair whose parallax alone a hidden companion disturbs
(04306+1542 CH, in the Hyades). The witness is then silent, so the disturbed gap
rejects the pair unless a WDS flag keeps it. 19270+7322 AC is the pin,
1.8″ of drift since 1894 between stars at 175 and 245 pc.

The escape-velocity gate's pair masses are computed once before the stage
(`masses/`).

Stage 6 drops pairs classified as optical entirely; the
multiples.tsv emit never sees them. (The exception is the standalone
augmentation pass, which can still emit a SIMBAD-known component whose
parent pair was dropped — see Stage 6.) The separation-limit and
escape-velocity gates depend on the full Gaia DR3 astrometry pull being
current — see [`data/gaia/README.md`](../../../data/gaia/README.md) for the
refresh ordering (`build:astrometry-request` regenerates the request list,
then `refresh:gaia-astrometry` re-pulls before the next build).
