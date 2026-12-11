# src/client/binaries/ — multi-star runtime layer

Runtime support for binary / multiple-star systems. The loader here
parses `public/binaries.bin` (written by
`scripts/binaries/build-runtime-binaries.ts`) into a typed record-set
that `BinaryOrbitField` walks per frame to apply orbital motion to
star catalog records.

## Subfolders

- `eclipse/` — the per-frame geometric-occlusion dim on a binary's back
  component. Depends on the loader and relation cache here; the one file
  here that imports it back is `binaries-attachment.ts`, which constructs it.
- `orbit-paths/` — `BinaryOrbitPathLayer`, the drawn two-ellipse orbital
  paths of the focused system. Same shape as `eclipse/`.

## Files

- `binaries-attachment.ts` (+ test) — `BinariesAttachment`, the shell's
  `binaries` namespace: everything that exists only once a table is
  attached, from attach to dispose ([The attachment](#the-attachment)).
- `binaries-loader.ts` — parses the v1 `BIN1` format ([Format contract](#format-contract))
  into a `BinariesData` struct: per-pair Kepler elements + `sep_arcsec` /
  `pa_deg` for the static-placement fallback, plus the index maps
  `primaryIdxToRelations` / `secondaryIdxToRelations`. Both are
  **one-to-many** — a star can be the measured secondary of several
  primaries (α Cru C off both A and B).
- `binary-orbit-pure.ts` — Kepler / Thiele-Innes math, no state. Tier 1
  (`evaluateOrbitSkyAU` + `projectSkyToICRS`) gives the full 3D offset
  including the line-of-sight component, so orbits have real depth from
  any vantage; Tier 2 is the galactic-plane fallback
  (`evaluateOrbitInPlaneAU` + `projectGalacticPlaneToICRS`). See
  [Tier mapping](#tier-mapping) for why the fallback costs only the offset's
  *direction*. `orbitNormalSky` is the plane itself —
  `(sin i sin Ω, −sin i cos Ω, cos i)`, the Thiele-Innes basis vectors'
  cross product — static in `t`, so no Kepler solve enters.
- `orbit-relation-cache.ts` — `keplerRelationParams` (the has_orbit +
  finite-elements gate → tier + elements), the per-attach cache builder
  (`buildOrbitRelationCaches`, which adds the baseline
  `R(sep_pa_epoch_jd)`), and the per-frame
  `evaluateOrbitRelationDeltaPc` dispatch, plus `orbitMemberSlots` — the
  ascending slot set the walk can write, which [Partial re-upload](#partial-re-upload)
  diffs. Both runtime fields consume
  it, and so do the hover / focus card formatters
  (`../format/star-companion-format.ts`) — the gate is what stops a card
  advertising Kepler elements for a record the walk refuses to animate.
- `binary-orbit-field.ts` — per-frame position field. `update(t, camera,
  …)` walks `BinariesData.relations` in topological order, applies the
  LOD cascade, and rewrites the active slots of `localPositions` plus
  `compositeSuppress`; `recenter(newOrigin)` updates the cached world
  offset. `relationOffsetPcInto` hands out one pair's rendered `R(t)` as
  the walk placed it — the ANCHOR-relative offset, which for a
  hierarchical outer pair is not the difference of the two slots
  ([Anchor](orbit-paths/README.md#anchor)). The static-frame skip, the `markBaselinesDirty()` contract and
  `cadenceReport` each have a section below.
- `focal-chain.ts` — `focalChainRelationSet(binaries, focalIdx)`: the
  relation-index set on a focal star's slot-chain (focal as primary or
  secondary, plus `parentRelation` ancestors) — the pairs the orbit-path
  layer draws. `slotDependencyRelationSet` is the wider set the walk's LOD
  exemption and `liveAbsoluteInto` read: every relation whose write reaches
  the star's slot ([Walk-active LOD](#walk-active-lod)).
  `innermostRelationOf` is the narrower question — the deepest pair a star
  is itself a member of, ancestors excluded ([Which pair a star rides](#which-pair-a-star-rides)).
- `binary-system-membership.ts` — the multi-star implementation of the
  kind-generic system-membership contract
  (`../system-membership/README.md`): the star-companion graph walk +
  the orbit walk's live composite-suppress verdict, wrapped as
  `membersOf` / `collapsedClusterOf` for the hover roster card and the
  Picker's collapsed-lead resolution.
- `binary-tuning.ts` — `VISIBILITY_HORIZON_PC`,
  `SUB_PIXEL_THRESHOLD_PX`, `ECLIPSE_DIM_TAU_S` named constants the
  fields read and tests pin.
- `binary-relation-fixture.ts` — `makeRelation` / `makeBinaries`, the
  shared test builders.

`ECLIPSE_DIM_TAU_S` lives in `binary-tuning.ts` rather than `eclipse/`
because the tuning module is the one place every runtime constant this
layer reads is pinned by tests.

## The attachment

`binaries.bin` lands in wave 2, after the whole catalogue
([Boot in two waves](../README.md#boot-in-two-waves)), so the orbit walk, the eclipse
photometry and the table they share arrive long after their readers exist.
`BinariesAttachment` holds all three in **one** `Late` cell and hands each
part out as a projection of it (`mapLate`, [Late values](../util/late/README.md)):

- `data` — the table. The star module, the multi-star system membership, ORB
  and the star local cluster read it; `absent` when the artifact is missing.
- `walkedPositions` — which stars the orbit walk places (`walksSlot`) and,
  through `liveAbsoluteInto` bound to the current sim time, where it draws
  them in float64 absolute coordinates. The focus controller anchors the
  floating origin on it and skips the epoch follow for those stars; the focal
  ride is handed the same object.
- `rate` — the binaries' cadence report, the faster of the walk and the
  photometry; still until attached. Every layer anchored on a binary member
  declares it ([Anchored content](../scene/README.md#anchored-content-declares-its-anchors-rate)).

It also owns the two per-star buffers those fields write — composite-suppress
(0) and eclipse dim (1, and reset to 1 on every re-attach) — which the star
pipeline wraps as attributes through `sourceArrays()`, and the orbit-path
layer, whose system rebuilds on every focus change and on every settle.
Every settle, ready or absent, wakes the render gate (`attach:binaries`):
a settled camera draws no frame otherwise, and the pairs would wait for the
user to move.

**The frame order is the entry's**: walk, then the focal ride (the shell's
`rideFocal`, handed `walkedPositions`), then photometry, whose
line of sight reads the camera the ride moved, then the paths. The scene
registry places the entry after every moving-body field and before the
frame's last camera write ([How the shell uses it](../scene/README.md#how-the-shell-uses-it)).

## Format contract

The v1 wire layout — header, record offsets, flag bits, and the
outer-before-inner record order a single forward pass relies on — is
`/src/catalog-format/binaries/`'s, which the writer imports too. The loader
reads every offset and flag from there.

## Tier mapping

The runtime layer reads this artifact under three tier rules (set by
the per-pair flags):

- **Tier 1** (`has_orbit & has_inclination`) — full Kepler +
  Thiele-Innes + sky→ICRS projection. The separation
  `(north, east, radial) AU` at time t projects through the system's
  ICRS (α, δ) tangent basis (radial along the Sol→system direction) to
  ICRS Δxyz. R at the stored sep+PA epoch (`sep_pa_epoch_jd`; J2000
  fallback when the record carries none) is cached per relation both as
  the ΔR baseline and — projected to a float64 ICRS pc vector — as
  `baseDiffPc`, so each frame is one Kepler solve + one add. Pure-visual
  ORB6 orbits carry a ±180° ascending-node ambiguity — the radial
  component's SIGN (which member is nearer at conjunction) follows the
  published node's convention, not an observation.

  **Rendered relative offset = R(t), from the elements alone.** Both
  consumers place the pair's relative offset at `baseDiffPc + ΔR(t)` =
  `R(epoch) + (R(t) − R(epoch))` = `R(t)` exactly. It is never a
  subtraction of two float32 catalog slots: that difference carries any
  WDS/Kepler placement disagreement — interferometric quadrant
  ambiguity, or the tangent-only WDS bake's missing radial term — into
  the rendered orbit centre, and float32-quantises to grid noise for
  tight pairs. That was the displaced-centre bug: the companion orbited
  an empty point and could sweep through the primary once per period
  (Alsephina Ab at 0.562 AU vs apoapsis 0.52 AU). The baked catalog
  position is now purely a static record + the LOD fallback ([Walk-active LOD](#walk-active-lod)). Sub-resolution pairs (WDS ρ 0.000 / unmeasured)
  collocate bit-identically on the primary — a placement choice for the
  fallback, not a runtime signal; they render R(t) around the primary
  like every other pair, no special baseline path.
- **Tier 2** (`has_orbit & !has_inclination`) — Kepler eval with the
  orbit normal forced to the galactic Z axis. The in-plane (x, y) AU
  position rides directly into the galactic XY basis, which
  `GAL_TO_ICRS` then rotates into ICRS Δxyz. Everything except the plane
  is measured: P, T, e, a, ω, q all come off the record, so the period,
  eccentricity and instantaneous separation are real and the cards quote
  them — only the offset's direction is a convention, which is why the
  companion line reads "unknown orbital plane" and not "unknown orbit".
- **Tier 3** (`!has_orbit`) — no per-frame Kepler eval. The companion's
  static placement is already baked into `catalog.bin` by the
  build-time companion-promotion pass (see
  `scripts/catalog/companions/companion-promotion.ts`), so the runtime layer can
  skip these records entirely.

For Tier 1 and Tier 2 the offset is split q : (1−q) between primary
and secondary about the system barycentre — primary moves by
`−q·ΔR(t)`, secondary by `+(1−q)·ΔR(t)`, where q = M_s/(M_p + M_s) is
the mass-fraction stored on each record.

### Which pair a star rides

`innermostRelationOf` answers "which orbit is this star ON", and the answer
is always the **innermost** pair naming it directly. Relations are stored
outer-before-inner with `parentRelation` always below the child's index, so
the highest index naming the star is the deepest one.

Ancestors are excluded, unlike `focalChainRelationSet` — the outer pair
moves the star's whole subsystem, but it is not the orbit the star is on.
Focus Algol Aa2 and that is the tight Aa1-Aa2 pair; focus Ab and it is the
wide Aa-Ab one, about which Aa2's own orbit says nothing.

`starOrbitNormalIcrs` is that pair's plane in ICRS, **whatever tier the pair
is**. Tier 1 projects the sky-frame normal through the system's tangent
basis; Tier 2 answers with galactic north, which is the normal of the plane
`projectGalacticPlaneToICRS` already places that pair's orbit in — so the
frame agrees with the ring on screen rather than with the elements'
provenance. Only Tier 3 declines, having no orbit to answer about.

**The tier is not a gate, deliberately.** Gating on it — Tier 2's plane
being a convention rather than a measurement — is a distinction the user
cannot see: both tiers evaluate Kepler and both draw a ring, so ORB would
appear on one ring and not another for a reason nothing on screen exposes.
Tier 3 draws no ring at all, which is why its no-op is the honest one.
Measured over `binaries.bin`: of 20,843 paired stars, 5,251 have a Tier-1
innermost pair, **872 a Tier-2 one** (these are what a tier gate costs), and
14,720 a Tier-3 one.

The Tier-2 fallback carries no sense of its own — a retrograde orbit is
exactly an inclination past 90°, which is the term that is missing — so it
is always +galactic-north, and it is vantage-independent where a Tier-1
normal is not.

The zero-longitude datum is the same pair's OTHER member: the barycentre
sits on the segment between the two, so the partner's live slot gives the
direction to it and the mass split only sets how far along — which a
longitude datum drops. `relationIdx` comes back with the normal so the
caller reads the partner off that answer rather than resolving the innermost
relation a second time and trusting the two to agree.

The attitude indicator levels on all of it ([Levelling](../attitude/README.md#levelling)
on an orbit).

### Composition with proper-motion propagation

The epoch-advance (`loaders/epoch-advance-pure.ts`) shifts
`catalog.positions` by each star's baked space-motion velocity *before*
`BinaryOrbitField` runs, so the pair's systemic drift is already in the
primary slot this field reads. That ordering holds per frame under time
scrubbing too: the frame loop's epoch step runs at the top of every tick,
rewriting `catalog.positions` + `_localPositions` off the immutable
J2016.0 baseline, and this field's walk then rewrites every member slot in
the same frame — but at the **exact** clock time, in float64, not at the
epoch step's bucket ([Walk-active LOD](#walk-active-lod)). A pair member therefore drifts
continuously while every other star moves in bucket steps, focused or not.
A focused member's camera follows it the same way: the epoch step skips a
walked focal, and the focal ride carries its continuous drift instead
([The epoch follow](../camera/focus/focal-ride/README.md#the-epoch-follow)). The systemic-velocity invariant keeps every
`has_orbit` pair's baked diff constant under the advance, so no cache here
is epoch-keyed. (The one deliberate exception: `baseDiffPc`'s ICRS
tangent basis is built from the primary's attach-time direction — stale
by sub-milliarcseconds over the full scrub range, orders below the
elements' own uncertainty.) Because the walk places a Tier-1/2 secondary
at `primary + baseDiffPc + ΔR(t)` from the **elements alone** (never
`abs[s] − abs[p]`), the rendered relative offset is invariant under the
advance regardless of the members' baked velocities — orbital motion stays
owned by this Kepler layer with no double-counting. The velocity coherence
therefore matters only for **Tier-3 static** companions (skipped here): they
ride their baked velocity directly, so a promoted companion with no own PM
inherits its primary's systemic velocity at build time
(`scripts/catalog/companions/companion-promotion.ts`) or it would freeze at `v=0` and
shear from a drifting primary. Full systemic coherence for *every*
binaries.bin pair — keyed on this file's authoritative resolved pairing
(`planRecords`, `/scripts/binaries/runtime-binaries-pure.ts`) — is deferred
to `stellata-zau1`; until it
lands, the ~950 divergent-velocity Tier-3 wide pairs shear up to tens of
arcminutes at the scrub-range extremes ([Current-epoch star](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t)
positions).

### Focal-frame ride

The walk never rebases a focused member onto the origin; the camera rides
its live position instead, reading `liveAbsoluteInto` below
([Binary focal ride](../camera/focus/focal-ride/README.md#binary-focal-ride-no-rebase)).

## Walk-active LOD

Each frame the walk first resets every relation's primary + secondary
local slots to their unperturbed systemic baseline (then the passes
below ADD orbital perturbation on top). That reset is
`(base + v·Δt) − worldOffset` at the exact clock time, computed in float64
(`writeAdvancedLocal` off the immutable J2016.0 baseline + velocities),
NOT `catalog.positions − worldOffset`: the float32 absolute ULP is ~0.4 AU
at 28 pc, so the rounded-absolute path snaps a drifting system onto that
grid under time scrub, and gives each member of a pair its own independent
rounding. **The reset is the same whether or not a star is focused** —
no member slot ever reads the float32 absolute, so a focused member and
its companions share one precision.

Two filters on top of the instrument's visibility bound gate per-frame Kepler
evaluation:

1. Primary's apparent magnitude vs `drawCutoffMag` — the faintest
   magnitude the current render style draws: the soft-taper kill
   (`uThresholdMag + 0.5`) in colour, the instrument's `uLimitMag` in chart,
   which inherits no exposure state. Gating chart on the live threshold
   drops a pair whose primary chart still draws, and with it the composite
   suppression, so the secondary's own disc pops in at an EV step. Eclipse
   photometry gates on the same cutoff. A [no-light](../star-pipeline/README.md#no-light-stars)
   primary has no magnitude to test, so the pair gates on its secondary;
   with neither member lit nothing it moves is drawn, and it never
   evaluates.
2. Primary's camera distance vs `VISIBILITY_HORIZON_PC` (= 1000 pc).
   Past that the orbit subtends a fraction of a milliarcsecond even
   for wide-separation pairs.

Beyond that, the screen-separation gate fires before Kepler runs:

3. Peak angular separation `a·(1+e)/d_cam_pc · ARCSEC_TO_RAD · pxPerRad`.
   When the worst-case peak is below `SUB_PIXEL_THRESHOLD_PX` (= 1.5 px)
   the relation skips Kepler entirely and sets
   `iCompositeSuppress[secondaryIdx] = 1` — only when both members are
   lit: with a [no-light](../star-pipeline/README.md#no-light-stars) member
   there is one drawn point, not a composite, so it keeps its disc and
   `isCompositeSuppressed` (the hover roster's collapse verdict) stays
   false. The star shader's existing
   off-screen-sentinel block then collapses the disc (mode 1) and core
   depth-mask (mode 2) passes for that instance; the additive glow
   pass (mode 0) still runs so the two near-coincident point sources
   sum brightness correctly under AdditiveBlending.

   The gate still writes the secondary's slot — it collapses onto the
   primary's CURRENT position plus `baseDiffPc`
   (`local[pBase] + baseDiffPc`), dropping only the orbital `ΔR`. This is
   the SAME anchor the active walk uses, so crossing the gate never steps
   the secondary by `baseDiffPc − bakedDiff` — the drop is just `ΔR`,
   itself sub-pixel by the gate's own test. Anchoring on the baked slot
   diff instead would reintroduce a `baseDiffPc − bakedDiff` snap for the
   pairs whose baked placement disagrees with `R(epoch)` (the very
   population this layer renders elements-alone to avoid). This also
   matters for a **hierarchical inner pair**: the shared primary slot
   already carries the parent pair's `−q_outer·ΔR_outer`, so the inner
   secondary must inherit it. Leaving the secondary at its raw reset
   baseline (as the gate once did) detached it from the parent-perturbed
   primary by `q_outer·ΔR_outer` — an AU-scale, super-pixel snap when the
   tight inner pair crossed the gate on zoom-out (Algol Aa2 at ~60-75 AU).

   **Every relation whose write reaches the focal's slot** is EXEMPT from
   ALL THREE gates (horizon, magnitude, sub-pixel) —
   `slotDependencyRelationSet`, precomputed when `focalIdx` changes. That
   is the focal's slot-chain (focal as primary or secondary, plus
   `parentRelation` ancestors) and also any **earlier sibling pair sharing a
   primary** on it: the walk moves that primary by the sibling's split
   before the focal's own pair reads it, so the sibling is part of where
   the focal is drawn although it is no ancestor. A reverse sweep of the
   walk order finds both: a relation counts if it assigns a needed
   secondary (whose primary then becomes needed) or moves a needed primary.
   Their ΔR feeds the focal-frame ride, so it must stay continuous in `t`:
   a gate firing mid-focus would snap the focal to its baseline and jolt
   the camera (the old hard switch step-jumped the partner at a per-system
   camera distance on zoom-out — ~75 AU for Algol's tight pair, ~800 AU for
   Capella's). The set is a handful of relations, so its Kepler solves are
   cheap. Every other relation gates freely — it can't reach the focal's
   slot.

**Static-frame skip.** When the previous `update()` evaluated zero
Kepler relations (everything gated out or sub-pixel-suppressed — the
shipping idle state at any wide view), every buffer write is a pure
function of (camera, slider, viewport, fov, focal), so an `update()`
with identical inputs skips the walk itself. It saves the CPU pass only;
what the frame uploads is decided separately ([Partial re-upload](#partial-re-upload)).
Focal-chain relations are always Kepler-active (they bypass the gates
above), so a focused orbit never skips. `recenter()` and
`markBaselinesDirty()` — the latter reached through the attachment whenever
the star frame rewrites `localPositions` wholesale (epoch re-advance, origin recentre)
— force the next walk, so suppressed secondaries get their `baseDiffPc`
placement re-applied on top of the fresh baselines.

## What the render cadence reads

`cadenceReport(ctx)` prices the pairs the walk animated, off `ΔR`
differenced over the last rendered frame rather than the periapsis peak
the LOD gate holds. `../render-gate/cadence/README.md` owns it.

## Partial re-upload

The walk can only touch the ~6.5k catalog slots that are members of a
Kepler-evaluable relation (`orbitMemberSlots`) — 2% of the rows backing
`iPosition` (~4 MB) and `iCompositeSuppress` (~1.3 MB). Both
attributes flush through a `DirtyItemUploader`
(`../util/attribute-upload.ts`), which diffs those slots against the
previous flush and adds three.js update ranges over the ones whose
float32 bits actually moved. **A frame reproducing the previous values
uploads nothing at all**, so camera motion and a focused binary — neither
of which can satisfy the static-frame skip — no longer re-arm the full
~5 MB. At 1× the walk's Kepler writes are mostly sub-ULP (the median
pair's period is ~48 yr against a ~10⁻⁷ pc position quantum), so what
survives the diff is the handful of short-period pairs and the relations
crossing an LOD gate that frame. Past `MAX_PARTIAL_RANGES` scattered
ranges the whole buffer goes up instead — the fast-scrub regime, where
the data genuinely did move everywhere.

Two rules keep that honest, both because three.js honours a non-empty
range list *over* the full array:

- **A wholesale rewrite must upload in full — `iPosition` only.**
  `markBaselinesDirty()` / `recenter()` mark the next *position* flush
  full: the shell's rewrite reaches every star, not just the member slots
  this uploader tracks, so ranges over the members would strand the rest
  at their old GPU values. The shell's own `onLocalPositionsWritten` goes
  through `uploadFull` for the same reason — it discards ranges a
  previous flush left pending. `iCompositeSuppress` has no writer outside
  this field, so it always flushes partial; forcing it full alongside
  would re-send its ~1.3 MB on every epoch-bucket crossing and recentre,
  which is the fast-scrub regime this exists for.
- **Ranges accumulate until a render consumes them** (the renderer clears
  the list on upload), so a flush appends rather than replacing, and
  falls back to a full upload once the accumulation exceeds the budget.

Both rules hold on the WebGPU boot unchanged, where nothing renders the
attributes this uploader flags: the star layer wraps each attribute's
array as an itemSize-1 storage table and forwards its version and update
ranges verbatim, full-over-ranges included
([Star tables](../webgpu/star/README.md#star-tables--every-per-star-field-is-a-storage-read)). The uploader's stride and
array are therefore always the GPU's, on either backend.

Camera-epsilon and Kepler-chain-aware variants of the static-frame skip
were considered and rejected: while genuinely navigating, the camera
moves far more than any epsilon that would still keep the LOD gates
honest, so neither reaches the regime this diff covers.

## Hierarchical walk

Inner pairs (Algol Aa1↔Aa2 inside Aa↔Ab) walk after their parent in
topological order. Each relation reads the primary's CURRENT
`localPositions` slot as the anchor — for a hierarchical inner pair
that anchor already carries the parent pair's `−q·ΔR_outer`
perturbation. The secondary slot then takes
`local[pBase] + baseDiffPc + ΔR` so the secondary inherits the SAME
parent perturbation the primary carries; the inner pair's relative
offset stays clean of the parent. (`sCoeff − pCoeff =
1` — one formula, one regime — the barycentric split, with no focal
special-case.)

`liveAbsoluteInto` answers where a star is drawn by replaying the walk in
float64 absolute coordinates: it resets each slot the star's
`slotDependencyRelationSet` touches to the exact-time advance, then in walk
order accumulates `−q·ΔR` onto each primary and assigns
`primary + baseDiffPc + ΔR` to each secondary. It evaluates every one of
those relations, which is what the walk does **once the star is the focal**
(all of them are then gate-exempt), so for the focal it equals the written
slot plus `worldOffset` within the float32 quantum — the property the
floating-origin anchor, the focal ride and the pin all rest on
([`camera/focus/README.md`](../camera/focus/README.md)). For any other star it is where the walk
will draw it once focused; the slot can lag it while a gate holds one of
those relations, by the sub-pixel `ΔR` that gate drops. For a star no orbit
relation writes it answers false, and the star frame's position is the
answer.
