# src/client/molecular-clouds/absorption/ — the cloud absorption raymarch

The per-fragment raymarch of the calibrated [Zucker 2021](/data/papers/index.md#zucker2021) density model that dims
every diffuse layer drawn behind a cloud ([§ 4](/docs/science-molecular-clouds.md#4-per-cloud-density-model--the-presence-pass-field),
[§ 9](/docs/science-molecular-clouds.md#9-presence-pass)). **Physics, so it is always on in realistic mode — never
declutter-gated** — and it hides only in chart mode. The rim shell that
annotates the same cloud's silhouette is annotation and lives in the parent
([Rim shell render](../README.md#rim-shell-render)).

## Files

- `cloud-presence-pure.ts` (+ test) — the CPU mirror of the math (Plummer
  density, absorption alpha) plus the constants the march reads:
  `TAU_PER_AV`, `ALPHA_CAP`, `AV_SATURATED`,
  `MARCH_MIN_STEPS`, `MARCH_MIN_CHORD_T`. Vitest-pinned, and imported by
  the graph (`../../webgpu/molecular-clouds/cloud-absorption-tsl.ts`), so
  neither can drift from the other. The profile itself (Plummer under the
  envelope) is `../../../astro-core/cloud-density-pure.ts`, the one the
  build calibrated `n0Cal` / `uEnv` with. The two unit conversions the build
  calibrated against — `AV_PER_NH_PC` and `AV_PER_EZGR` — come from
  `../../../astro-core/baker-constants.ts`, shared with the clouds build (`scripts/clouds/`).
  The analytic tier's taper start is the catalogue's `envelopeFadeStart`
  (`clouds.json`), carried on each `CloudAbsorptionSpec`. The **dither** is owned by
  `../../../astro-core/tonemap/tonemap-pure.ts` and read from there.

- `cloud-dimming-pure.ts` (+ test) — whether a cloud's dimming can be seen
  at all ([When a cloud's dimming is skipped](#when-a-clouds-dimming-is-skipped)).

The materials that consume these — the seam, the per-cloud
`CloudAbsorptionSpec`, and the brick texture's lifetime — stay in the
parent: `../cloud-materials.ts` and [The material seam](../README.md#the-material-seam).

## The march

Every cloud is one shared `SphereGeometry(1.03, 32, 16)` scaled per-instance
to its semi-axes and rotated by its quaternion (the 3% inflation covers
tessellation sag; the shader clips to the analytic envelope sphere). The
fragment shader raymarches the ellipsoid segment (4–14 jittered steps,
screen-adaptive) and converts the A_V column to `α = 1 − exp(−0.921·A_V)`,
capped at 0.95.

**Traced clouds march the per-cloud [Edenhofer 2024](/data/papers/index.md#edenhofer2024) density brick** (a builder
branch, [The material seam](../README.md#the-material-seam); a linear-u8 `Data3DTexture` from `cloud-surfaces.bin`,
`A_V = 2.742·∫E dl`, clip at the taper edge the artifact's header records,
u = 1.05 today) — the same
volume the rim isosurface was traced from, so the shadow matches the
silhouette 1:1 and the dimming matches per-star extinction physics. Fallback
clouds march the calibrated Plummer profile, clipped at the mass-budget
envelope `u = uEnv`.

Per [§ 9.1](/docs/science-molecular-clouds.md#91-sampling-and-anti-aliasing--banding-is-the-known-failure-mode) the ray start carries static IGN
jitter (never reseeded per frame) and the output carries ±0.5-LSB dither.

## Invariants

- **`BackSide`, and it is load-bearing.** Exactly one fragment per covered
  pixel from outside *and* inside (the raymarch segment is analytic either
  way); `FrontSide` would kill the inside-the-cloud absorption. The rim
  shell is `FrontSide` for the opposite reason — see the parent's
  hide-when-inside contract.
- **The blend is alpha-only premultiplied over** — rgb = 0 under
  `CustomBlending` `OneFactor` / `OneMinusSrcAlphaFactor`, i.e.
  `background × (1 − absorption)`. Nothing is added. The factors are
  spelled out because `premultipliedAlpha` itself breaks an MRT output
  struct (`../../webgpu/molecular-clouds/README.md`).

## Fragment budget

The march is clipped to the envelope sphere `u = uEnv` (density is
identically zero outside it; a mass-budget-tightened cloud like Orion λ at
uEnv 0.22 discards ~95% of its projected disc in one dot product), the step
count adapts to the chord's projected pixel extent (capped by the `uSteps`
lever), and the march breaks once the column saturates the alpha cap.

## When a cloud's dimming is skipped

Only where no sightline through the cloud can show it, so the test
(`DimmingVisibility`) is a bound rather than an estimate:

- **How much it can dim.** The resolve averages the diffuse light over the
  eye's summation patch ([Rod summation](../../hdr/summation/README.md)), so what shows
  is the light the cloud removes from one patch. `1 − exp(−τ) ≤ τ`, and τ
  integrated across the silhouette is τ integrated over the volume, which
  is the same from every side. That volume integral over the patch's area
  at the cloud's near edge, capped at `ALPHA_CAP`, is the bound. Camera
  inside the envelope → the cap.
- **Whether that can be seen.** It is compared with
  [the visible step](../../visible-step/README.md) at the envelope's width plus the
  patch's.
- **Whether it can be seen with its neighbours.** Dimming multiplies along a
  sightline, so clouds that each fall short can show together. One that
  fails alone is tested again on the summed bounds of every failing cloud
  close enough on the sky to share a patch with it, at their joint width.

**The bound holds for light spread evenly over the patch**, which the Milky
Way's is: the shortest scale in its model is the 125 pc dust slab, wider
than the clouds this skips. A galaxy
can pack most of a patch's light behind one small cloud, which then takes a
far larger share, so every cloud in front of a Local Group object's
emission envelope is kept (`CompactLight`, fed from the `lg` module's `glows`).
Another compact source writing the diffuse attachment owes an entry there.

## Render order, and the attachment that is easy to drop

**Render-order contract** ([§ 9.1](/docs/science-molecular-clouds.md#91-sampling-and-anti-aliasing--banding-is-the-known-failure-mode) rule 5):
the absorption alpha dims only layers drawn *before* the absorption meshes
(`renderOrder −2`). Every diffuse background the clouds should extinct — the
MW band and LG emission (−3), any future HiPS / sky-imagery layer — must
render earlier; a layer added after the mesh silently escapes extinction.
Point sources are exempt (the per-star raymarch owns their extinction; no
double-count). The reference chrome at −1 (galactic disc/grid, Local Bubble
shell, the cloud rim shells themselves) deliberately draws after the mesh —
annotation shouldn't be extincted.

**Order is necessary but not sufficient**, because the band and the LG
glow write the HDR target's *third* attachment, not the one the
absorption draw would reach by default. Its output struct takes the absorber
role ([The roles](../../hdr/attachments/README.md#the-roles)), carrying its alpha-only
texel to attachment 2 as well as attachment 0; one blend equation covers
both, so the multiply is identical on each. Drop the attachment-2 member and
the clouds keep drawing, keep sorting correctly, and extinct nothing — no
error, no missing draw, just no dark rift. That member is what becomes
**per-cloud conditional** once the band reads the measured grid itself;
attachment 0 is unaffected.

## Which clouds may dim the band, decided per cloud

[The dust stack](/docs/science-galactic-structure.md#the-dust-stack--sources-domains-and-the-partition). The band's dust comes
from the highest-resolution source covering each point, so a cloud either
supplies its own volume — and is carved out of the band's read of the voxel
grid — or is left to the grid, which already holds it. The test is whether
the cloud's own model out-resolves the grid *and* the grid resolves the
cloud across enough voxels to carry shape. Of 74 clouds inside grid coverage
that splits 52 / 22: the 22 are the 21 fallback ellipsoids plus Cygnus X
(brick 15.2 pc at 1163 pc, coarser than the grid it sits in), and they stop
dimming the band, which then shows their measured shape instead of an
authored ellipse. The 22 clouds beyond coverage always supply their own.
Until the band reads the grid this is contract, not code: today every cloud
dims the band and the overlap with the slab costs ~0.006 mag sky-mean.

A cloud's tier changes only its **absorption** role. Rim shells, chart
outlines, labels, picking and focus are annotation and never move.

Treating the clouds as a pure foreground *screen* is sound toward the inner
Galaxy — only 2.3 % of the GC column's emission originates inside 500 pc, so
they really are in front of the light. It is weakest toward the anticentre,
where 65 % of that column is within 2.5 kpc and the clouds sit *inside* the
emitting volume. Second-order, because the anticentre column is small.
