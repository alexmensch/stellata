# Exposure — what the scene is exposed for

The three terms that set the one scalar every physical emitter
multiplies by, and the magnitude bounds derived from the same state.
`../README.md` owns the render target and the operator; this folder owns
the number they run on.

[§ 3](/docs/science-hdr-pipeline.md#3-exposure-model--instrument-adaptation-and-the-ev-trim) is the design gate — the perception
model, the measured calibration, and the rejected alternatives live
there. This README carries the implementation contract.

## Files in this area

```
src/client/hdr/exposure/
  emission-at-exposure.test.ts
                             The emission unit (/src/astro-core/emission/)
                             read at the base exposure and plate scale.
  exposure-epoch.ts          The model as pure functions: instrument
    (+ test)                 limit → uExposure, the EV-trim constants,
                             and the threshold / cull / draw-cutoff
                             magnitudes. No shader side — the shaders only
                             ever read the resulting scalars.
  draw-cutoff-fixture.ts     Test-only: cutoffAt(mag), a DrawCutoffMag
                             minted through drawCutoffMag.
  exposure-controller.ts     ExposureController — sole writer of
    (+ test)                 uExposure and the three magnitude bounds,
                             and the effective-limit readout's source.
  scene-adaptation-pure.ts   The two branches — the eye's anchor
    (+ test)                 L_ADAPT, the resolved-surface pin's
                             measured L_TARGET, the coverage ramp
                             joining them, and the slew.
  scene-adaptation.ts        SceneAdaptation — folds the frame-late
    (+ test)                 measurement into the applied cut, and owns
                             the three debug overrides (README.md#debug-panel).
  exposure-frame-step.ts     ExposureFrameStep — the frame loop's three
    (+ test)                 calls into this folder (README.md#the-frame-step).
  exposure-tuning.ts         The debug panel's Exposure section: the live
                             readout plus the five sliders.
  exposure-tuning-pure.ts    Readout text — the branch labels and the
    (+ test)                 no-measurement case.
  visibility/                Whether an emitter puts a pixel on screen,
                             and whether a diffuse one may skip its draw
                             because it cannot. Its own README.
  park/                      When the measurement's GPU work may stop and
                             how it wakes. Its own README.
  reduction/                 The GPU reduction of the HDR target's
                             statistic attachment, and its readback. Its
                             own README.
```

## The three terms

```
uExposure = L_THRESH · 10^(0.4·m_lim) · 10^(0.4·dm) · 2^ev
```

The **instrument** sets what the scene is exposed *for*: a source at its
`m_lim` (7.8 for the unaided eye) lands on the just-noticeable floor the
unit is anchored to, and every emitter reading the shared uniform moves
together. **Adaptation** (`dm ≤ 0`) is the automatic per-frame cut
([Adaptation](#adaptation--the-frame-measures-itself)). The **EV trim** is the user's manual ±3 stops in 1/3
steps, and is the only term that may go positive.

**There is no data-magnitude filter**, and its absence is a design
position rather than an omission: under this model "show me fainter
stars" is a request for a larger aperture — a different instrument — so a
second control expressing it in magnitudes would be a second,
contradictory answer to the same question.

## One writer, five slots

**`ExposureController` owns every write** — `uExposure`,
`uOmegaSummationArcsec2`, and the three magnitude bounds — so the scalar
and the bounds cannot disagree. It is
constructed *before* every consumer of those uniforms and rewrites all
five from its own constructor, which is why the seeds in
`buildSharedUniforms` never reach a shader. This is the one exception
to "`HdrPipeline` owns `emitterUniforms`", and it moved here from
`FilterController` when adaptation arrived: the exposure is no longer a
function of filter state alone.

| uniform | value | who reads it |
| --- | --- | --- |
| `uLimitMag` | the instrument's `m_lim` | exposure anchor, `perceptualDmEff`'s footprint window, chart disc sizing, and the MW chart isobar — which has never drawn ([Chart mode + warp](../../milkyway/README.md#chart-mode--warp)), so it is not a live reader |
| `uThresholdMag` | `m_lim + MAG_PER_STOP·ev` | the fragment taper, and every CPU "is it drawn?" prefilter via `drawCutoffMag` — a bound, never a visibility test ([What "visible" means to a pick path](visibility/README.md#what-visible-means-to-a-pick-path)) |
| `uCullMag` | `m_lim + 3·MAG_PER_STOP + 0.5` = 10.56 | the vertex cull, nothing else |
| `uOmegaSummationArcsec2` | `10^(0.4·(S_lim − m_lim))` = 4.7863e5 arcsec² | both volumetric emitters' display gain (and the never-drawn MW chart isobar) |

**Every CPU "is it drawn?" prefilter takes a `DrawCutoffMag`**, a branded
number only `drawCutoffMag` returns, so the compiler rejects
`getThresholdMag()` or any other stand-in at those sites: in chart the
threshold is not where stars stop. The chart flag passed in is still the
caller's to get right.

**`uOmegaSummationArcsec2` is static in the exposure state, and that is
the point.** It is the offset between two *thresholds* — the point-source
`m_lim` and the extended-source `S_lim`, which is the instrument's
`skyBackgroundMagArcsec2` (`/src/astro-core/instruments.ts`
`extendedThresholdSbFor`) — and adaptation and the trim move both together,
so only an instrument change may write it. The derivation is
[Extended sources](../../../astro-core/emission/README.md#extended-sources--two-solid-angles-one-write-tail); the convolution it gains into is
`../summation/README.md`.

**There is no `uThresholdMag` analogue on the extended side.** The
point-source pair ships an anchor *and* a trimmed edge; the extended side
ships only the anchor, so the `S_lim` that `extendedThresholdSbTsl`
recovers is always the untrimmed 22.0. Harmless while the only consumer is
the MW chart isobar, which inherits no exposure state **and has never
drawn at all** ([Chart mode + warp](../../milkyway/README.md#chart-mode--warp)) — but a
scene-mode isobar would need `S_lim + MAG_PER_STOP·ev`, not this.

**The taper anchors on `uThresholdMag`, the cull on `uCullMag`.** A
source at the threshold carries exactly `L_THRESH` at any trim, which is
the property the soft taper exists to express; a star between the
threshold and the cull bound is invisible at EV 0 but reachable at +3
stops, so the visible faint edge is always the taper and can never be a
*population* edge.

**Adaptation is deliberately absent from all three.** It moves every
frame, so a cull, a footprint window, or any dirty-tracked cache keyed on
it would thrash — and the dark-adapted limit is a property of the
instrument, not of what happens to be in frame.
`getEffectiveLimitMag(chart)` (`uThresholdMag + dm`) is the one place
adaptation moves a magnitude, and it feeds the readouts and nothing else.
In chart it returns `uLimitMag`, the cutoff chart draws to, so no readout
names a trimmed limit chart is not showing.
The prohibition is on **cached and per-frame** consumers, which is what
would thrash — an on-demand consumer that recomputes from scratch and
stores nothing may read adaptation, and the pick paths do, through the
live `uExposure` rather than through this readout.

**The per-star A_V cache is the consumer with the most to lose**, and it
is the reason to keep the prohibition rather than a mere illustration of
it: it watches `uThresholdMag` and `uCullMag` and re-marches every star it
admits whenever either moves, tens of millions of volume samples
([The cache gate](../../webgpu/extinction/README.md#the-cache-gate)). Both stay free of
the cut today; putting `dm` into either makes that refill per-frame with
nothing failing.

**`FrameCtx.exposure` is the exempt class, named.** `ExposureFrameStep`
fills a `FrameExposure` record every tick and hands it to each gated layer's
`skip` ([The brightness reason](../../scene/contribution/README.md#the-brightness-reason)). It is per frame,
stateless, and stores nothing keyed on adaptation. **What the prohibition
turns on is HOLDING something derived from the cut, never object
identity** — so the record is one preallocated slot rewritten in place,
like every other `FrameCtx` field, rather than a fresh allocation on the
frame thread; every slot is overwritten before any layer reads it. The
`contributing` flag the predicate reads is likewise the registry's
transition state, recomputed every frame, not an exposure cache. Both peak providers behind it are keyed on camera pose
and `Ω_px` and **never** on exposure, which is the property that keeps
them out of this prohibition too. A future reader that wanted to *hold*
anything derived from the cut would be the case the rule forbids.

`setAdaptation` is the one setter that does **not** fire `onChange`: it
runs every frame, and the URL sync and panel listen to that event.

## What "visible" means, and when an emitter may be skipped

Both questions — whether a source puts ink on screen at all, and
whether a diffuse emitter may skip its draw because it cannot — live in
`visibility/`, with the predicates that answer them. Its README
replaces this file for reads in there.

## Adaptation — the frame measures itself

`SceneAdaptation.measure()` runs in the frame loop before the first draw and
consumes the reduction that landed for an **earlier** frame
(`reduction/README.md`). It is not one frame's own measurement, and does
not need to be: the applied cut is slew-limited over 300 ms, so a frame or
two of lag sits far inside the ramp.

```
L̄        = mean over the frame of the statistic attachment's R channel
f        = mean over the frame of the lit-surface mask in G — the coverage
D        = coverage-weighted MEDIAN across the reduction's tiles of each
           tile's own masked mean (R×G / G over that tile)
           L̄ and D rescaled to the BASE instrument exposure; f is a
           fraction and must NOT be
eye      = min(0, −2.5·log10(L̄ / L_ADAPT))
pin      = min(0, −2.5·log10(D  / L_TARGET))
floor    =         −2.5·log10(Lw / L_ADAPT)
w        = smoothstep over log f from ADAPT_DOT_COVERAGE to
           ADAPT_PIN_COVERAGE
dm       = mix(max(eye, floor), pin, w)
```

**`D` is the whole point, and it is the statistic the ported guard did not
have.** A frame mean alone is `D × f`, so it tracks coverage and a body
dims as the camera closes on it; a frame *max* is `D ×` the body's own
peak-over-mean, so it tracks texture and every body wants a different
constant. `D` is free of both, which is what lets one setting expose every
body and lets an approach neither dim nor brighten the subject.

**`D` is a median over tiles rather than a mean over texels**, and that is
what makes it the MODAL masked surface rather than a pool of everything
masked. Pooling holds only while the masked emitters are within ~1 mag of
each other; a resolved photosphere beside a parked planet is ten decades
apart and no pooling exponent closes that. The breakdown point is 50 % of
the masked area, so a small blinding emitter cannot move the subject and
a body's larger annulus can. Derivation, the measured pooling table and
the estimator argument: [The tile level](reduction/README.md#the-tile-level-and-why-the-subject-is-a-median).

`adaptationBranches` is the **only** implementation of that block —
`adaptationDm` reads its `dm`, and the readout reads the same object, so a
panel row can never describe a branch the frame did not run. It also names
which term set the cut (`open` / `eye` / `floor` / `surface` / `handover`),
the distinction quite differently-caused frames otherwise share a symptom
over. **`open` is a frame no term asked for a cut on** — the tie the old
`guard ≥ eye` test broke silently toward the guard, reporting a governing
branch on a frame where nothing set anything.

**The display floor is derived from the operator's white point, so
`DR_MAG` has to reach it.** `SceneAdaptation` takes it as a `whitePoint`
dep off `HdrPipeline.emitterUniforms` rather than reading the
default-valued `ADAPT_DISPLAY_FLOOR_DM`: a wider range is a brighter
full-white frame and therefore *justifies a deeper cut*, so a swept
`DR_MAG` left out of the floor clamps the field to a display range the
operator no longer has (`DR_MAG` 11 sinks the floor 3.5 mag). The constant
survives as the default-tuning value the design gate's numbers are quoted
at.

**One scene measurement, two display models.** `L̄` drives the eye branch,
the only perceptual claim; the **resolved-surface pin** (`D` held at
`L_TARGET`) and the **display floor** (`ADAPT_DISPLAY_FLOOR_DM`, the eye
branch's own response to a full-white frame) are display compensations at
the two ends of the operator's range — [§ 3.2](/docs/science-hdr-pipeline.md#32-what-the-model-does-and-does-not-fix)
(*The resolved-surface pin*, *The display floor*) is the design gate
and the only place the reasoning lives. Four properties the implementation
must keep, because callers depend on them rather than on the formula:

- **The floor bounds every frame the pin does not govern.** It is a bound
  on the *perception* branch, and what lifts it is the pin's ramp weight —
  not a property of who wrote a mask. Anything drawing a kernel or a
  diffuse column claims no coverage and therefore cannot darken a frame
  past `ADAPT_DISPLAY_FLOOR_DM`; a **resolved** star disc does claim
  coverage ([The unit](../attachments/README.md#the-unit)) and reaches the pin
  like any other resolved surface, which is exactly the fix that stopped
  a star at closest approach rendering as a flat blown-out white disc.
  What keeps Sol at 1 AU clipped is coverage, not the mask: its disc is
  103 px of 2.07e6, 172x under the ramp's foot. The pin *is* allowed past
  the floor, and must be: a parked Venus needs 14 mag and the floor stops
  at 6.29. This replaces the walk-era `dm ≥ max(eye, guard)`, which the
  pin deliberately breaks.
- **The ramp is stateless and its two ends are derived** — nothing caches
  which branch governed last frame, and nothing may start to.
  `ADAPT_PIN_COVERAGE` is the park framing, where the two branches agree
  exactly for a body-dominated frame (`L_ADAPT = L_TARGET · f_ref` is that
  identity), so the top closes with no step of its own.
  `ADAPT_DOT_COVERAGE` is `f_ref / 2^EV_MAX_STOPS` — the smallest framing
  the trim could still pull back to `L_TARGET`, under which [§ 3.2](/docs/science-hdr-pipeline.md#32-what-the-model-does-and-does-not-fix)'s
  brilliant dot is the honest reading. Neither is a tuned constant.
- **Approaching a body deepens the cut while its whole lit disc is in
  frame.** `pin` is constant in coverage and `w` rises with it, so `dm` is
  monotone over that range and the model cannot brighten a body and then
  dim it again on the way in. Past the framing where the disc overflows
  the viewport the frame crops the limb, `D` climbs toward the sub-solar
  peak (1.41x, 0.37 mag on an ideal Lambert disc) and the cut deepens to
  match. **What holds across the whole approach is the DISPLAYED
  surface**, which is the property the pin exists for.
- **`D` is phase-dependent by construction, and the fall is geometric
  rather than textural.** The mask is the lit hemisphere unweighted, so
  `D` is the median of the incidence cosine over it: on an ideal Lambert
  sphere 0.707 of the sub-solar radiance at full phase, 0.404 at
  quadrature and 0.126 by a thin crescent (α = 150°). Holding that median
  at `L_TARGET` is why the **brightest** lit strip runs away from target
  as the phase angle opens — peak-over-median goes 1.41 at full phase to
  3.94 at a thin crescent, which is the blown limb smoke reports.
  Weighting the mask by the incidence cosine is the fix and is
  `stellata-xypg.42`.
- **`D` is undefined without coverage, and reads 0 there** — a frame with
  no lit resolved surface hands the pin a zero, which clamps its branch to
  zero, and `w` is zero anyway. The two agree rather than one covering for
  the other.

**What the two channels are.** Attachment 1 carries **flux-correct**
luminance in R and the **lit-surface mask** in G. R needs its own
normalisation because the display kernel preserves *peak*, not energy, so
summing what attachment 0 holds would over-count a threshold star's flux
by 1.96x and a knee-saturated bright one by 28.9x; R divides that kernel
by its own area integral ([Star intensity](../../star-pipeline/perceptual-disc/README.md#star-intensity-profile)
profile owns the integral, `../attachments/README.md` the texel rule).
**G was peak-correct luminance and is not any more.** The highlight guard
was its only consumer and retired with it, and for a resolved surface R
and G were the same number anyway — so the channel was free, which is why
the coverage term costs no memory. The masked mean it feeds is formed in
the reduction's first pass, out of R × G (`reduction/README.md`).

**Occlusion, frame clipping and the diffuse field are all automatic now.**
A surface that overwrote a star's pixels overwrote its statistic texels;
a source off the edge of the frame wrote no texels at all; the Milky Way
band and the faint star field are drawn light like anything else. The
walk-era `DIFFUSE_FIELD_L` constant is therefore **retired rather than
re-derived**: its two rows were the frame's share of the threshold-star
population and the band, and both are now measured. What is left over — the
genuinely sub-threshold population — is what the Milky Way layer's
volumetric raymarch integrates by construction (`../../milkyway/README.md`),
so carrying a constant for it would double-count. The constant was two
decades under the anchor and could never produce a cut on its own, so
dropping it changes nothing observable, including with `mw=0`.

**The measurement is instantaneous; the applied cut is slew-limited.**
`measure()` returns a one-pole filter of the measurement with
`ADAPT_SLEW_TAU_S` (300 ms), reusing `dimBlendFactor` from the eclipse
photometry — so `nowMs` is wall-clock and a time-warped frame does not
slew faster. Three things this has to get right:

- **It filters `dm`, in magnitudes**, so the ramp is a constant number of
  stops per second whatever the frame's absolute level.
- **It runs on every frame, a warp's included.** A warp flight is a
  continuous approach that lands a deeper measurement every few frames;
  only the filter turns those landings into one ramp, as a focus-park
  approach gets. Snapping to each one reads as visible stepping. The
  frame-step takes no warp flag, so no branch can bypass it.
- **It settles — by parking the APPLIED cut, never by returning the
  measurement.** Inside `ADAPT_SLEW_SETTLE_MAG` the applied value holds
  bit-identical until the measurement drifts a full band away; a park
  within the band of zero collapses to exactly 0, the skip-if-unchanged
  sentinel. Tracking the measurement there instead hands the fp16
  readback quantiser a unity-gain loop — mechanism and cost are
  `slewDm`'s docstring. Chart's `reset()` drops `lastNowMs`: re-entry snaps.

The readout follows the **applied** cut, not the measurement, so the
number on screen always describes the frame on screen.

**`setHeld` freezes the applied cut, and outranks chart's reset.** A
frame-cost lever (`../../debug/frame-cost/README.md`): every pass that
writes the statistic attachment is an *input* to the cut, so toggling one
moves it — the local depth pass measured 1.51 → 7.8 mag of effective
limit across its own A/B, i.e. the differential priced a six-magnitude
denser star field rather than the pass. Held has to beat the chart branch
too, or parking the HDR chain would zero the cut and change the scene the
same way. Releasing drops `lastNowMs`, so the next frame snaps instead of
ramping from a cut stale by the whole hold.

**No spatial weighting.** A plain mean over the target is the shape the
scanned-observer premise implies; centre weighting or a fovea-like radial
term would re-introduce the gaze dependence it rejects, and the buffer
gives the plain mean for free. The pin's tile median is not a breach of
this: it is invariant under any permutation of the tiles, so it depends
on how much masked area sits at each level and never on **where** in the
frame that area is.

**`DISC_PEAK_OVER_MEAN` retired with the guard, and must not come back as
a real-body ratio.** The 3/2 was the exact Lambert value for a *smooth
untextured sphere*, and the ported guard used it to convert a buffer max
back to a disc mean — valid for nothing the model actually draws. Smoke
measured real bodies at 2.25 (Venus, a featureless cloud deck) to 6.7+
(Mercury, bare cratered rock), a different number each, which is why no
single `L_CAP` could work and why the statistic had to change rather than
the constant. `adaptedDiscMeanL` and `trimStopsForCoverage` reason about a
lone body's disc mean and now need no peak at all.

**Two invariants a change here must not break:**

- **Measure at the base instrument exposure**, never the live scalar. The
  target is rendered *with* the live one, so the reduction divides it back
  out ([Measure at the base exposure](reduction/README.md#measure-at-the-base-exposure-not-the-live-one)) — that is the
  one genuinely new trap in a buffer measurement, and the most likely
  source of a feedback loop.
- **Chart mode measures nothing** and reports `dm = 0` rather than leaving
  the last scene's cut standing; chart bypasses the whole seam
  ([Chart mode](../README.md#chart-mode--full-bypass)).

**What the frame-wide reduction gave up: per-source attribution.** The
readout's "· adapted to Venus" clause retired with the walk — a mean over
pixels has no dominant source to name. Deliberate, and the trade for
seeing every emitter: the walk could name a source only because it could
not see most of the light.

Perf row: `adaptation` (now a handful of arithmetic), plus
`submit.reduction` / `gpu.reduction` for the measurement itself
(`reduction/README.md`). The star walk's sorted-distance window, its
`renderedSizeComponents` calls and the O(n) reduce over the source pool are
all gone; what replaces them is GPU work on half the frames.

### The frame step

`ExposureFrameStep` is everything the frame loop asks of this folder, in
three calls at three points of the frame loop's tick:

- `frameExposure()` — above the gate, every tick, for `FrameCtx.exposure`.
- `measure(nowMs)` — after the layer fan-out, before the first
  draw: `SceneAdaptation.measure` → `setAdaptation` → the statistic-write
  park, and the applied cut handed to `RenderGate.noteExposureCut`, which
  owns the wake ([The decision, in priority order](../../render-gate/README.md#the-decision-in-priority-order)).
  It returns the park verdict.
- `reduce(parked)` — after the resolve, with **that same verdict**. The
  park is read once for both halves — the statistic writes this frame
  draws and the chain that reduces them — so the frame never pays one
  without the other.

### Parking the measurement

The measurement's GPU work stops wherever the cut is set by something other
than the measurement — no cut at all, or the display floor governing, which
is the app's own default view. `park/README.md` is the contract: the
parkable predicate, why the floor case is exact, the probe cadence, and
what the park does not save.

## Debug panel

The panel's **Exposure** section (`exposure-tuning.ts`, first section in
`debug/debug.ts`) reads this folder and writes three overrides.

Readout, per frame: `L̄`, the lit-surface coverage and the modal surface's
`D`, all at the base exposure · the three branch terms, the ramp weight and
the governing regime · **measured vs applied `dm`**, which is the slew lag
made visible · `m_lim`, EV and the effective limiting magnitude · live
`uExposure` · both ends of the coverage ramp. **`dm_eye` minus the applied
`dm` is the one-line diagnostic** for a frame exposed wrong: it is how much
cut the scene measurement asked for and did not get. `L_THRESH` and
`LUMA_CEIL` print as *baked*, because they are. `Lw` and `S_lim` print as
*derived* and are neither baked nor slidable here: `Lw` follows the
`DR_MAG` slider through `uWhitePoint`, and `S_lim` follows the instrument.

Sliders: `L_ADAPT`, `L_TARGET` and the slew τ, held on `SceneAdaptation` —
plus `DR_MAG` and the desaturation strength, which are `HdrPipeline`'s
([Dev switches](../README.md#dev-switches)). **The overrides survive a chart
round-trip**: `reset()` clears the statistic and the slew, never the
knobs. **They survive a panel close too, so every slider seeds off its
live getter rather than the module constant** — `togglePanel` rebuilds
each section on open, and a constant seed would put five sliders at
defaults over a swept build.

**τ is the only tunable in the transient, and it is not what a large scene
change is showing.** The filter is one-pole; the staircase is `LUMA_CEIL`
bounding each measurement to 9.2 mag of cut and converging from above
(`reduction/README.md`), stepping every other frame at worst. A regime flip
is the third mechanism, and the readout's regime row is how to tell the
three apart before blaming the filter.

**No slider may reach `L_THRESH` or `LUMA_CEIL`.** Both are compile-time
shader constants in seven emitter graphs, and `L_THRESH` is the *unit's own
anchor* — `SB_ZERO_POINT`, the band's ρ₀ solve, `L_ADAPT`, `L_TARGET` and the
floor are all expressed against it, so a live one would invalidate the
calibration it was reached for.

## Not here yet

Veiling glare — the angular term a single global scalar cannot express —
belongs on the emission side, upstream of the operator, and not in this
folder's scalar.
