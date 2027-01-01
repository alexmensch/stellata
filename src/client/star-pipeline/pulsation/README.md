# Variable-star pulsation

The two pure tables driving variable-star pulsation — the per-type
{ρ radius-swing, ΔB−V colour-swing} params and the eclipsing-binary
suppress mask — and how often a pulsating star needs a redraw. Both tables are built at catalog load and consumed as
per-instance attributes by `../../webgpu/star/star-vertex-tsl.ts`.

Full physics, the per-type table, and interferometry citations are in
[Variable-star pulsation](/docs/science-stellar-modelling.md#variable-star-pulsation); this file
is the runtime contract.

## Files in this area

```
src/client/star-pipeline/pulsation/
  pulsation-params-pure.ts        buildPulsationParams(varType): the
    (+ test)                     per-instance {ρ, ΔB−V} table driving the
                                 vertex stage + the CPU disc mirror.
                                 Called at catalog load
                                 (catalog.pulsRho / catalog.pulsColorSwing).
                                 Vitest-pinned.
  pulsation-suppress-pure.ts     buildPulsationSuppressMask(varType): the
    (+ test)                     per-instance iSuppressPulsation mask
                                 (1 on every eclipsing binary — an eclipse
                                 is orbital geometry, not a radius swing,
                                 and BinaryOrbitField already renders it).
                                 Vitest-pinned.
  pulsation-phase-pure.ts        Cycle fraction, the amplitude a star is
    (+ test)                     actually swung by, and the pulse's
                                 magnitude — the one CPU copy, read by the
                                 disc mirror, the pick and the cadence.
  pulsation-rate-pure.ts         A pulse's brightness slope and change, and
    (+ test)                     canOutpaceCap. Pure.
  pulsation-cadence.ts           PulsationCadence, the star layer's
    (+ test)                     brightness rate (#the-redraw-rate).
```

Consumers: `../../loaders/catalog-loader.ts` and `catalog-mock.ts` build
the arrays at load; `../../webgpu/star/star-tables.ts` interleaves them
into the static record table; `../star-pipeline.ts` writes the suppress
mask per landing chunk; `stellata.ts` wires the uniforms.

## Running on the model clock

Per-instance `iPeriodDays` + `iAmplitudeMag` (0 = not variable).
Pulsation runs on the **model clock** (`getT()`), at real GCVS periods —
like binary orbital motion, and responding to the same time-warp.
`uModelDays` is model time in days since J2000; `phase = uModelDays /
periodDaysEff`. The consequence is deliberate: at 1× a real period is far
longer than a frame, so long-period variables (Miras, hundreds of days)
are imperceptible until the time-scrubber engages — exactly how binary
orbits behave. `uMinPeriodSec` survives ONLY as an anti-strobe guard:
`periodDaysEff = max(iPeriodDays, uModelDaysPerRealSec × uMinPeriodSec)`
floors the effective period so no cycle completes faster than
`uMinPeriodSec` in real time under heavy warp (at 1× the floor is a few
seconds of model time, below every real period, so it never bites).
`uSecondsPerDay` and the old real-seconds `uTime` clock are gone.

## The redraw rate

`PulsationCadence` reports how fast the pulsating stars drawn this frame are
changing brightness, for the [clock cadence](../../render-gate/cadence/README.md).
`StarPipeline`'s local-cluster entry files it beside the binary walk's rate.

**It walks only the stars `canOutpaceCap` admits** — those whose steepest slope,
drawn wide enough to take the smallest [visible step](../../visible-step/README.md),
beats the cadence's 30 s cap. No other star can shorten a budget at any size, so
leaving it out changes nothing. Four shipped stars qualify
(`/tests/cadence-fast-pulsators.test.ts`). Each is then held to what this frame
draws: in the frustum, putting ink on screen (`resolveStarPick`), at the width
it is drawn. At the default star size none of them reaches a visible step inside the cap as
a dot; they bind as a wide disc, close up.

The slope covers the magnitude term alone. The disc's edge also moves with the
pulse, which this does not report.

## The three phase-locked modulations

`φ = 0 = maximum light`, cos convention — the convention the GCVS M0
absolute-phase anchoring folds onto later as
`phase = (uModelDays − iEpochDays) / periodDaysEff`. This is the R+T
amplitude split:

- `magMod = −0.5 × iAmplitudeMag × cos(2π × phase)` adjusts `appMag` —
  the **full** GCVS V-band amplitude, affecting point-glow size for
  distant stars (a Mira still fades toward invisibility at minimum).
- `radiusFactor = pow(iPuls.x, −0.5 × cos(2π × phase))` applies to
  `physSize`. `iPuls.x` = ρ, the **per-type peak-to-peak radius ratio**
  (interferometry, not V-band): the disc spans `[ρ^−0.5, ρ^+0.5]` with
  its **minimum at maximum light** (negative exponent — matches
  interferometry). Miras carry a small ρ (≈1.4) because their V-band
  amplitude is almost all temperature, not radius.
- the LUT-input B−V is shifted by `−0.5 × iPuls.y × cos(2π × phase)`
  (`iPuls.y` = ΔB−V, per-type colour swing) so the disc runs
  bluer/hotter at maximum light and reddens toward minimum.

`iPuls` is a per-instance `vec2` built by `buildPulsationParams` from
`catalog.varType`; ρ + ΔB−V are packed into one attribute to stay under
the 16-attribute budget. The ρ-bounded swing (≤1.4) replaces the
old per-frame amplitude-compression machinery; a single up-clamp
(`physSize ≤ uMaxPhysFrac × min(viewport)`) keeps a supergiant at the
orbit floor inside the viewport.

`renderedSizePx` in `../../camera/controls/star-physics.ts` replicates
this whole shader pipeline on the CPU (reading `catalog.pulsRho`) so the
SVG focus-ring and distance-vector overlays follow the pulsating disc
size exactly frame-by-frame.
