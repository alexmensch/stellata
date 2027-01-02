# Parking the measurement — when the statistic may stop being taken

The state machine deciding when the adaptation measurement's GPU work may
stop, and how it wakes. [Adaptation](../README.md#adaptation--the-frame-measures-itself) owns what the
measurement then does; `../reduction/README.md` owns the chain this parks.

```
src/client/hdr/exposure/park/
  adaptation-park-pure.ts   The machine: the parkable predicate, the
    (+ test)                landing streak, the probe interval, and the
                            hold's collapse.
```

`ADAPT_SLEW_SETTLE_MAG` and `AdaptationRegime` stay in
`../scene-adaptation-pure.ts` — they are the branch layer's own, and it
remains the authority on both.

## The question is not "is the cut zero"

**It is "is the cut the measurement's".** A frame whose cut is set by
something the frame does not contain gets nothing from measuring it. Two
states answer that, and `parkable` is the predicate over both. After
`ADAPT_PARK_SETTLED_LANDINGS` consecutive landed measurements meeting it,
with the applied cut settled where it says, the reduction's draws and the
statistic attachment's emitter writes both stop. What stays: the
attachment's **clear** (it must read zero, not stale) and the
**readback**, which keeps the in-flight cadence `readbackPending` reports
the same across a park ([Where it runs](../reduction/README.md#where-it-runs-in-the-frame)). The machine ticks from
`measure()` once per **rendered** frame.

- **No cut.** The measurement is most expensive exactly here — the
  reduction row read 18–26 % of frame at three vantages whose measured
  `dm` was 0, and ~zero where a bright body fills the screen.
- **The display floor governs.** `floor` reads `uWhitePoint` and the
  adaptation anchor and nothing from the frame, so where it wins the
  applied cut is a **constant**. This is the app's own default view: 5 AU
  from Sol (`../../../solar-system/first-load.ts`), `L̄` = 68.6 against a
  white point of 20, coverage 0, `dm` = −6.29 pinned at the floor — and
  the statistic that produced it measured 50.6 % of the frame and was then
  discarded by the `max()` (`../../../debug/frame-cost/README.md`).

**Why parking the floor regime is exact rather than approximate.** `eye >
floor` iff `L̄ < Lw`, so the floor wins precisely where the frame mean sits
at or above the operator's white point — and it is computed from `Lw` and
the anchor alone. While it wins, the applied cut has no input the frame can
move, so sustaining it needs no measurement: there is no drift to bound and
no margin to carry. What ends the regime is the scene changing, in one of
two ways — `L̄` falling under `Lw`, or coverage rising far enough that the
pin starts to weigh — and [Wake](#wake) below is what bounds how long either takes
to be seen.

**Every measurement the park reads omits a share that moves the cut by
under one visible step.** A parked frame runs no reduction and lands nothing, and a
probe opens the writes for its own frame *before* the chain runs, so no
landing is partial for the park's own reasons. What can be missing is a
diffuse emitter the brightness skip took out of the frame
([§ 3.5](/docs/science-hdr-pipeline.md#35-skipping-a-diffuse-emitter-the-display-cannot-show--the-share-bound)) — and that skip is admissible only
where the share it removes shifts `dm` by less than `VISIBLE_STEP_FLOOR_MAG`,
which is what keeps this argument short. A partial `L̄` still at or above
`Lw` proves the floor governs exactly as a full one does; a partial `L̄` a
hair under `Lw` flips to the eye branch by at most one visible step and unparks, which costs
a repaint and a measurement rather than a wrong picture.

The lower-bound argument that makes that safe — glow additive-blended,
disc per-channel max, both monotone non-decreasing in what is drawn, so
removing light can only lower `L̄` — belongs to `stellata-8cg.34`. Read it
as a bound, not as this park's justification: lowering `L̄` is the
direction that takes the frame *out* of the floor regime.

**The pin has no exemption from that, and once did.** The argument used to
be that nothing drawing a kernel or a diffuse column writes a mask, so a
parked frame could not hide a rising coverage in the star field. A
**resolved** star disc now claims coverage like any other resolved surface
([The unit](../../attachments/README.md#the-unit)), and the floor regime is the
app's own default view — precisely where a star is the only masked thing
that could appear. So the pin rides the same wake bound as `L̄` rather than
a separate proof, and [Wake](#wake) below is the whole of it.

**The park POINT is unaffected.** Sol at 5 AU subtends ~1.9 px against the
9.945 px the apparent-size term caps at, so its `vPhysRatio` is ~0.19 —
under the 0.5 disc-pass threshold, drawn by the glow pass, claiming
nothing. The exposure is on the approach, not at the default view, and
what bounds it is the probe interval.

**The landing struct is caller-owned and reused.** `SceneAdaptation` holds
one `ParkLanding` and one `LandedCut`, refills them every rendered frame
rather than building fresh ones, and points `landed` at the cut only on a
live landing — a frame without one has no measured cut or regime to read,
so the type carries none. The machine costs no allocation on the render
path. `parkTick` may therefore read the landing but must never retain it —
the `ParkState` it returns has to stand on its own.

**One read gates both halves.** The frame loop reads `isMeasurementParked()`
once and hands it to `HdrPipeline.setStatisticWritesParked` before `bind()`
and to `reduction.measure`'s `parked` argument after the resolve. Two reads
could pay the writes with nothing reducing them, or run the chain over an
attachment nothing wrote.

## Two things "settled" has to mean

**"No cut" is the slew's settle band, not exact zero.** `dm` is a GPU
readback, and `slewDm` hands a cut inside `ADAPT_SLEW_SETTLE_MAG` back as
the applied one — so an exact test would refuse to park at any vantage
whose cut lands in that band, keeping the measurement at full cost for a
cut the render gate will not even repaint for. Borrowed rather than
re-picked, and legitimate because the question is numerical: parking
inside it freezes a cut the subsystem already calls settled. The gate
asks a perceptual one and must not borrow it
(`../../../render-gate/README.md`).

**"Settled" is the DIFFERENCE between the measurement and the applied cut**,
not each of them against zero. A floor-governed cut settles at −6.29 rather
than at 0, so "both read no cut" cannot express it; the difference test is
equivalent in the no-cut case, where `slewDm` has already collapsed the
applied cut to exactly 0. That is also what makes the handover stepless
without any hysteresis: parking returns `slewDm`'s own fixed point, so the
parked and unparked cut are the **same number**, not merely close.

## Wake

Once `ADAPT_PARK_PROBE_INTERVAL_FRAMES` rendered frames have passed **and**
the reduction has no readback in flight, a probe opens — writes open, chain
runs — and stays open until its own readback lands; a landing whose cut the
measurement *does* set unparks immediately. From the floor regime that is a
landing where `L̄` has fallen under `Lw` (the eye branch clears the floor) or
where coverage has risen off zero (the pin starts to weigh); from no-cut it
is any cut past the settle band, and the slew ramps from 0. Rendered frames
rather than rAF ticks is load-bearing twice over: the render gate skips
ticks at a static view, so a parked static frame never pays a probe, and the
duty cycle runs exactly while the camera moves through no-cut space — which
is where the win is.

- **A probe frame must open the writes for its own frame.** Reducing the
  cleared attachment costs ~3x reducing live content (~45 ms at 6.774 Mpx,
  vantage-independent), so a measure-over-zeros cadence would be the most
  expensive schedule available — and would measure nothing.
- **Which is why the probe waits for a drawable frame.** `measure()` does
  no GPU work while a readback is in flight, and the parked readback keeps one
  in flight ~3 frames in 4 — so firing on the interval alone opened the
  writes for frames the chain then sat out.
- **`setHeld` outranks the park**, as it outranks chart: the machine
  freezes under a hold, and a hold landing mid-probe collapses it to
  parked, so a frame-cost sweep prices one state rather than whichever the
  pin happened to land on (`../../../debug/frame-cost/README.md`).
- **Chart's reset clears the park** with the rest of the statistic state.
  Warp needs nothing of its own: a parked warp probes on the interval and
  the unpark slews from the parked cut, as any other unpark does.

**The wake latency is counted in frames, so it stretches with the frame's
own cost** — ~160 ms at 60 fps, ~1 s at 10 fps, and frames slow as the
camera approaches the bright body that needs the cut, so the bound is
loosest where it is worst. Deliberate for now: a late wake reads as a
moment of over-brightness entering a bright scene, which is what light
adaptation does anyway. `stellata-8cg.23.2` replaces the constant — a
CPU-side brightness ceiling bounds the deepest cut that could be pending,
which is what should set how long the probe may wait.

**Against a star disc growing on an approach, six frames is ample.** The
pin carries no weight at all until the disc reaches `ADAPT_DOT_COVERAGE`
— 0.86 % of the frame, a 125 px disc on a 1600x900 window — and it does
not govern alone until 6.85 %, a factor 2.8 in camera distance further
in. No free-fly approach crosses a band that wide inside the interval
plus the one frame the probe waits for. The exception is a warp, which
can cross the whole band between two probes; the late landing then ramps
in over `ADAPT_SLEW_TAU_S` like any other
([Adaptation](../README.md#adaptation--the-frame-measures-itself)), so the arrival reads as a brief
over-bright moment easing down rather than a flash.

## The lever

`SceneAdaptation.setParkEnabled(false)` holds the machine at its initial
state every frame, so nothing parks and every frame's statistic writes and
reduction stay live — a **frame-cost lever, never a shipped state**. It
exists because the two states above conspire against one measurement: the
app default view is the floor regime, which parks, and a sweep's exposure
hold collapses a probe to parked, so `debug.priceFrame`'s
`statisticWrites` row at Sol prices an already-parked frame however the
sweep is called. The headless runner reaches it as `--no-park`
([Invocation](../../../../../scripts/perf/README.md#invocation)); `setHeld` keeps its
own semantics on top, since a disabled machine has no probe to collapse.

## What the park does NOT save

The floor-regime park stops the whole measurement periodically and must
keep probing to notice the scene changing, so its steady-state saving is
roughly 60 % of the parked-frame figure rather than all of it
([These rows price the fully parked frame](../../../debug/frame-cost/passes/README.md#these-rows-price-the-fully-parked-frame-not-the-duty-cycle)).
Taking the remainder needs the measurement to stay *live* for the
few emitters that supply the frame mean while the <!-- count:build-catalog/recordCount k2 -->980k<!-- /count -->-instance field draw
stops writing at all — `stellata-8cg.34`, which is a different mechanism
and not a tuning of this one.
