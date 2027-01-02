# Render rules — what every layer owes the frame

General render, performance and architecture rules that apply to any
layer Stellata draws, present or future. A rule lands here when it is
true of every layer, not one; a layer's own README carries what is
specific to it, and `authoring-patterns.md` carries write-time process
(how to author the diff, not what the frame must do). Each rule states
**Rule / Why / How to apply / Where it is enforced or measured**.

Every rule below is evaluated **per frame, from the live vantage and the
live exposure**. [Camera-anywhere, any-epoch](/AGENTS.md#camera-anywhere-any-epoch--a-mental-model-rule) forbids the
design-time shortcut "from Sol, today, this rounds away"; the rules here
are the opposite move — the frame itself decides, each time it is drawn,
what can and cannot reach the display, and skips only what provably
cannot. The complementary upper bound is [Defer detail until zoom affordance](/SCIENCE.md#defer-detail-until-zoom-affordance):
do not add detail the user can never get close enough
to see.

Two measured facts frame everything below (`src/client/debug/frame-cost/
passes/README.md`, five vantages, 6.774 Mpx, Chrome): the frame is fill-bound —
linear in pixels — and the largest costs are passes that touch every
pixel whether or not anything visible is in them. Doing less work per
pixel and skipping work that cannot reach a pixel is the whole programme.

**Before pushing a render-path change, run `pnpm run check:pipelines` on
the real GPU (no `--software`)** against the dev server. It boots every
canon vantage and fails on any pipeline the device rejects — a class tsc
and vitest cannot see. No CI job runs it until stellata-uadc.79
([WebGPU pipelines compile](/scripts/perf/pipelines/README.md)).

## 1. Draw at visible count, not catalogue count

**Rule.** An instanced population feeds its draw a compacted index of the
instances that can reach the display from this vantage — never the
whole catalogue with the invisible members culled inside the shader.

**A population drawn as one object per member owes the same test per
member**, whatever its size: each frame the layer asks [§ 2](#2-contribution-gated-liveness)'s
question of every member and hides the ones that cannot change a pixel.
The view test is three's own per-mesh cull where the mesh's transform alone
places it, floating-origin offset included.
The layer-level verdict is no substitute, since one legible member holds
it open for all the rest. Where a member draws two things, each gets its own
test on its own extent.

**Why.** A vertex that early-outs still ran. Issuing the full catalogue
count every frame, the mag prefilter's ~30-instruction exit still cost a
measured ~9 ms pixel-independent floor in the main pass at the default
view (the dpr 2 → 0.5 scaling run recorded in stellata-8cg.1's notes). Three.js
frustum culling is off on nearly every layer (`frustumCulled = false`), and
has to be wherever per-instance attributes or a vertex stage place the
geometry: the bounding sphere three would test does not know where it
lands — so such a population out of view still pays its full vertex floor
unless it compacts.

**How to apply.** Any population past roughly ten thousand instances
computes a visible index once per frame and draws that: a compute pass
that compacts the visible list and issues an indirect draw, so the GPU
never sees the catalogue count. A CPU frustum test plus a magnitude
window over the population's own distance-sorted index is the cheaper
form where a compute pass would not pay for itself
([`forEachStarNearCamera`](/src/client/star-pipeline/star-frame/README.md#foreachstarnearcamera--sorted-distance-binary-search-window)
is the existing binary-searched window).
A reorder
that changes instance identity must sweep every consumer of the old
order (picker sorted arrays and binary relation indices are index-
coupled; URL-state references are not).

**Where.** The per-member form is the molecular clouds
([Which clouds draw](/src/client/molecular-clouds/README.md#which-clouds-draw)).
The shipped star layer is the compute form:
`src/client/webgpu/star/compaction/README.md` — a per-frame kernel over
the catalogue lists each tier's survivors and the three star draws are
`drawIndexedIndirect` at those counts, the vertex stage reading every
per-star field out of storage tables at the resolved index. Priced by
the Tier 2 pin before and after.

## 2. Contribution-gated liveness

**Rule.** Every scene layer declares, per frame, whether it can put a
display-visible pixel on screen from this vantage at this exposure. A
layer that cannot skips its draw and its per-frame update.

**Why.** This is the layer-level twin of the per-star vertex-stage
collapse (rule 4). Layers pay their draw and their CPU update from every
vantage, and with frustum culling off (rule 1) a layer behind
the camera, a shell subtending a fraction of a pixel, or an emitter whose
peak is under the display floor all cost what they would cost if they
were filling the screen. Each adopted gate started as exactly this test
done ad hoc, inside the layer's own update where nothing could audit it:
the star core mask drew only when some star subtended
`RESOLVED_DISC_MIN_PX`, the planet mesh hid at
`meshFadeFromPhysPx(physPx) <= 0`, the galactic disc set
`visible = false` at zero faded opacity, probe markers gated on
`isFeatureLegible` over the fleet extent. What the contract adds over
each is the elided update, the cadence pass-over, and a census.

**How to apply.** Four admissible tests, all physical — never a distance
band keyed on where Sol is:

1. **Frustum.** The layer's bounding volume, in the renderer-local
   frame, lies wholly outside the view frustum.
2. **Legibility.** The layer's projected extent is too small to show
   anything. For an annotation that is the shared legibility floor: `isFeatureLegible(sizePc, distancePc, pxPerRad)`
   against `FEATURE_LEGIBILITY_MIN_PX` (`util/orbit-line.ts`), with
   `angularDiameterPx` (`camera/controls/star-geometry.ts`) as the
   projection. Do not write a second projected-size helper — but a layer
   whose own threshold is *stricter* than the shared floor must use that
   instead, or the test rejects frames the layer still has work on (the
   core mask stamps down to `RESOLVED_DISC_MIN_PX`; the planet mesh gates
   at `TEXTURE_PREFETCH_PX`, below even its own 1 px crossfade floor,
   because its update is where that texture fetch starts). One helper, not
   one constant — and gating looser than the layer draws is always
   admissible, since the test may only ever dim. Something physical, which
   can show at a size no annotation reads at, is tested against
   [the visible step](/src/client/visible-step/README.md) instead.
3. **Opacity.** The layer's own authored, distance-faded opacity has
   reached zero (the galactic disc's early-out).
4. **Brightness.** The layer's brightest pixel at the live exposure
   encodes under half an 8-bit step — the extended-source form of
   `emitterPutsInkOnScreen`, i.e. its peak surface brightness is more
   than `TOE_BLACK_MAG` past the live extended threshold
   (`extendedThresholdSbTsl`, 22.0 mag/arcsec² at the shipped
   instrument, [Extended sources](/src/astro-core/emission/README.md#extended-sources--two-solid-angles-one-write-tail)). Skipping an
   emitter on this test removes its share from the exposure statistic,
   which eases the cut, which brings the emitter back — so the skip is
   admissible only under two rules: the emitter must be invisible at the
   exposure that will obtain *without* it, and that exposure shift must
   be under `VISIBLE_STEP_FLOOR_MAG`. [§ 3.5](/docs/science-hdr-pipeline.md#35-skipping-a-diffuse-emitter-the-display-cannot-show--the-share-bound) is
   the derivation; `hdr/exposure/visibility/emitter-visibility-pure.ts`
   (`brightnessSkip`) is the one implementation, and the Milky Way band
   and the Local Group pair are its two users. Unlike the geometric
   three this reason is not a function of camera pose, so a layer taking
   it owes the wake argument [A skipped layer reports nothing](/src/client/scene/contribution/README.md#a-skipped-layer-reports-nothing)
   enumerates.

"Prefilter with the bound, decide with the predicate"
([What "visible" means to a pick path](/src/client/hdr/exposure/visibility/README.md#what-visible-means-to-a-pick-path)) holds
here too: the layer test is the conservative bound side, and it must
only ever *dim* — a layer the bound admits may still draw nothing, a
layer it rejects must be one that could not have drawn.

**A layer that skips must reset every dirty-track sentinel on the way
out** ([Sentinel-init](authoring-patterns.md#sentinel-init-for-dirty-track)), or it holds stale state
and refuses to repaint when it becomes visible again. `FresnelShell`
starting `permitted = false` so it agrees with its constructor's
`group.visible = false` is the worked example
(`fresnel-shell/fresnel-shell.ts`).

**Where.** `SceneLayer.contribution`, beside `timeBehaviour`
([Declaring what a layer can put on screen](/src/client/scene/contribution/README.md#declaring-what-a-layer-can-put-on-screen) — a
required discriminated union, because an omitted hook reads as an answer
and the failure it prevents is silence). The registry runs the test and
skips the update; the layer hides its groups.
`tests/cadence-layer-declarations.test.ts` pins the census, and
[Which layers are gated, and which refused](/src/client/scene/contribution/README.md#which-layers-are-gated-and-which-refused) carries the
roster — including the three layers that took a verdict of `'always'`
with an argument rather than by omission.

## 3. Reduced-resolution additive sums for band-limited emitters

**Rule.** A smooth extended emitter whose structure scale is far above
the pixel may render at the resolution its own summation kernel implies,
into an additive-sum target, upsampled once bilinearly — with every
non-linear operator (knee, tone map, dither) applied *after* the sum.

**Why.** The band, the Local Group emission and the cloud absorption
write the HDR target's diffuse attachment, and the resolve averages that
attachment over the rod-summation patch of about 13 arcminutes before
compositing (`hdr/summation/README.md`). Anything a reduced-resolution
render loses, that average was already removing — provided the upsample
happens before or inside the summation. The band is pure fill: it priced
at 36–60 % of frame across the canonical vantages and scaled 7.2× with
pixel count while a 50°→120° FOV change made it *cheaper* (the
cross-vantage sweeps in stellata-8cg.18's notes). Early-z buys nothing
here, because no occluder sits in front of most band pixels.

**How to apply.** The sum is what is bandlimited, so keep it linear all
the way to the upsample: rgb and the scalar the knee runs on are stored
raw, and the knee is applied to the *summed* field. Attachments of one
render target must share dimensions, so a reduced-resolution emitter is
a separate pass and target — which also removes an attachment from the
main target, and the main target's extra attachments priced at 53–86 %
of frame (the HDR-chain decomposition in stellata-8cg.23's notes), so
that side effect may be the larger prize. Depth tests
against foreground occluders blur at the reduced edge; the exposure
statistic those emitters write needs its own path. Whole-frame
downscaling is **not** this rule — it degrades resolved content, and
the standing ruling is that it reads as garbage; the adaptive-quality
epic stays optional.

**Where.** stellata-8cg.4 (reopened) is the design gate; visual sign-off
is a browser decision, never the perf runner's.

## 4. Invisible is not free

**Rule.** Bound the cost of an invisible instance in the vertex stage,
and the cost of an invisible layer at the draw (rule 2). Never assume a
fragment that writes nothing was free.

**Why.** A fragment that writes nothing still rasterises its quad and
pays read-modify-write blend bandwidth on every attachment its pass
opens; at a deep adaptation cut that is most of the star field, and the
statistic-attachment write row measured about half of the default-view
frame. The vertex-stage collapse (a star past the glow taper becomes an
off-screen sentinel; one below the display floor shrinks to a
`uSizeMin` quad while its flux integral is preserved) cut the Sol frame
2.5–3.1× — and the write row's *share* did not move, because both
attachments scale with quad area. That is the doctrine in one number:
shrinking what is drawn is the lever; drawing it invisibly is not.

**How to apply.** Per instance: sentinel out exactly at the same bound
the fragment stage uses (the live threshold, so the EV trim moves both
together), and collapse the kernel — not the star — under the display
floor derived from half an 8-bit step with a stacking margin. Per layer:
rule 2. The display floor is derived once
(`star-pipeline/collapse/glow-collapse-pure.ts`); a second derivation of
it anywhere is a drift point.

**Where.** `src/client/star-pipeline/collapse/README.md` is the star
instance and the durable argument; the frame-cost canon carries the
measurements.

## 5. Flux-conserving aggregation for point populations

**Rule.** A level-of-detail stand-in for a group of point sources
deposits exactly the light of the members it replaces — summed flux,
flux-weighted colour, one extinction column — and is used only when the
group's angular extent is below the legibility floor.

**Why.** Below the legibility floor the eye cannot separate the members,
so a stand-in that conserves flux and colour is invisible as a
level-of-detail change; above it, it is not. This is what lets the drawn
instance count stop tracking the catalogue count (rule 1) as the
catalogue deepens (stellata-cns, ~1.25 M rows at V ≤ 11).

**How to apply.** Index the population spatially (a tree splitting space
into eight cubes per level, holding member IDs — never positions, which
are CPU-side and epoch-advanced), carry per node the summed flux and
flux-weighted colour, and choose the cut each frame by walking from the
root and refining only nodes whose projected extent exceeds the floor,
under an instance budget. One extinction column per stand-in is
admissible when the dust gradient across the node's angular size is
below the display floor — state the vantage and the epoch when claiming
it. Epoch drift over the clock's ±5000 yr range is sub-parsec for the
whole catalogue (Barnard's star, the fastest, moves about half a parsec),
so pad node bounds by the catalogue's maximum displacement at build
time, or rebuild the index past a threshold; do not let a drifted member
be culled at a node edge.

**Where.** Design bead stellata-cns.1.1; the HDR peak of a stand-in
comes through `pointSourcePeakTsl` from the summed flux, and the
extinction prepass provides one texel per stand-in.

## 6. Depth is a pipeline property

**Rule.** No new static fragment-depth write anywhere in a pipeline; a
depth contract is satisfied by removing writes, never by adding draws;
draw count per subsystem is part of the contract. The allowlist is empty, and
an addition to it is a pipeline giving up early-z.

**Why.** Any static `frag_depth` write disables early-z — the hardware
skipping a pixel's shading when it is already known to be hidden — for the
*whole* pipeline, not the branch that needed it, and WGSL has no
conservative-depth qualifier. A layer that answers "one program per pass"
with a second draw over the same <!-- count:build-catalog/recordCount k2 -->980k<!-- /count --> instances pays a whole extra
per-corner pass for what a removed write buys for nothing.

**The one addition the rule does not refuse: a depth-only draw that BUYS
early-z.** The clause above forbids answering a depth *ordering*
requirement with another draw; a stamp that pays one depth-only draw to
stop a later pass shading at all is the opposite trade, and it is
admissible **only priced** — it moves the draw count, so it owes Tier 2
([Perf pin](/RELEASING.md#perf-pin)) and the win has to resolve against the band
at the vantage it is claimed for. Two hold the `renderOrder −4` slot on
that argument: the star core mask, and the planet depth pre-stamp
(`src/client/solar-system/planets/depth-stamp/README.md`). A third owes
the same measurement, not the same precedent.

**How to apply.** [Early-z](/src/client/webgpu/README.md#early-z--the-star-layers-depth-honest-redesign) is the
authority for the star layer's depth-honest design and stays so.
`tests/tsl-frag-depth.test.ts` holds the allowlist at empty and fails on
any depth write.

## 7. One writer per buffer per submit

**Rule.** A GPU buffer that stellata writes itself is written at most
once per submit, or it is given per-draw slots.

**Why.** `GPUQueue.writeBuffer` is a queue operation: every write in a
frame lands before any command recorded in that frame's submit executes.
So N draws that share one uniform or storage buffer, each preceded by a
`writeBuffer`, all read the *last* bytes written — the first N−1 draws
render with the wrong data and nothing reports it. The hazard lives
*within one render call*, where every draw of the scene shares one
submit; separate `renderer.render` calls are separate submits (rule 8),
which is a cost, not a protection. Three.js's own material uniforms are
per-object and unaffected; the exposure is in anything we write directly.

**How to apply.** Per-draw buffers, 256-byte dynamic-offset slots within
one buffer, or a per-view ring sized to the number of draws sharing a
submit. Design this into any storage-buffer path before it exists: the
compute prepass (stellata-0it.15, storage buffers indexed by
`instance_index`), the binary-orbit delta upload, and any raw WGSL
kernel. Related validation trap, already guarded in
`debug/gpu-timing/README.md`: `mapAsync` on a buffer with a pending copy
in a not-yet-submitted encoder fails — defer the map to a microtask
after the submit.

**Where.** [One writer per buffer per submit](/src/client/webgpu/README.md#one-writer-per-buffer-per-submit) carries
the backend mechanics and what the audit of the two existing designs
found: nothing outside three writes a GPU buffer today, and an attribute
moved to a storage buffer loses the `itemSize` and `array` its uploader
cached.

## 8. Submits and passes are costs

**Rule.** Count render passes and queue submits per frame before
splitting any pass for attribution or convenience, and price a pass
fold before building it: on this hardware the boundary is cheap.

**Why.** On the WebGPU backend each `renderer.render` call is its own
command encoder and submit, and so is `renderer.clearDepth()` — three
encodes a clear as an empty render pass with every attachment loaded
and stored. A pass boundary on a tile-based GPU (Apple silicon shades
the screen in small tiles held in fast on-chip memory) is where the
target goes out to main memory and back. Measured, 2026-09-05, headless
Chromium on an M4 at 4.096 Mpx, wall clock (arms 12 and 13,
stellata-0it.37 notes), over the three-attachment HDR target plus its
float depth: **0.1 ms** for one extra empty pass at Earth close approach
(resolved, bracket 0), and **0.1 ms for four of them** at Sol
(unresolved, and that is the bracket — so a bound on the four together,
not a reading). Sol's bound per boundary is therefore an order under
Earth's resolved figure. Whether that gap is the vantage — Earth is the
one canon vantage where the reduction chain draws under the pin — or the
four clears coalescing is untested; [How to apply](#8-how-to-apply) says what not to
conclude from it.
**Either way the boundary is not paying a full store-and-reload.** Those
attachments hold ~115 MB at this buffer, and moving them out and back
across an M4's memory bandwidth is of the order of 2 ms — an order above
what the row reads, so the tile store is partial, deferred, or elided,
not the round trip the tile-memory model suggests.

**Counts** (stellata-0it.37, arm 4, same machine and buffer): the
steady-state WebGPU frame is 4 render passes on 4 submits wherever a
local cluster is active — main, the local pass's depth clear, the local
repaint, the resolve — and 2 render passes on 2–3 submits where none is
(mw50 2, mw120 and LG 3, and unstable between dwells). **What gates the
extra two is the cluster, not the exposure cut**; Sol and Earth carry
both, so the counts alone cannot tell them apart. A readback frame adds
2 submits (the exposure copy, no pass) and, at Earth alone under the
exposure pin, the 6 reduction-chain passes on 6 more submits.

<a id="8-how-to-apply"></a>**How to apply.** Read every add-a-pass or fold-a-pass proposal against
the `emptyPass` row ([The roster](/src/client/debug/frame-cost/passes/README.md#the-roster))
at the vantage in question and against the frame it
lands in.
At ≤ 0.5 ms a boundary, folding the local pass's depth clear into the
repaint saves under 2 % of a Sol frame, and stellata-8cg.48 (4×4
reduction) removes under one pass per frame amortised — its case is
intermediate bandwidth, not pass count. A pass that draws is priced by
what it draws, not by its boundary. One empty pass often falls under
`bracketMs` and the row then does not resolve; `--empty-passes N` buys a
tighter bound on N boundaries together. **Quote that total, not a
per-pass division** — dividing assumes the boundaries add, and N
consecutive `clearDepth()` calls with nothing drawn between them are the
shape a driver may coalesce. Nothing has tested it: at both counts run so
far the row was a bound, and a small linear cost and a coalesced one look
identical from a bound. `--empty-passes 16` at Sol separates them (linear
resolves near 0.4 ms; coalescing stays pinned near 0.1).

**Where.** The counts and the floor are stellata-0it.37's notes, which
name the `.perf-runs` file each arm wrote. The
instrument is [The roster](/src/client/debug/frame-cost/passes/README.md#the-roster).

## 9. Measurement canon

**Rule.** Wall clock is the total; GPU slots are attribution. Only a
differential prices a pass. Every renderer-touching PR states its
measured frame cost — the cost of a feature is known before it merges,
not discovered in an audit. The statement goes in the PR's `## Perf`
section, and what it has to be worth is the tier the diff earns
([Perf pin](/RELEASING.md#perf-pin)): a reachability argument where no per-frame
code is reachable, a two-vantage `--against-pin` table where per-frame
code moved, the full `--against-pin` table and a re-taken pin where
passes, buffers, draw counts, the catalogue or the instrument did. A `debug.priceFrame()` differential
at the canonical vantages is what explains a row that moved.

**Why and how, as a list — each line has been paid for:**

- **Only `gpu.frame` differentials price a pass.** Disable the pass,
  re-dwell, difference the medians. Per-pass timer scopes over-attribute
  on tile-based GPUs: consecutive passes retire concurrently, so each
  scope reports the shared interval and a sum bills it once per pass —
  per-pass numbers are ordinal at best, never additive, never converted
  to a frame rate. `debug.priceFrame()` automates the differential
  (`debug/frame-cost/README.md` owns the gates `noiseMs` / `bracketMs`
  and how to read a row; `debug/frame-cost/passes/README.md` owns the
  roster).
- **The whole-frame comparison reads GPU work at a fixed clock, and CPU
  work beside it, never one frame time that conflates them.** Under the
  dwell's default GPU pacing the GPU never idles and its clock holds max, so
  the frame row gates on throughput (wall ÷ frames), the main thread's time
  per tick is its own `|cpu` row, and a context whose CPU share passes 80 %
  is refused as CPU-bound
  ([CPU and GPU, apart](/scripts/perf/dwell/README.md#cpu-and-gpu-apart)).
  Paced on rAF instead, an idle GPU's clock falls until the frame fills the
  interval, so the GPU-stream p50 gates there and reads work over a clock
  the governor chose ([Pacing](/scripts/perf/dwell/README.md#pacing)), and
  wall time is quantised to the refresh interval — its median sits on a
  multiple of it whatever the frame costs. Either way this is the frame's
  own span, not a per-pass slot — attribution is still a differential
  ([Perf pin](/RELEASING.md#perf-pin)).
- **`gpu.frame` is the render passes; compute passes are their own row.**
  three keeps a timestamp pool per pass type, and `gpu.frame` sums the
  render pool alone — the meaning every pin row and archived dwell carries.
  The compute pool (the star compaction every frame, the extinction
  prepass on recompute frames) is resolved in the same cycle and lands as
  `gpu.compute`, gated by the pin under its own key, on its vantage's own
  statistic and floor, tighter than the frame's at all five — the p10 or
  the dear mode's median by vantage, because that stream holds two overlapping modes
  whose share varies between runs of identical code
  ([The compute row](/scripts/perf/pins/README.md#the-compute-row)). Never
  sum the two into a frame total, and never read a compute dispatch off
  the frame row: a kernel that moved work out of a render pass shows as
  the frame falling and the compute row rising, and only the pair says
  whether the frame got cheaper. A vantage whose reading does not reproduce between cold
  runs is recorded and left to the ceiling instead; `lg` is that vantage
  on an rAF-paced pin, which makes the Local Group the one layer such a pin
  table cannot price. GPU-paced, lg reproduces and its row gates
  ([Ungated vantages](/scripts/perf/pins/README.md#ungated-vantages)).
- **Absolute numbers do not reproduce; ratios at the same buffer and the
  same clock do.** The frame is linear in pixels, so `bufferMpx` is
  stamped on every row and only same-buffer tables compare. `method`
  (`timer-query` / `timestamp` / `raf-delta`) is stamped too and never
  compared across; `raf-delta` is the one clock every browser and
  backend share, so a cross-backend table pins it.
- **Exposure is pinned for the sweep**, because every pass that writes
  the statistic attachment is an input to the exposure — unpinned, a
  toggle changes what the frame draws and the row prices a different
  scene. `baselineLimitMag` / `disabledLimitMag` must agree.
- **The instrument drifts** — Apple-silicon clocks ramp under load — so
  baselines are bracketed either side of every disabled dwell and
  differenced against their mean.
- **Chrome quantises WebGPU timestamps to 65,536 ns** (2¹⁶; pinned over
  310 samples). A differential under that is a bucket, not a result. A
  granted `timestamp-query` feature can still resolve garbage; the boot
  probe's verdict, not the grant, decides which clock a run gets.
- **Never compare headless to headed**, Safari-under-inspector to
  anything (the dev-server fan-out runs ~50× slower there), or a
  production build to the dev server.
- **The perf runner is human-armed and reads clocks only.** It never
  takes a pixel readback and is never used for appearance or UX
  decisions; a run starts only after the operator has prepared the
  machine and created the arm marker. Its protocol and flags live with
  the runner; its results go to bead notes with the run file's path,
  never into a README.
- **Render on demand is the other half of the budget.** A frame that is
  not drawn costs nothing; `render-gate/README.md` owns when a frame is
  drawn and stays the authority.

**Where.** `debug/gpu-timing/README.md` (the clocks), `debug/frame-cost/
README.md` (the differential), stellata-8cg.49 (the headless instrument
and the pin). stellata-8cg.1's notes carry the empirics behind every
number above; this section states the rules.

## 10. Pointers into the write-time rules

Adopting any rule above across every layer is
`authoring-patterns.md#pattern-coverage-across-peers`: enumerate the
peer set in the PR body and grep the old pattern to zero. Per-frame
state that a skip leaves behind is [Sentinel-init](authoring-patterns.md#sentinel-init-for-dirty-track). Time inside any of
these decisions is `Stellata.getT()`, never `Date.now()`
([Single source of truth for time / camera state / world offset](authoring-patterns.md#single-source-of-truth-for-time--camera-state--world-offset)).
