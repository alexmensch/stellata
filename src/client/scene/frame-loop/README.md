# Frame loop — one tick, in order

`FrameLoop` is the app's tick loop, paced on `requestAnimationFrame` unless
the perf runner says otherwise ([Pacing](#pacing)). Each tick runs a fixed
sequence of steps owned by other subsystems; what this module owns is the
**order**, and every step's position in it is a claim about the steps
around it. The shell constructs it last, after every owner it drives,
registers its `lastCameraWriteEntry`, and calls `start()`.

## Files

- `frame-loop.ts` (+ test) — `FrameLoop`: the tick, the frame's `FrameCtx`
  (built once, mutated in place each tick), the epoch-follow step, and the
  first-frame GLSL residents check
  ([No GLSL material may reach a WebGPU boot](../README.md#no-glsl-material-may-reach-a-webgpu-boot)).
- `frame-derived-slots.ts` — `FRAME_DERIVED_SLOTS`, every shared-uniform
  slot that follows the camera or the exposure, mapped to its source
  ([Derived slots](#derived-slots)).

## The tick

Every tick runs inside one clock frame, so every sim-time read in it —
the steps below, the layers' own `getT` closures, the `'frame'` handlers —
answers the same instant
([One instant per frame](../../solar-system/time/README.md#one-instant-per-frame)).

Above the gate — every tick, rendered or not:

1. **Epoch step.** `StarFrame.advanceEpochTo(t, epochFollowedStar)` —
   the focal star unless the orbit walk places it, whose drift the binary
   ride carries instead; when it crosses a bucket, invalidate the gate
   (`'epoch-bucket'`), re-key the extinction prepass, and hand that star's
   displacement to
   `FocalRides.followEpochStep`
   ([The epoch follow](../../camera/focus/focal-ride/README.md#the-epoch-follow)).
2. **Origin.** `FloatingOrigin.tick()`; a recentre reseeds the
   moving-focal ride.
3. `StarFrame.flushLocalPositions()` — before anything reads
   `localPositions`, and the one rewrite a frame with both an epoch step
   and a recentre pays ([star-frame/](../../star-pipeline/star-frame/README.md)).
4. **Camera.** `CameraStep.advance(nowMs)`
   ([camera-step/](../../camera/camera-step/README.md)); its verdict is the
   gate's transition input.
5. **Frame context**, then the `'realtime'` predicate over it — see
   [Above the gate](#above-the-gate).
6. **The gate.** `RenderGate.tick` with `continuous` (camera animating or a
   realtime layer), `cadenceDue` (`ClockCadence.isDue`) and the tick's one
   `nowMs`. A refusal schedules the next tick and returns
   ([render-gate/](../../render-gate/README.md)).

Below the gate — rendered frames only:

7. Per-frame uniform writes: the focused-star pin, the model clock.
8. `OccluderSet.beginFrame()`, then the scene-layer fan-out
   (`layers.updateAll`), then the extinction prepass. The camera-position
   uniform is written inside the fan-out, by `lastCameraWriteEntry`
   ([The frustum](#the-frustum)).
9. `ClockCadence.refresh` — after the fan-out, so every rate report reads
   this frame's positions.
10. `ExposureFrameStep.measure` — after the fan-out and before the first
    draw, so measurement and frame are never one frame apart.
11. `hdr.bind()`, `StarFrame.syncPhysSizeWindow()` ahead of the uniform-node
    sync that copies it, then the star compaction between that sync and the
    draws it feeds ([compaction/](../../webgpu/star/compaction/README.md)).
12. Main render, local depth pass, tone-map resolve, then the exposure
    reduction — after the resolve, so it never delays the frame it measures
    ([reduction/](../../hdr/exposure/reduction/README.md)).
13. `resolveAndPublishGpuFrame` after the last pass, listened to or not
    ([gpu-timing/](../../debug/gpu-timing/README.md)).
14. The `'frame'` emit, then the next tick is scheduled.

**Anything written after step 8 is last frame's to the fan-out.**
`uExposure` (step 10) and the camera's `matrixWorldInverse` (refreshed
inside step 12's render) both read one frame stale from a layer's `update`.
A layer needing either reads it on the GPU — the uniform node syncs after
step 10 — or derives a fresh copy itself, as `PlanetMeshLayer` does for the
view matrix. A baked stale exposure is a feedback loop, not a lag
([Measure at the base exposure](../../hdr/exposure/reduction/README.md#measure-at-the-base-exposure-not-the-live-one)).

**The order is enforced for the shared slots, not only stated here.**
[Derived slots](#derived-slots) is the test; a layer's own baked copy, as
above, is outside its reach.

The perf HUD's sections (`frame.total`, `controls.update`, `pre-render`,
`star.compaction`, `submit.*`, `frame.handlers`) bracket these steps
([debug/](../../debug/README.md)).

## Above the gate

The frame context and the `'realtime'` predicate are built **before** the
render decision, on every tick. Asking the predicate only on rendered
frames would make a layer that starts needing wall-clock frames while the
gate idles wait a whole cap for one, and forever with the clock paused,
which schedules no cadence frame at all
([Declaring how time moves a layer](../README.md#declaring-how-time-moves-a-layer)).

The adaptation measurement is the opposite case and stays **below**: its
park counts wake probes in rendered frames, and hoisting it above the gate
would make a parked static view pay a probe every few ticks forever
([What a skipped tick must not break](../../render-gate/README.md#what-a-skipped-tick-must-not-break)).

## Pacing

Every tick schedules exactly one successor, so the loop is one chain of
ticks whatever the pacing. `setPacing` changes only how the next one is
scheduled. The shell exposes it, with `onRenderedTick` and nothing else
of the loop, as `stellata.framePacing` for the one caller that sets it,
the perf runner's dwell
([Pacing](/scripts/perf/dwell/README.md#pacing)).

- **`'raf'`** (the default, and what `dispose` restores) — the next
  tick is the next `requestAnimationFrame`.
- **`'gpu'`** — the next tick runs as soon as fewer than
  `GPU_FRAMES_IN_FLIGHT` (2) rendered frames are unfinished on the GPU,
  read off `WebGpuSeam.submittedWorkDone()` after each rendered tick. The
  CPU encodes frame N+1 while frame N executes, so the GPU never waits on
  the CPU and never idles while the CPU's share of a frame is the smaller.
  One in flight would leave the GPU idle for every encode, and on Apple
  silicon that idle share is what lowers the clock
  (`stellata-8cg.49.42`'s notes).

**Every rendered tick opens its own timestamp frame**, under either pacing,
before any pass, compute included; under GPU pacing every tick inside one
display interval would otherwise resolve as one GPU sample
([One frame per tag](../../debug/gpu-timing/README.md#one-frame-per-tag)).

**three's own per-frame bookkeeping stays on the display's clock.** Its
internal rAF loop runs `nodeFrame.update()` and `info.reset()` once per
display interval whatever the pacing, so under GPU pacing a node updated
`FRAME`-wise, or a reader of `renderer.info.render`, sees several ticks as
one frame. Nothing in `src/client` is either today; a node that must
advance per rendered frame updates from the tick, not from three.

**A tick the gate refuses waits for the display under either pacing.** It
submitted nothing, so its work-done promise would settle at once and a
GPU-paced chain of refusals would spin the page without yielding a frame.

## CPU time per tick

`onRenderedTick` hands each subscriber the main-thread time of every
rendered tick: from the tick's one `performance.now()` read to after the
`'frame'` handlers, so it covers the fan-out, the encode and submit calls
and the overlays. A refused tick reports nothing. It is the perf dwell's
CPU row ([CPU and GPU, apart](/scripts/perf/dwell/README.md#cpu-and-gpu-apart)),
always on rather than tied to the debug panel the way the perf HUD's
`frame.total` is, because a dwell refuses to run with the panel open. It
does not see the CPU time Chrome's GPU process spends on the same
commands.

## The frustum

`FrameCtx.frustum` is invalidated when the frame context is built and
refreshed by `lastCameraWriteEntry` — the registry entry the shell places
after the frame's last camera write (the orbit lock), so every frustum test
registered below it reads the pose this frame renders
([Camera writes, then camera reads](../README.md#camera-writes-then-camera-reads)).
A frustum read before that entry throws. `CadenceCtx.frustum` is the same
object, read after the fan-out. `dispose()` invalidates it too.

The same entry copies `camera.position` into `uCameraPos`. Every star's
distance, and so a focused star's disc size, is measured from that uniform,
so it has to be the pose the frame draws: a copy taken before the fan-out's
camera writes put a focused binary member a frame of its motion away — a
disc shrunk several-fold at fast scrub. An entry above the lock reads
`ctx.camera.position`, never the uniform, which still holds last frame's.

## Derived slots

`FRAME_DERIVED_SLOTS` (`frame-derived-slots.ts`) is the one declaration of
which shared-uniform slots follow the camera or the exposure: `uCameraPos`,
`uFovYRad`, `uSizeMin` / `uSizeMax`, `uOmegaPxArcsec2`, `uPhysSizeWindowPc`,
and `ExposureController`'s five. Each maps to its source — the camera, or
the answer its writer writes from (`FilterController.starPxSizes`, the
shell's `pxPerRadian`, `StarFrame.physSizeWindowPc`), so no slot's formula
is written a second time here.

**The exposure half is complete by construction**: its five entries read
`ExposureController.slotValues()`, the same record the controller's own
write applies, and are typed over `ExposureUniforms` with no optional key,
so a slot added to the controller fails to compile until it has an entry
here. **The camera half is a convention**: no type names "the slots that
follow the camera", so a new one is added to `CAMERA_DERIVED_SLOTS` by hand.

`frame-loop.test.ts` runs a tick over the real uniform map, the real TSL
node mirror and a real `ExposureController`, moves each source at the step
that moves it in the shipped tick (the camera in step 4 and under the lock,
the adaptation cut in step 10, the size window's inputs before step 11),
and asserts at the compaction dispatch and at the draw that every declared
slot's **node** equals its source. A copy taken above a later source write,
a write landing after the node sync, or a sync moved past the compaction
each fails it. The harness seeds only `CAMERA_DERIVED_SLOTS`, whose
writers it does not run; the exposure slots hold what the real controller
wrote. Slots whose sources move only on events (FOV, resize, instrument,
trim) are checked for agreement, but no step in the harness moves them: a
tick step that starts moving one moves it in the harness too, or the test
cannot see the order it needs.
