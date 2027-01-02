# Variable-star pulsation

The two pure tables driving variable-star pulsation — the per-type
{ρ radius-swing, ΔB−V colour-swing} params and the pair-variable
suppress mask — the phase a star is at, and how often a pulsating star
needs a redraw. `../../webgpu/star/star-vertex-tsl.ts` draws from all three.

Full physics, the per-type table, and interferometry citations are in
[Variable-star pulsation](/docs/science-stellar-modelling.md#variable-star-pulsation); this file
is the runtime contract.

## Files in this area

```
src/client/star-pipeline/pulsation/
  pulsation-params-pure.ts       PULSATION_PARAMS_BY_TYPE, the {ρ, ΔB−V}
    (+ test)                     table, and writePulsationRho, which fills
                                 catalog.pulsRho for the CPU disc mirror at
                                 catalog load. Vitest-pinned.
  pulsation-suppress-pure.ts     buildPulsationSuppressMask(varType): the
    (+ test)                     per-instance iSuppressPulsation mask
                                 (1 on every eclipsing or ellipsoidal pair,
                                 isPairVariable — the light is orbital
                                 geometry, not a radius swing).
                                 Vitest-pinned.
  pulsation-phase-pure.ts        The split model clock, the cycle fraction
    (+ test)                     for shader and CPU alike, the amplitude a
                                 star is actually swung by, and the pulse's
                                 magnitude. The disc mirror, the pick and
                                 the cadence read no other copy.
  pulsation-rate-pure.ts         A pulse's brightness slope and change, and
    (+ test)                     canOutpaceCap. Pure.
  pulsation-cadence.ts           PulsationCadence, the star layer's
    (+ test)                     brightness rate (#the-redraw-rate).
```

Consumers: `../../loaders/catalog-window.ts` derives `pulsRho`,
`phasePerBlock` and `pulsationCode` as each window decodes; `../../webgpu/star/star-tables.ts`
interleaves both phase columns into the static record table; `../star-pipeline.ts` writes the suppress
mask per landing chunk; `../../scene/frame-loop/frame-loop.ts` writes the clock.

## Running on the model clock

Per-star `iPeriodDays` + `iAmplitudeMag` (0 = not variable).
Pulsation runs on the **model clock** (`getT()`), at each star's catalogue period —
like binary orbital motion, and responding to the same time-warp. The
consequence is deliberate: at 1× a real period is far longer than a frame,
so long-period variables (Miras, hundreds of days) are imperceptible until
the time-scrubber engages — exactly how binary orbits behave.

**The clock reaches the shader split, never as one number.** A float32
count of days since J2000 steps by 84 s in the 2020s and by 3 h at
3000 BC, and the shortest shipped period is 6 minutes, so `days / period`
formed in the shader freezes short variables. `uPulsationClock`, written once
per frame by `setPulsationClock` in float64, holds:

| | |
| --- | --- |
| x | whole 32-day blocks since J2000 |
| y | days left over, under 32 |
| z | the anti-strobe floor, days |
| w | the cycle fraction at the floor, before a star's offset |

`phase = fract(fract(x · iPhasePerBlock) + fract(iPulsationCode) + y / iPeriodDays)`, where
`iPhasePerBlock` = `fract(32 / period)` is computed in float64 as each
window decodes. In float32 that holds phase to 0.4 % of a cycle over the whole
clock range, for every shipped period. `splitClockPhase` is the one copy of the expression: it takes its
arithmetic as an argument, so the shader runs it on nodes, the disc mirror
on float64 and the precision test on `Math.fround`.

**`iPulsationCode` holds two values**: the class code in its whole part and the
phase the star is drawn at on J2000 in its fraction (`packPulsation`). Both are
read only inside the pulsating branch, and a slot each would take the star
table's stride from 12 floats to 16, about 15 MiB. Float32 keeps the phase to
1e-6 of a cycle at the highest code.

The phase is off an observed maximum. Only Cepheids and RR Lyrae carry one
([Pulsation anchors](/scripts/catalog/parse/pulsation-anchor/README.md), which also says how far from
the anchor it holds); `packPulsation` puts every other star at maximum light on
J2000. A floored star ignores it, having no true phase to keep.

**The anti-strobe floor**: no cycle completes in under 4 s of real time
(`ANTI_STROBE_PERIOD_S`), so a star whose period is under `z` runs at `z`
instead. Floored stars share that speed but not a phase: each is offset by
where its own period would put it 4,096 blocks after J2000 (`flooredPhase`),
which scatters every class across the whole cycle. At 1× the floor is 4 s of model time, below every real period, and
never bites.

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

`φ = 0 = maximum light`, cos convention. This is the R+T amplitude split:

- `magMod = −0.5 × iAmplitudeMag × cos(2π × phase)` adjusts `appMag` —
  the **full** V amplitude, affecting point-glow size for
  distant stars (a Mira still fades toward invisibility at minimum).
- `radiusFactor = pow(ρ, −0.5 × cos(2π × phase))` applies to
  `physSize`. ρ is the **per-type peak-to-peak radius ratio**
  (interferometry, not V-band): the disc spans `[ρ^−0.5, ρ^+0.5]` with
  its **minimum at maximum light** (negative exponent — matches
  interferometry). Miras carry a small ρ (≈1.4) because their V-band
  amplitude is almost all temperature, not radius.
- the LUT-input B−V is shifted by `−0.5 × ΔB−V × cos(2π × phase)`
  (ΔB−V = the per-type colour swing) so the disc runs
  bluer/hotter at maximum light and reddens toward minimum.

ρ and ΔB−V come from one table, `PULSATION_PARAMS_BY_TYPE`. The shader looks
both up by the class code, through a `select` ladder unrolled from the table: WGSL
can index only a variable array, and a per-star copy of each would take two of the
record table's slots. The CPU reads `catalog.pulsRho`. The ρ-bounded swing (≤1.4) replaces the
old per-frame amplitude-compression machinery; a single up-clamp
(`physSize ≤ uMaxPhysFrac × min(viewport)`) keeps a supergiant at the
orbit floor inside the viewport.

`renderedSizePx` in `../../camera/controls/star-physics.ts` replicates
this whole shader pipeline on the CPU (reading `catalog.pulsRho`) so the
SVG focus-ring and distance-vector overlays follow the pulsating disc
size exactly frame-by-frame.
