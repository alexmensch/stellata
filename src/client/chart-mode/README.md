# Chart mode

Paper-aesthetic alternate render path inspired by Sky Atlas 2000.0
(chart 22 reference). Activated by `M` keyboard or
`setFilter({ chart: true })`. **Observe-only** — the `chart-mode.ts`
orchestrator listens to the `'cameraMode'` event and auto-clears the flag
on observe→navigate. URL state persists `chart=1` only when both flags
are set (FLAG_CHART = 1 << 6 in the flags byte).

## Files in this area

```
src/client/chart-mode/
  chart-mode.ts                   Orchestrator. Toggles body.chart class,
                                  mono theme, Milky Way isobar handoff,
                                  chart-labels engine, and the
                                  constellation figure's
                                  draw-all-asterisms mode.
  labels/                         `ChartLabels` — per-frame label engine:
                                  proper names, Bayer Greek glyphs,
                                  constellation Latin labels, cloud labels,
                                  variable rings, binary wings. Its own
                                  README carries the glyph contract, the
                                  pooling invariants and this folder's
                                  optimisation ledger.
  chart-disc-pure.ts (+ test)     Pure helpers for the magnitude →
                                  pixel-size mapping in chart mode.
  chart-palette.ts (+ test)       Authored ink values of the paper palette,
                                  shared by the layers that swap into it,
                                  plus the paper's own clear colour
                                  (README.md#chart-palette).
```

## Chart palette

`CHART_REFERENCE_INK` (`#3a3530`) is the ink for chart-mode *reference*
geometry — the galactic coordinate sphere (`../galactic/coord-spheres/README.md`) and the
IAU constellation boundaries (`../constellation-boundaries/README.md`),
which take it at half weight and dotted. It sits deliberately lighter than the
near-black figure / label ink so reference lines read as a layer under the
chart's content. One token, because two modules authoring the same hex is
how the two drift apart.

Colours reach the GPU through `setBuiltinChromeColour`'s **chart** variant:
chart mode bypasses the HDR resolve, so the tone-map inverse the realistic
path applies must not be ([Chrome](../hdr/README.md#chrome--non-physical-layers-keep-their-authored-look)).

`CHART_PAPER` (`#f5f2ea`) is the paper — the canvas clear colour, set by the
shell's `setMonochrome`. **It is the one chart colour no shader touches**, so
it is also the only one that has to be authored in the space the renderer
clears in, which `paperClearColour` is for. Two backends, two spaces: WebGL
clears the canvas through `getUnlitUniformColorSpace`, which for a null
target is `outputColorSpace` (sRGB), while three's WebGPU backend clears with
the working-space components verbatim and never consults `outputColorSpace`
at all. Reading the hex in the renderer's own output space satisfies both,
because the WebGPU boot pins output to working ([Output colour space](../webgpu/README.md#output-colour-space--pinned-to-the-working-space))
— so a space-agnostic `new Color(CHART_PAPER)` is the
linear decode, and the WebGPU clear wrote it out as a visibly dirtier
`#e9e2d2`. `chart-palette.test.ts` pins the value each backend writes.

Every other chart colour is safe by the same reasoning inverted: the ink,
the isobar and the stipple all leave a shader that writes its uniform
straight out with no encode on either backend, and the star disc emits
0 / 1, which no transfer moves.

`chart-mode.ts` toggles four things on entry:

1. `body.chart` class for CSS palette swaps (paper background, ink
   labels, monochrome topbar / brand box / typeahead).
2. `applyTheme('mono')` — flips the existing dark-mode palette to the
   mono palette (already in `theme-toggle.ts`). Its `setMonochrome`
   fan-out is what swaps the cloud layer into its chart treatment
   (stippled silhouette outlines — [Rim shell render](../molecular-clouds/README.md#rim-shell-render));
   the milky-way band↔isobar swap instead rides
   `reapplyDetailFloors` (step 3) through the `milkyWayIsobar` layer push.
3. `reapplyDetailFloors()` — re-derives the permitted set at the current level
   from the chart floor column (see [Detail-level declutter cycle](../scene/declutter/README.md#detail-level-declutter-cycle)).
   Drives the MW isobar swap, hides
   realistic-only structure, and gates the label tiers in step 4.
4. `stellata.chartLabels.start(ctx)` — spins up the per-frame label engine
   (`chart-labels.ts`), whose tiers are gated by the detail cycle.
5. Constellation figure flips to "always draw every constellation"
   (vs. only the highlighted one) so the chart shows the full asterism
   network. Passive — the WebGL `constellation-figure/` layer is rebuilt
   by the shell off the same `chart && observe` predicate, not toggled
   here. Whether it draws at all is the declutter floor's call
   (`constellationFigures` / `chartConstellationNames`) — there is no
   master toggle over it.

Exit reverses each step — `stop()` detaches the engine's bus
subscriptions and drains its SVG pools while keeping the catalog-derived
caches for the next entry; `dispose()` (the shell's teardown leg) drops
those too.

## Entry and exit are not mirror images

Inside `Stellata.setMonochrome` two halves of the palette swap must run in
**opposite orders per direction**, which `chart-swap-pure.ts` owns and its
test pins. The chart blend sets `premultipliedAlpha`; a WebGPU material
carrying that flag cannot also carry the MRT output struct, because three
wraps the output node and demotes it to one attachment
(`../webgpu/hdr/mrt-material.ts` throws rather than let pipeline creation
fail). So entering takes the struct off first and leaving puts the flag
away first.

Running the entry order both ways is the shipped WebGPU bug this replaced,
and its blast radius is the thing to remember: the throw escaped
`setMonochrome` mid-fan-out, so `applyDetailPreset` and
`chartLabels.stop()` — both *after* it in `chart-mode.ts` — never ran, and
the chart labels stayed in the DOM. The half-finished `syncMode` also left
the cloud rim's pipeline invalid, so the fresnel rim drew nothing until
reload. **A throw anywhere in this swap strands every later step in the
caller**, which is why the ordering is a pinned contract and not a comment.

The two flag writers are `webgpu/star/star-layer.ts` and
`webgpu/solar-system/planet-glare-layer.ts`. The star one is reached
directly and already runs before the HDR swap in both directions; the
glare rides the scene registry, which is the half that moved. A third
writer added to either path inherits the contract — put it on the registry
side, not between the two halves.

> **Shelved layer.** The Milky Way isobar is disabled —
> `Milkyway.setIsobar(true)` hard-hides the disc + bulge meshes
> instead of emitting the contour. The blending / `uChartIsobar` switch
> is preserved in code so the contour pass can return after refinement.

## Star disc sizing — magnitude-driven

In chart mode the vertex shader replaces `max(appSize, physSize)` with
a **linear-in-magnitude** mapping (= log10-in-flux by definition of
magnitude). **Planet bodies take the identical treatment** (uadc.3
decision: magnitude disc + star-style name label, no glyph
vocabulary): `../webgpu/solar-system/planet-glare-tsl.ts` carries the same chart branch driven
by the same shared uniforms, the reflected-light appMag feeds the same
formula, and `PlanetGlareLayer.setMonochrome` swaps blending exactly
like the star pipeline's `setMonochromeBlend` (the spheroid mesh LOD
and the local depth pass idles in chart — rings
are hidden on paper). Planet name labels ride the chart-labels engine
(`kind-planet`, proper-name priority tier); `planet-labels.ts` stays
chart-hidden as before.

```ts
// ../webgpu/star/star-vertex-tsl.ts, the chart arm
const chartT = clamp(
  appMag.sub(u.uChartMagBright)
    .div(max(u.uLimitMag.sub(u.uChartMagBright), 0.001)),
  0.0, 1.0);
pxSize.assign(mix(u.uChartDiscMaxPx, u.uChartDiscMinPx, chartT));
```

Three tunable uniforms, read on the CPU by `StarPipeline.chartDiscPxFor`:

- `uChartDiscMaxPx` (default 28 px) — diameter at the bright end.
- `uChartDiscMinPx` (default 1.5 px) — diameter at the faint end.
- `uChartMagBright` (default −2.0) — magnitude that maps to MAX
  (covers Sirius/Vega/etc. at any vantage short of standing-on-a-
  bright-star).

The mapping is **range-aware** — sliding the magnitude limit from 6.5
to 15 spreads the same disc-size range across more stars instead of
crowding everything to one corner. Variability magMod is added to
`appMag` *before* this formula runs so the inner disc keeps pulsing.

## Chart-mode disc rendering — flat hard-edged + per-vertex AA

The fragment's chart branch (`chartDiscCoverage` + `chartInkColour`,
`../webgpu/star/star-emission-tsl.ts`) renders a flat disc (no
super-Gaussian profile, no halo, no luminosity-class softening) with a
**one-pixel antialiased outer edge**:

```ts
const aa = max(v.vAaWidth, 1e-3);
const disc = float(1.0).sub(smoothstep(float(0.5).sub(aa), 0.5, length(v.vUv)));
vec4(vec3(float(1.0).sub(disc)), 1.0); // black ink under MultiplyBlending
```

The ink only lands because the material is in `MultiplyBlending` — and
three.js **refuses that blending unless `premultipliedAlpha` is true**,
logging but issuing no `blendFunc` at all while still caching the swap as
applied. The draw then inherits the previous material's blend state, so
the failure is order-dependent rather than consistent: it shipped as
chart discs rendering white when chart was toggled on from observe, while
entering chart directly on load happened to inherit a benign state. Every
emitter that inks on paper takes the swap through
`applyMonochromeBlend` (`../star-pipeline/star-blend.ts`) for that
reason — the flag is not optional decoration.

`vAaWidth = 1 / pxSize` is computed per-vertex and passed as a
varying. **Don't switch to `fwidth(r)`** — `length(vUv)` has an
undefined screen-space derivative at the quad centre (vUv = (0,0)),
which produces faint or invisible discs at any size. Per-vertex AA is
stable because the value is independent of the fragment's UV
position. The vertex shader sets `vAaWidth` in every return path
(early-out, hide-focus, invisible cull, both pxSize branches) so the
varying is always defined.

The disc-pass branch hard-clips at `vAppMag > uLimitMag` (no soft
taper, since a sub-pixel fade-in band reads as a hard cutoff anyway
on a paper chart). Chart reads the *instrument* limit, not the
trim-following `uThresholdMag`: it is deliberately non-photometric and
inherits no exposure state at all. The EV trim is frozen while chart is on —
the slider and its reset link are disabled and `+` / `-` / `=` and R leave it
alone, so leaving chart restores it
([The EV trim freezes in chart mode](../ui/README.md#the-ev-trim-freezes-in-chart-mode)).
Every CPU gate that mirrors "is this drawn" asks
`drawCutoffMag` (`../hdr/exposure/exposure-epoch.ts`) for the same reason — the picker,
the planet field and the binary orbit walk
([Walk-active LOD](../binaries/README.md#walk-active-lod)); a gate reading
`uThresholdMag` directly leaks the trim into chart.

## Chart treatments — Milky Way isobar + cloud outlines

- **Milky Way** (`../webgpu/milkyway/milkyway-band-tsl.ts`): an `if (uChartIsobar > 0.5)`
  branch renders a single thin line, `line = 1 - smoothstep(fw*0.5,
  fw*1.5, |appMag - uLimitMag|)` where `fw = fwidth(appMag)`. The
  contour tracks "where the integrated brightness would equal the
  instrument's limiting magnitude" — change instrument and the contour
  moves through the band like a topographic line. Discarded outside the
  line so depth stays clean. Solid black ink (`uMonoColor`), toggled by
  `MilkyWay.setIsobar` with the shared `uLimitMag` uniform reference.
- **Molecular clouds** (`../webgpu/molecular-clouds/cloud-rim-tsl.ts`): the
  rim-shell material's chart branch draws a **stippled silhouette
  outline** of each cloud's isosurface mesh — the SkyAtlas 2000 nebula
  convention — via `MolecularClouds.setMonochrome` (the registry
  fan-out), not an orchestrator call. The absorption pass hides
  entirely on paper.

## Picking under chart mode

Click-pick tracks **render visibility** identically for every kind: a
body is click-pinnable iff it is currently drawn. Chart mode hard-clips
the star disc at `uLimitMag` (no soft taper — [Star disc sizing](#star-disc-sizing--magnitude-driven)), so
`pickStar`'s cutoff drops the `SOFT_TAPER_MARGIN_MAG` it adds in
navigate. **Both** kinds size the hit radius from the chart disc px
(`chartDiscPxForAppMag`) rather than the physical/perceptual disc —
`PlanetBodyField.pick` inline, the star path through `resolveStarPick`,
whose radius is the ink disc the chart actually draws. Sizing stars off
the realistic footprint is what let a resolved primary swallow every
nearby hit. The catalog-wide prefilter still prunes on the realistic
footprint, so in chart it must bound the ink disc too
(`../camera/controls/README.md`). The shared cutoff constant lives in
`/src/astro-core/perceptual-magnitude.ts`.

`Picker.pickStar` (`camera/controls/picker.ts`) three fixes for the small-disc /
variable case:

1. **Variable bright-extreme filter.** Filter check uses
   `appMag - amplitude/2` so a variable whose disc is only visible at
   peak phase remains pickable across the whole cycle. Without this,
   GPU shows the disc but the picker can't see it.
2. **Disc hit-radius floor.** `MIN_DISC_HIT_RADIUS_PX = 4`. Tiny
   chart-mode discs (1–2 px) get a 4 px hit target so the cursor can
   realistically land within it; larger discs are unaffected. The grab
   threshold floors the enclosure a candidate reports on top of that, so
   on a crowded chart most discs report the same size and the tiebreak
   below is what actually decides.
3. **pickScore tiebreak.** Between candidates reporting an equal
   enclosure, the winner is the one the cursor sits proportionally
   deepest inside (`pickScore = (pxDist + appMag *
   PICK_MAG_BIAS_PX_PER_MAG) / hitRadius`, with
   `PICK_MAG_BIAS_PX_PER_MAG = 0.05` in `star-geometry.ts`).
   Visually-resolved pairs whose hitboxes overlap stay independently
   clickable — the Double Double (ε¹/ε² Lyr) is the canonical case. The
   sub-pixel mag bias tiebreaks coincident catalog companions sharing
   x/y/z, e.g. Alula Australis A/B (Gl 423A/B at identical coordinates).
   Camera distance is deliberately ignored — see the `pickScore`
   docstring for the trade-off.

## Binary indication coverage

Wings are driven by `flags` bit 4. Three build-time passes set that bit:

- **Geometric inference** in the catalogue build (`scripts/catalog/stages/sorted-stage.ts`) — finds AT-HYG rows
  where both components of a pair survive the classic_ids cut
  (~14 systems; α Cen-style cases).
- **CCDM + MultFlag HIP-keyed cross-match** — every Hipparcos star
  carries a `CCDM` column linking it to the Catalog of the
  Components of Double and Multiple stars ([Dommanget 1994](/data/papers/index.md#dommanget1994)).
  CCDM alone is too permissive (tags ~19k stars including many
  wide line-of-sight optical pairs like Vega and Pollux), so the
  build gates it with Hipparcos's own `MultFlag` — keep only
  `{C, G, O}` (component / resolved-in-field / orbit-known); drop
  blank, `V`, and `X`. A small curated `KNOWN_VISUAL_DOUBLES` map
  in `scripts/catalog/multiplicity/visual-doubles.ts` recovers canonical pairs Hipparcos
  modelled as single stars (Polaris, ε¹ Lyr, 61 Cyg A/B). Surfaces
  Sirius, Mizar, Castor, α Cen, Albireo, γ And, ε Lyr, 70 Oph,
  Procyon, Algol, etc. without the optical-pair tail.
- **Eclipsing and ellipsoidal binaries** — every record whose GCVS
  type names a close pair (EA/EB/EW/E or ELL; EP eclipsing-by-planet
  excluded) that the two passes above didn't already flag. Where the pair
  is what varies, the star earns wings and no variable ring; a pulsator in
  such a pair (`BCEP+E:`) has both (see [Label engine + glyphs](labels/README.md#label-engine--glyphs),
  Variable rings).

All three passes hit the same flag bit, so chart-mode rendering is
agnostic to which source flagged a given star. The build-time filter
rationale + parser format are in the catalog build's CCDM cross-match
section.
