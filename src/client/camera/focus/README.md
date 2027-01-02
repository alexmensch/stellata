# Focus FSM

What it means to "focus" an object. The focus state, the kind-agnostic
`FocusTarget` interface that lets the camera and overlays talk about
stars, clouds, and any future focusable kind through one contract, the
focus-park lerp, and the `uPinFocusToCenter` shader pin that keeps a
close-approach focused star sitting at exactly NDC origin.

## Files

- `focus-controller.ts` (+ test) — the FSM. Owns the focused object
  and the distance-vector destination (one `Target` slot each — see
  [Focus state](#focus-state)), `cameraMode`, the focused planet system, the focus-park
  lerp state, pin-engage geometry, and the generic `makeFocusTarget` /
  `currentFocusTarget` builders. Canonical home for
  `GLOBAL_MIN_DIST_PC` + `PIN_ENGAGE_THRESHOLD_SQ_PC`.
  Implements the `FocusOps` interface consumed by `WarpController` and
  the `ObserveFocusOps` interface consumed by `ObserveTransition`.
- `focus-target.ts` (+ test) — the `Target` sum type (`{kind, idx}`,
  kind = `'star' | 'cloud' | 'lg' | 'planet' | 'shell' | 'probe'`), the
  `KIND_TRAITS` hard/moving declarations, the `FocusableProviders`
  registry contract ([FocusableProviders](#focusableproviders--the-kind-agnostic-geometry-registry)), and the `FocusTarget`
  camera-transition view built generically from it, so warp / overlays /
  arrival math can read positions and emit events without knowing the
  kind. A planet Target's idx is the PlanetBodyField flat global
  instance index; (host, planet-within-host) resolve through the
  field's attach table. A probe Target's idx is the ProbeField
  loaded-roster index.
- `focal-ride/` — the moving-focal ride step and the focal anchor
  policy; own README.
- `focus-transition.ts` (+ test) — `tickFocusLerp` + the generic
  `parkDistance(...)` + `newFocusLerpFrom(...)` primitives. Star-,
  cloud-, and future-focusable-park-arrivals all compose these. The
  per-frame motion delegates to `../arrival/camera-motion.ts`.

`FrameAnchor` is the two frame owners themselves: the `FloatingOrigin`
service (`../../frame/README.md`), whose recentre fan-out covers the
star-buffer rewrite, the camera / orbit-target shift, and the
scene-layer hooks, and `StarFrame` for star positions
(`../../star-pipeline/star-frame/README.md`).

## Focus state

- `focused: Target | null` and `vector: Target | null` — one sum-type
  slot per family, so cross-kind mutual exclusion (star ↔ cloud ↔ LG
  ↔ planet ↔ shell ↔ probe) is structural rather than enforced by
  pairwise clears.
  The `'focus'` and `'vector'` events carry the kind-tagged
  `Target | null` payload, so a kind change is a single emit — no
  clearing emit for the displaced kind precedes it; subscribers
  re-read state or switch on `payload.kind`.
- `cameraMode` lives here too, with its `CameraMode` type — `getCameraMode()` is the single read
  path; `setCameraModeValue()` is the raw no-emit write used by
  ObserveTransition and the observe-cleanup branch of `setFocus`.
- `planetSystemHost` and `planetSystem` — derived star-focus state: the
  host whose system is attached or loading, and that system as a
  `LateState` (`../../util/late/README.md`). A switch to a new host goes
  `pending` at once, so the previous host's system never outlives the
  switch; refocusing the same host reloads nothing; a failed load settles
  `absent`, so no reader waits on it forever. `'planetSystem'`
  carries the ready system or null, and fires only when that changes.
- Click/select-driven entry points are Target-keyed: `flyTo(target)`
  (hard kinds route through `focusHardTarget`; soft kinds share one
  provider-driven focus-park path), `setOrbitTarget(target)`,
  `setVector(target | null)`, `unfocus` (including the vector-only wipe
  when nothing is focused). Each gates on `getWarp().isActive()` and
  cancels any in-flight focus-park / unfocus lerp before claiming the
  camera.

Construction cycle: `WarpController` and `ObserveTransition` both take
`focus: FocusOps` from `FocusController`, but `FocusController`'s
guards read back into those controllers (`getWarp().isActive()` etc.).
The cycle is broken by `getWarp: () => this.warp` and
`getObserve: () => this.observe` lazy refs: FocusController is
constructed first (with neither dep wired), Warp + Observe are
constructed next (with `focus: this.focus`), and the lazy getters
resolve at first request. Same pattern Picker uses for async-attached
layers (`getClouds`, `getLocalGroup`).

Bus events emitted from the controller:
- `'focus'` (Target | null), `'vector'` (Target | null),
  `'planetSystem'` (PlanetSystem | null) — focus state mutations.
- `'focusLerp'` (boolean) — focus-park lerp start / end edges.
- `'cameraMode'` (CameraMode) — from `setFocus`'s observe-cleanup
  branch (focal star changing while in observe mode).
- `'state'` — at every focus mutation + focus-lerp edges.

## FocusTarget contract

Warp, focus-park lerp, mid-Fly recentre, and any future
camera-transition code consume focusable objects through the
**`FocusTarget` interface** (`focus-target.ts`). Instances are built
generically by `FocusController.makeFocusTarget` from the kind's
`FocusableProvider` — there are no per-kind factories. Adding a new
focusable kind (nebula, exoplanet, …) consists of:

1. Declaring the kind's `KIND_TRAITS` row and its module's `focusable()`
   leg (`stellata.focusables` is built from `KIND_ROSTER`, and both the
   traits record and the roster are exhaustive over `TargetKind`, so
   `tsc` fails until both exist).
2. Plumbing pick / click handling for the new kind so its `Target` can
   be passed to `warpTo` / `flyTo`-style entry points.

That's it. The focus mutations (`flyTo`, `setOrbitTarget`, the warp's
`applyFocus`) and the warp internals (`updateWarp`, `finishWarp`,
mid-Fly recentre, pin guard, scale-bar focus tracking, …) stay agnostic
above this seam and do not need to change.

### The interface

```ts
interface FocusTarget {
  readonly kind: TargetKind;         // extend the union per new kind
  readonly idx: number;
  anchorInto(out: Vector3): boolean;        // absolute-space anchor
  localPositionInto(out: Vector3): boolean; // current floating-frame position
  parkRadius(): number;                     // camera-to-anchor at parked pose
  applyFocus(): void;                       // per-kind state mutation, no events
  emitFocusEvents(): void;                  // deferred event family fire
  physicalRadius(): number | null;          // geometric radius (pc) or null when undefined
  chartPlateauDistance(magBright: number): number | null;  // chart-mode disc plateau distance
}
```

| Method | Role |
|---|---|
| `anchorInto` | Input to `FloatingOrigin.recenterTo`. The floating origin lands here when the object is focused, so it must be where the object is DRAWN — a binary member's live position, orbital motion included, never its systemic one. |
| `localPositionInto` | Per-frame `camera.lookAt(...)` source during warp Fly. Also used by overlays that project the object's position, and as the warp's source-`A` / dest-`B` derivation in `warpTo`. |
| `parkRadius` | The warp computes `pStart` / `pEnd` as `anchor − travelDir · parkRadius()` for source and destination respectively — symmetric across both endpoints. |
| `applyFocus` | Writes the focus `Target` slot (cross-kind displacement is structural), applies the provider's `orbitFloor`, and attaches or detaches the planet system per its `planetSystemHost`. One shared implementation for every kind. **No events fire.** |
| `emitFocusEvents` | Fires the deferred `'focus'` emit (kind-tagged Target payload) then `'state'`. Called from `finishWarp` after the camera lands. |
| `physicalRadius` | Geometric radius in parsecs, or `null` when the kind has no single radius (clouds — ellipsoid axes don't reduce to one). Consumed by arrival curves that need angular size — the hybrid curve's inner regime uses `θ = R/d` for the close-approach smoothstep. Kinds returning `null` silently fall back to a log-d profile. |
| `chartPlateauDistance` | Camera-to-anchor distance at which the chart-mode disc plateaus at `uChartDiscMaxPx`, given the current `uChartMagBright` threshold. Returns `null` when the chart-mode treatment isn't a magnitude-driven disc (clouds → isobar contour). Used by `updateWarp` to pivot Fly → phase 3 early when chart mode is active and the destination disc would stop growing perceptibly. |

The applyFocus/emitFocusEvents split is what lets the warp's mid-Fly
recentre mutate focus state at the trajectory midpoint without firing
UI-visible events ~half a warp duration before the camera actually
arrives — events settle in lock-step with the landing.

### How the warp consumes it

`WarpState` carries `source: FocusTarget` and `dest: FocusTarget`. The
warp animation reads geometry via the interface methods and mutates
focus state via `dest.applyFocus()` (mid-Fly recentre) and
`dest.emitFocusEvents()` (`finishWarp`). No `destKind` switches exist
anywhere in the pipeline: `FocusController.makeFocusTarget(target)`
binds the kind's provider legs to one (kind, idx), and `applyFocus` /
`emitFocusEvents` are single shared implementations reading the
provider's `orbitFloor` / `planetSystemHost` data legs.

## FocusableProviders — the kind-agnostic geometry registry

`FocusableProviders` (`focus-target.ts`) is a mapped type EXHAUSTIVE
over `TargetKind` — **adding a focusable kind without a provider fails
`tsc`**, the same compile-time contract `FocusCardProviders` and
`KIND_TRAITS` carry; `focus-target.test.ts` pins all of them with
`@ts-expect-error`. Each provider holds every per-kind leg the
kind-agnostic code dispatches through: `focusable` (whether the object
may take focus at all — `FocusController.locateFocusable` refuses every
entry, `flyTo` / `setOrbitTarget` / `makeFocusTarget`, on false, so the
geometry legs stay truthful for an object that answers it; kinds whose
every loaded object qualifies share `EVERY_OBJECT_FOCUSABLE`), `anchorInto` (absolute recentre
anchor), `localPositionInto`, `focusParkDistance` (the landing distance
of every park), `orbitFloor` (the manual-zoom floor a focus applies),
`arrivalRadiusPc` (angular-size ease input; null → log-d fallback),
`renderedSizePx` (overlay chevron / silhouette sizing),
`peakDiscSizePx` (the opaque disc at its pulsation peak — the focused-object
arrow fade's coverage bound, `Stellata.getFocusedDiscRadiusPx`; 0 for the
soft kinds, which draw no opaque disc),
`chartPlateauDistance` (warp chart-mode pivot; null → no chart disc),
and `planetSystemHost` (which star's planet system attaches; null →
detach). Hard/soft and moving membership are NOT provider legs — they
are declared data in `KIND_TRAITS`, readable without the registry
(`isHardTarget` is the predicate).
The registry is constructed once in `stellata.ts` (exposed as
`stellata.focusables`); lazily-attached layers are read through
closures, so attach cycles need no re-registration. Every kind supplies
its row via its module's `focusable()` leg, collected over `KIND_ROSTER`
by `collectFocusables()` (`src/client/kinds/README.md`); the record type,
and its exhaustiveness, stay here. Overlays and
pickers dispatch `focusables[target.kind].<leg>(target.idx)` instead
of per-kind shell methods.

**User-facing interaction affordances are kind-generic — never
special-case any kind in UX behaviour.** An object is an object: it
sits at coordinates and observes the general rules of the click state
machine, focus, POI pinning, the distance vector, Esc, observe, and
warp, all of which operate on `Target`s. Every kind — current or
future — joins by implementing the existing contracts (FocusTarget,
provider legs, `PoiStore.pinnable`), with zero interaction-layer
edits; a per-kind branch in the shell or the input FSM is a
review-blocking defect, whatever the kind.

**Internal star-only mechanisms stay guards, not provider legs.** The
binary orbital ride and `uPinFocusToCenter` guard on
`getFocusedStar()`, which returns null for every non-star kind — so
kind N+1 passes through them untouched. A mechanism gains an optional
provider member only when a second kind actually implements it; the
moving-focal ride is the worked example — added for planets as the
analogue of the binary ride, and when probes arrived they needed only
a provider leg and a `moving: true` trait, no ride of their own.
Don't add speculative capability methods before the second kind.

## Hard kinds — star, planet, probe

The three **hard** focus kinds all recentre the floating origin onto the
object and drop `controls.minDistance` to a per-object physical floor;
clouds, LG objects, and boundary shells stay **soft** (no recentre, no
floor change). Membership is declared per kind in `KIND_TRAITS` and
lifted to the type level from there: `HardKind` maps the record's
`hard: true` rows to their kind tags, `HardTarget` is a `Target` pinned
to one of them, and `isHardTarget` is the predicate that narrows to it
— never spell the membership out at a call site, and never restate it
as a second union.

One generic pair serves every hard kind: `focusHardTarget` (the flyTo
leg — `focusStar` is its star-index shim) and `setHardFocus` (the
setFocus-analogue: observe bail-out, recentre onto the provider's
`anchorInto`, `orbitFloor` drop, `planetSystemHost` attach,
pose-preserving target snap). Both take a `HardTarget` and share
`parkOnFocalTarget` — the same lerp-in / snap / stay-put ladder the soft
leg runs, differing only in its `bidirectional` flag — so a fourth hard
kind supplies only its provider legs and traits row. The one star-only
branch: a star focus runs through `setFocus`, whose float64 live position
(`starLiveAbsoluteInto`: the orbit walk's replay for a pair member, the star
frame's position otherwise) the provider's buffer-read leg can't replace.
The star provider's `anchorInto` reads the same accessor, so a warp's
mid-flight recentre lands on the drawn star too — see [Pin-to-center](#pin-to-center-upinfocustocenter). Displacing a
non-star hard focus — `setFocus(null)`, a soft kind, or Esc — runs the
same detach side effects a star unfocus does (floor clamp to
`min(GLOBAL_MIN_DIST_PC, eye)`, planet-system detach).

Everything the controller reads for a focus — focal local position,
park distance, orbit floor, planet-system host — dispatches through
`FocusableProviders`, not through a per-kind field reference. A test
harness that stubs one of those legs is therefore answering for the
field, which is exactly the bug `focus-controller.test.ts` wires its
hard-kind + shell legs to real fields to avoid.

- **Planet floors/parks** come from `star-physics.ts`:
  `minOrbitDistForPlanet` (the same 90 %-fill solve stars use) and
  `parkDistForPlanet` (a 30 %-fill solve — purely angular, no 1 AU term,
  because a planet is a dim reflected-light body whose park has to
  actually show the disc).
- **Probe floors/parks are fixed distances, not solves.** A probe marker
  is a fixed-pixel glyph with no disc to fill, and a metre-scale
  spacecraft solve lands inside the near plane — see
  [Park distance is set by the near plane](../../solar-system/probes/README.md#park-distance-is-set-by-the-near-plane-not-by-the-spacecraft).
- **Host-derived state stays alive.** The planet kind attaches the
  HOST's planet system (orbit rings, heliopause, labels) exactly as the
  host's own star focus would; probe focus attaches Sol's for the same
  reason (the rings are what make a flythrough planet pass legible).
- **Observe anchors.** All three hard kinds are valid observe anchors
  (`getFocusedHardTarget`); the focal-body hide dispatches per kind
  through `setFocalBodyHidden` in `stellata.ts`.
- **No shader pin.** `uPinFocusToCenter` is a star-instance pin; the
  moving kinds are kept under the camera by the moving-focal ride
  (`focal-ride/README.md`) instead.

## Focus-park lerp

Click-focus doesn't teleport. The lerp lives here as the generic
`parkDistance(...)` + `newFocusLerpFrom(...)` + `tickFocusLerp(...)`
trio; every kind composes the same primitives through its provider's
`focusParkDistance`, and future focusable kinds plug in the same way.

`parkOnFocalTarget` is the single park-or-stay ladder both `flyTo` legs
run, taking `bidirectional` for the soft-kind rule below:

- **`eyeDist <= parkDist` → stay put (hard kinds only).** Camera
  doesn't move; only `controls.target`, `controls.minDistance`, and
  focus state update. You can sit close to a star, so a re-focus
  shouldn't yank the camera back out.
- **`eyeDist > parkDist` → lerp.** Camera position lerps from
  `fromPos` to `toPos = target + (eye-direction × parkDist)` and
  camera orientation slerps in parallel from `fromQuat` to a
  quaternion that looks at the target from `toPos` **with the launch
  `camera.up`**, the navigate roll authority — so the end pose keeps the
  roll the user flew in with. `tick` then re-derives `camera.up` from the
  landed quaternion before handing back to TrackballControls; skip that
  and the first `lookAt` resolves against a stale up and pops
  ([Captured-endpoint animations](../controls/input/README.md#captured-endpoint-animations)). Both
  interpolations are driven by the same smoothstep, so the camera
  continuously rotates toward the new target as it flies in. Builds
  the lerp **after** the focus mutation recentres the floating origin so
  `fromPos` / `toPos` live in the post-recentre frame.
- **Soft-kind `flyTo` moves to `parkDist` in BOTH directions.** A soft
  focus frames the whole extended object, so it flies OUT as well as in
  — required for a boundary shell the camera sits *inside* (Sol inside
  the Local Bubble / heliopause), where staying put leaves the
  back-face-culled shell invisible. Only a near-exact match (already at
  park) stays put.
- **`opts.animate === false`** (URL restore) bypasses the lerp and
  snaps to the park pose.

`controls.enabled` is **not** toggled during the lerp — the
`CameraStep` dispatch routes through `updateFocusLerp` before
`controls.update()`, so user drag accumulates inside
`TrackballControls` without visible effect until the lerp lands.
Disabling explicitly would race `TrackballControls`' pointerup
handler. Same precedent as the unfocus lerp
(`../observe/README.md`).

The focus-star pin (`uPinFocusToCenter`) is suppressed while the
lerp is in flight — `controls.target` is already on the focal star's
live position in the post-recentre frame, so the pin would otherwise
snap the focal star to NDC origin while the camera is mid-rotation,
making the star appear pasted at screen centre instead of following
the rotation naturally.

`#overlay` (HUD arrows + ring, focus ring, distance vector, POI labels,
etc.) is hidden for the lerp's
duration via a `body.focus-lerping` class — same mechanism the warp
uses (`body.warping`). Stellata fires the `'focusLerp'` event on
start / end edges; `main.ts` toggles the body class. The class reaches
the SVG overlay only — the constellation figure is WebGL line geometry
and draws throughout every lerp (`../../constellation-figure/README.md`).

`cancelFocusLerp` is wired at every site that already calls
`cancelUnfocusLerp` (`focusHardTarget`, `flyTo`, `unfocus`, and the
camera claim every aim, click and warp takes) so a follow-up
camera-changing action can't race the in-flight lerp. Where each site
cancels relative to its refusals is
[The claim-the-camera sequence](../README.md#the-claim-the-camera-sequence).

The per-frame motion (camera position + orientation) delegates to
`../arrival/camera-motion.ts:tickArrival` so focus-park, warp Fly,
and unfocus all share one arrival profile.

## Pin-to-center (`uPinFocusToCenter`)

After the physical-orbit floor (`R / tan(0.45·fovMinor)` for a
Sol-class star) brings the camera to ~5e-8 pc on close approach,
float32 cancellation in the projection chain
(`projectionMatrix * modelViewMatrix * vec4(0)`) drifts the projected
centre by visible pixels even though the focused star is
mathematically at view-origin. Float64 emulation was rejected as too
heavy; instead the star vertex graph exposes a `uPinFocusToCenter`
uniform (`NO_INSTANCE`, -1, = disabled; `../../frame/shared-uniforms.ts`). When set, the shader replaces the projection
chain with `projectionMatrix * vec4(0, 0, -dPc, 1)` for the matched
instance — bypassing matrix-multiply cancellation entirely.
One uniform, a handful of nodes, no CPU cost.

JS-side per frame in the frame loop (`../../scene/frame-loop/`): the
uniform holds `FocusController.pinnedStar()`, or `NO_INSTANCE` when it
is null. The pin engages iff
`focusedStar !== null && cameraMode === 'navigate'
&& (!warp.isActive() || warp.isRecenteredToDest())
&& !aim.isActive() && !focusLerpState
&& controls.target.distanceToSquared(focalLivePos) < 1e-12`,
where `focalLivePos` is the focal star's LIVE local position read from
`_localPositions` (where the star is drawn, orbital motion included). At
focus time the origin is anchored on that same point, so the check starts
as `target ≈ origin`; as a binary member's orbit and space motion carry it
off, the focal-frame ride keeps `controls.target` glued to it.

The `warp.isRecenteredToDest()` clause relaxes the pin guard for the
post-recentre window of warp Fly: after the mid-Fly recentre the
destination is at local `(0,0,0)` and the camera is doing
`lookAt(local origin)` per frame, so pin-to-NDC matches the geometry
`lookAt` is already computing. The shader pin then bypasses any
residual Float32 noise in the projection chain through to
`finishWarp`. The `focusLerpState` clause stays unconditional —
focus-park slerps the camera quaternion through an arc that's not
continuously aimed at the focal star, so pinning would snap-jump it
to NDC origin before the slerp finishes rotating into it.

**Load-bearing invariant:** `controls.target` must equal the focal
star's live local position *exactly* (within 1e-6 pc). Any code path
that engages focus while leaving target at a residual off the star
silently disengages the pin. Residual sources that have bitten this:

1. **Sol's catalog offset.** A record for Sol even `5e-6` pc off
   `(0,0,0)` makes `recenterTo(solPos)` shift target by that much →
   guard fails on first frame.
2. **Float32 truncation on long warps.** `finishWarp`/`focusStar`
   read target from `_localPositions` (Float32Array), then
   `recenterTo` shifts target by a delta computed fresh in
   float64. The two representations of `|AB|` differ by Float32 ULP
   (~`|AB|·1e-7`); for Sol→Rigel (265 pc) that's `~5e-5 pc`,
   comparable to Rigel's arrival endOffset → 30 %-of-screen drift.
3. **Unfocus from close approach.** `setFocus(null)` leaves
   `worldOffset` put (no `recenterTo(0,0,0)`).
4. **Orbital drift of a binary focal.** The focal star moves along its
   orbit, and drifts through space at the exact clock time, each frame; a
   static target would fall off it. The binary focal ride
   ([Binary focal ride](focal-ride/README.md#binary-focal-ride-no-rebase)) translates `controls.target` by the star's
   per-frame change of live position so target stays on the star.
5. **Space-motion re-advance under time scrubbing.** A scrubbed clock
   re-runs the epoch-advance pass, moving a non-orbiting focal star's
   baseline mid-focus. `FocalRides.followEpochStep` translates camera,
   target, and the in-flight transition pose caches by the focal's exact
   space-motion delta from `StarFrame.advanceEpochTo`, in the same step
   ([The epoch follow](focal-ride/README.md#the-epoch-follow)).

**#1 and #4 are closed at the anchor**: `setFocus` recentres onto
`starLiveAbsoluteInto` — the star frame's position for a non-orbiting star,
the orbit walk's float64 replay for a pair member — so the origin lands on
the star as drawn, and camera-from-origin is the eye distance alone. **#2
is closed by the snap** after it: target moves onto the focal's live local
position (`starLivePositionInto`, which the anchor makes ≈ 0) and
`camera.position` shifts by the same delta, clearing target's own float32
residual for every caller of `setFocus`. The per-frame ride then maintains
#4. The live position arrives as a `Late` (binaries land in wave 2): a
focus taken while it is pending — a share link restored off the
catalogue's first chunk is the common case — anchors provisionally on the
systemic position. Once binaries land, `provisionalAnchorInto` answers the
star's live position for as long as the origin still sits on that
provisional one, and the focal anchor policy recentres onto it on the first
frame no camera animation is running
([Binary focal ride](focal-ride/README.md#binary-focal-ride-no-rebase)); the ride's seed frame re-snaps target
onto the live slot.

Limitations: pan moves target away → pin disengages (intentional;
post-pan the focused star isn't at view centre). Doesn't fire in
observe mode or during aim animations. Pin DOES fire during the
post-recentre window of warp Fly; pre-recentre Fly stays guarded
because the focused star is the source, not the destination the
camera is flying toward.

**Where to look:**
- `../../webgpu/star/star-vertex-tsl.ts` — `uPinFocusToCenter` use site.
- `focus-controller.ts` — `GLOBAL_MIN_DIST_PC = 5e-3`,
  `PIN_ENGAGE_THRESHOLD_SQ_PC = 1e-12`, `setFocus` body, `pinnedStar`
  gating rules.
- `../../scene/frame-loop/frame-loop.ts` — the per-frame pin write
  (reads `focus.pinnedStar()`).
- `../../util/url-state/url-state.ts` — `DecodedView.worldOffset`,
  encoder/loader.
- `../../debug/pin-debug-hud.ts` — Pin section in the unified debug
  panel (`debug.panel()`); live readouts with latched directional
  extremes. **Always use this when investigating any "star drifts
  off-screen" report.**
