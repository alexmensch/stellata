# Focal ride

Keeping a moving focused object under the camera: both rides, the
per-frame ride step they share, and the anchor policy that keeps the
floating origin on the focal object as it travels. The focus state they
ride lives in the parent (`../README.md`).

## Files

- `focal-rides.ts` (+ test) — `FocalRides`, the controller holding both
  rides' state. `rideBinaryFocal` is called by the binaries attachment
  between its orbit walk and its eclipse photometry; `movingEntry` is the
  moving ride's scene entry, scheduled on `solarSystem.planetRate`, and
  the rides' only dispose path — the registry's `disposeAll` reaches it;
  `reseedMoving` is owed after a policy recentre (`FloatingOrigin.tick()`
  returning true), never after a warp's mid-fly one. Its one ride step is
  the only place either ride reaches the camera; `followEpochStep` shares
  its pose translate ([The epoch follow](#the-epoch-follow)).
- `focal-ride-pure.ts` (+ test) — `focalRideStep`, one frame of the ride
  both moving-focal kinds and the binary walk drive, plus
  `shouldRecenterFocalOrigin`. The seed frame measures from `target` in
  navigate and from `cameraPosition` in observe, because observe parks the
  camera — not the target — on the object; [Binary focal ride](#binary-focal-ride-no-rebase)
  is the authority.
- `focal-anchor-policy.ts` (+ test) — `makeFocalAnchorPolicy`, the
  `AnchorPolicy` (`../../../frame/README.md`) that keeps the floating
  origin on the focal object under time advance. Deps are live
  references + two gate closures; the shell supplies which controllers
  count as camera-busy ([Moving-focal ride](#moving-focal-ride)).

## Moving-focal ride

A focused planet sweeps its orbit and a focused probe runs its
trajectory, both fast under scrubber fast-forward. The moving ride
(`FocalRides.movingEntry`) — the sibling of the binary focal-frame ride, over the
shared `focalRideStep` — translates camera + orbit target + in-flight
pose caches by the object's per-frame local-position delta, so pan
offsets survive and the object stays glued to `controls.target` at any
rate. That is what makes the probe flythrough hold.

It is one slot for both kinds, read through
`focusables[kind].localPositionInto`, with membership declared as
`moving: true` in `KIND_TRAITS`. Two things keep it correct:

- **The ride reseeds on every `'focus'` event.** Each hard focus
  recentres the origin, staleing the cached last position — and it is
  also what makes the shared slot safe when the kind changes but the
  index collides (planet 3 → probe 3), since the slot is keyed on index
  alone.
- **It must run after every moving-body field has written this frame's
  positions.** The probe and planet module layers register in roster
  order ahead of every entry `registerSceneLayers` registers, and
  `movingEntry` is the first of those — so both fields are fresh when it
  fires. The planet mesh entry, which needs the post-ride camera,
  registers after it. One frame of lag is invisible at 1× and a visible
  offset at high fast-forward.

Float32 precision as the object travels far from the focus-time origin
is held generically by the origin-follow recentre
([Binary focal ride](#binary-focal-ride-no-rebase) — kind-agnostic, no
per-kind pin), which reseeds the ride when it fires.

## Binary focal ride (no rebase)

The walk applies the barycentric split in EVERY regime — there is no
focal rebase. Focusing a pair member writes byte-identical positions to
being unfocused, so focus→unfocus is a pure state change with no
position discontinuity. Instead of rebasing the focal to the local
origin to match the disc shader's `uPinFocusToCenter`, the **camera
rides the focal star's perturbed position**: the integration shell
(`FocalRides.rideBinaryFocal`) translates `camera.position` +
`controls.target` (and any in-flight camera-transition pose caches) by
the focal's per-frame orbital drift, so `controls.target` stays glued to
the star and `lookAt(target) == star` keeps the pin substitution valid.

Both rides reach the camera through one ride step, which also hands the
delta to the gate and the cadence
([The focal ride](../../../render-gate/README.md#the-focal-ride)).

`liveAbsoluteInto(focalIdx, t, out)` supplies the focal's position in
**float64** absolute coordinates: it replays every relation reaching the
focal's slot ([Hierarchical walk](../../../binaries/README.md#hierarchical-walk)) off the exact-time space-motion advance,
matching the walk's float32-written slot within the position quantum and
continuous in `t`. Its per-frame change drives the ride, so the ride
carries the focal's steady drift through space as well as its orbit — a
walked focal has no other epoch follow ([The epoch follow](#the-epoch-follow)). `setFocus`
anchors the floating origin on the same value. On the frame the focal changes, the ride re-snaps
`controls.target` onto the star's **live `_localPositions` slot** rather
than trusting that focus-entry snap — under fast scrub sim-time advances
between the focus event and the next frame, so the event-time sample goes
stale and would leave the star a fixed offset off-centre. That re-snap
measures from the CAMERA in observe mode: there `controls.target` is the
look-direction pin one parsec ahead of the camera (not on the star), so
re-snapping against it would drag the star-parked camera a parsec off the
focal, while the camera is the thing observe parks on the star. Measuring
from the camera also repairs a park taken on a **cold load**, where observe
parked before this field attached and the sample was the bare baseline with
no orbital displacement; the steady leg only tracks CHANGES, so nothing
later repairs that offset and the seed frame is the one chance. Left
uncorrected it disengages the pin on the next observe→navigate exit. The
pure step math is `focalRideStep`. CPU consumers (focus ring,
distance vector, HUD shafts, hover picker) read the perturbed
`_localPositions` and project through the same `lookAt(target)` camera,
so they land on the disc without any rebase. The ride is skipped during
warp (the warp owns the camera and tracks the live buffer itself).

**Origin-follow (drift recentre).** The ride translates the camera to
follow the focal, so under fast scrub a far-orbiting focal (a planet
across its orbit; a wide binary) drags the camera tens of AU from the
fixed focus-time origin — reviving the float32 modelview cancellation
the floating origin exists to prevent (a growing wobble on the focal
body). The focal anchor policy
(`focal-anchor-policy.ts`, applied by
`FloatingOrigin.tick()` each frame) recentres the origin back onto the
look target once camera-from-origin exceeds
`FOCAL_ORIGIN_DRIFT_RATIO × eye distance` (`focal-ride-pure.ts`),
restoring camera-from-origin ≈ eye distance. It is kind-agnostic —
keyed on camera geometry, not the focus kind — so every hard focus
benefits with no per-kind code. The shared origin is the one precision
lever a per-shader pin (`uPinFocusToCenter`) can't generalise; that pin
still handles the separate close-approach-at-origin case ([Pin-to-center](../README.md#pin-to-center-upinfocustocenter)).

The policy has one other reason to recentre, checked first and under the
same camera-busy gate: a **provisional anchor**. A star focus taken before
the orbit walk's positions landed anchored on the systemic position, and
`FocusController.provisionalAnchorInto` hands the policy the live one until
the origin has moved off the provisional point — a camera-geometry test
would never fire for it, since the offset (Mizar: 0.037 AU) sits far below
the drift ratio at any zoom.

## The epoch follow

A scrubbed clock crossing an epoch bucket moves every star's baseline at
once (`../../../star-pipeline/star-frame/README.md`), the focal star's
included, so `followEpochStep` carries the camera by the focal's
space-motion step. **Only a focal the orbit walk does not place**: a pair
member's slot drifts at the exact clock time rather than in bucket steps
([Walk-active LOD](../../../binaries/README.md#walk-active-lod)), and the binary ride already carries
that drift, so `FocusController.epochFollowedStar` hands the step no focal
for it — following both would move the camera twice. It shares the rides' pose translate — camera, orbit
target, both transition caches and the gate's `rebasePose` — so the three
writers cannot drift apart, and it is skipped during warp like the rides.
The rebase makes it correct on either side of the gate's `tick`: below,
it is what stops the write reading as a camera move; above, where the
shell calls it, it drops a wake the bucket's own
`invalidate('epoch-bucket')` already covers.

It deliberately does **not** report to `noteRideStep`, and neither does a
ride's seed snap (`FocalRideStep.steady` false). The cadence subtracts the
camera velocity from each body's continuous velocity; a bucketed epoch
step or a re-snap onto the focal is a jump no layer's rate models, so
feeding it in would hand every body a phantom relative velocity for one
frame. Each brings its own wake — the bucket's invalidate, and behind a
seed either the focus change's `'state'` or the recentre's `worldOffset`
move — and a frame drawn for one is not one the cadence audits.
