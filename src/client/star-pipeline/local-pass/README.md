# Star local-depth pass

The star half of the local depth pass: which stars join the pass each
frame, and the mirror draw that re-renders them inside its depth
bracket. Pass mechanics and the other member layers are
`../../local-depth/README.md`; why the main pass can't do this job is
[The disc draw writes no depth](../../webgpu/star/README.md#the-disc-draw-writes-no-depth).

## Files

- `star-mirror-slots.ts` (+ test) — the CPU half of the mirror:
  `MIRROR_CAPACITY` (tied to the `uLocalMemberIdx` uniform array size,
  pinned in `../../webgpu/tsl/shared-uniform-nodes.test.ts`), the
  `StarMirror` interface the cluster drives, the in-pass
  `MIRROR_RENDER_ORDER`, and `MirrorSlots` — the slot geometry, its
  per-frame copy and the three draws over it.
- `../../webgpu/star/star-local-mirror-tsl.ts` — the materials over
  those slots, behind the import boundary. Its disc and glow
  meshes are statistic emitters like the main-pass pair — a member
  collapses in the main pass, so the mirror is the only draw that would
  reach the exposure statistic (`../../hdr/attachments/README.md`). The
  depth-only mask mesh is not, writing no colour anywhere.
- `star-local-cluster.ts` — `StarLocalCluster`: per-frame star
  membership, the `uLocalMemberIdx` slot writes, and the binary
  orbit-path group.
- `star-local-cluster-pure.ts` — `isResolvedDiscStar` membership
  predicate + `discWindowPc` camera-window bound, shared with the
  core-mask gate via `RESOLVED_DISC_MIN_PX`. `PHYS_RATIO_THRESHOLD`
  mirrors the same pivot in `../../webgpu/perceptual-disc-tsl.ts`
  (both star stages read it there), and `isDiscDominant` is
  that split as a predicate — the **one** CPU mirror of it. Membership
  above is `isDiscDominant` plus the size floor; the star pick gate
  (`../../camera/controls/star-pick-visibility-pure.ts`) reads it
  through `../star-pass.ts`'s `colourPassFor` for both its taper flag
  and its glow-pass-only eclipse dim.
- `star-local-cluster.test.ts` (+ `-pure.test.ts`) — membership pins.

## Mirror draw

A member star's main-pass instance collapses (`uLocalMemberIdx`, an
int array of `MIRROR_CAPACITY` slots checked in all three passes) and
the mirror re-renders it in the local depth pass: a small
instanced geometry whose slots re-copy the member's instanced
attributes from the live source arrays each frame (`MirrorSlots`),
drawn with local-pass variants of the three star materials. Star
identity comes from the `iSourceIdx` attribute rather than the instance
index, so star-indexed lookups — the extinction read, `uHideFocusIdx`,
`uPinFocusToCenter` — behave identically. The variants are separate
materials from the same node builders with a `mirror` vertex source,
sharing uniform nodes, over slots that hold `iSourceIdx` alone — the
geometry has no per-instance attribute to copy, every star field being a
storage read at that index ([The local mirror](../../webgpu/star/README.md#the-local-mirror)).

**The slot attributes carry `DynamicDrawUsage`, and that rides on a size
ceiling rather than on the usual argument.** `sync()` flags
them once a frame, but `buildGroup` hangs three meshes off the one slot
geometry under a single `group.visible`, so two of the three draws read an
attribute nothing flagged in them — and three r185 re-uploads a
`DynamicDrawUsage` attribute on every render call whatever its version
([One writer per buffer per submit](../../webgpu/README.md#one-writer-per-buffer-per-submit)). It costs 64 B
a frame here only because the mirror source carries no per-instance
attribute, leaving `iSourceIdx`'s 32 B as the whole carrier. **Give that
geometry one per-instance attribute and the hint becomes a full upload of
every slot, three times per rendered frame** — drop the hint then.

## Membership

`star-local-cluster.ts` unions three triggers per frame: the active
planet-system host (reported by `SolarSystemCluster`), the focal star's
Kepler chain — the whole chain engages as soon as its orbit paths draw
or any member resolves as a disc, so a glow-sized companion transiting
a resolved primary depth-tests instead of being over-painted — and a
camera-window scan for any resolved-disc star (`isResolvedDiscStar`:
disc-pass split × `RESOLVED_DISC_MIN_PX`, evaluated on the
`renderedSizeComponents` CPU mirror). The scan window reuses the
core-mask gate's sorted-distance walk
(`StarFrame.forEachStarNearCamera` — `../frame/README.md`).
**A [no-light star](/src/catalog-format/record/README.md#no-light-records) joins from no trigger**: the host and the chain name
stars directly, outside the proximity index that already leaves it out, so
`addMember` refuses it — it has no disc to mirror and no radius to bracket
or occlude.

Every member's disc is also published as a label occluder
(`../../occlusion/README.md`): a member resolves as a disc by
definition, and an opaque disc hides any label anchored behind it. The
orbit-path extent spheres stay out of that set — they are line
geometry spanning a whole orbit, and so does the observe-anchor star
(`uHideFocusIdx`), which is drawn nowhere and must not take a label off
screen — the same rule the planet cluster applies to its own anchor body.

**The occluder radius is not the bracket radius.** The bracket sphere
takes `peakAmplitudeFactor`, holding a variable at its largest over the
whole cycle, because it must cover the star at any phase. The occluder
takes `livePulsationRadiusFactor` — the radius this frame — because it
must match the disc on screen: at maximum light a variable is at its
SMALLEST, so the peak over-reaches the drawn disc by the full ρ (1.4 for
a Mira, 1.15 for a Cepheid), and the mask would breathe against a body
that never moved. The same split already exists in pixels, as
`renderedDiscPxAtPeak` against `renderedSizePx`.

Membership parks only in chart mode (flat ink discs, depth disabled —
suppression and mirrors must stay out of the way).

## Core opacity is depth-gated, never paint-over

The disc pass blends with per-channel MaxEquation, which cannot cover
anything brighter in any channel — a white background glow survives
"under" a warm core repaint. So occlusion always works by keeping
occluded fragments from painting at all:

- **Main pass** — a member keeps its core depth-mask draw (only the
  colour passes collapse) and the mask stamps the nearest depth, as a
  clip-z pin in the vertex stage so the draw keeps its early-z
  ([Early-z](../../webgpu/README.md#early-z--the-star-layers-depth-honest-redesign)). The member's true standard depth
  quantises to 1.0 past ~7 AU and would TIE background glow instead of
  occluding it; the nearest-possible stamp is safe because the local
  pass repaints the core and membership range (a ≥5 px disc)
  guarantees nothing renderable sits between camera and disc. The
  core-mask entry (`../star-pipeline.ts`) ORs `hasMembers()` into its
  gate so an appSize-driven member disc outside the physSize window
  still stamps.
- **Local pass** — the mirror carries a third depth-only core-mask
  mesh (in-pass renderOrder −1, before the disc mirror) so an occluded
  member core depth-fails against the front core's bracket depth
  before the blender runs — no purple max-blend of two overlapping
  cores.

The halo annulus stays translucent: background stars paint there in
the main pass and the mirrored halo MaxEquation-blends over them —
brighter stars peek through, dimmer ones wash into the glare.
