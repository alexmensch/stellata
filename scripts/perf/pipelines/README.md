# WebGPU pipelines compile — the boot check CI runs on SwiftShader

```
scripts/perf/pipelines/
  pipelines.ts              `pnpm run check:pipelines`: boots every canon
                            vantage and fails on any renderer diagnostic.
                            Imports Playwright as a value, so no test
                            imports it.
  pipelines-pure.ts (+ test) Flags, which console lines are renderer
                            diagnostics, each vantage's verdict, the exit
                            code.
```

**What it promises:** every pipeline the app builds while booting and
settling at the five canon vantages (`../scenarios.ts`) compiles and
validates. vitest never creates a GPU device, and WGSL errors,
binding-limit overflows and invalid layouts surface only when a device
builds the pipeline. A pipeline built only on interaction — chart mode,
OBSERVE, the extinction refill a camera move triggers — is outside it.

Each vantage goes through `visitSettled` (`../page-protocol.ts`), the boot
and render-gate settle `pnpm run survivors` uses, at `PIPELINE_VIEWPORT`
(640 × 400, dpr 1). A software rasteriser's boot scales with pixel count —
SwiftShader takes 40–75 s per vantage at the runner's 4 Mpx default and
10–13 s here — and the pipeline set barely does: the only part that tracks
resolution is the exposure reduction chain
(`/src/client/webgpu/hdr/reduction-webgpu.ts`), whose level count follows
`reductionChainSizes` and whose every level bakes its source size into its
shader. 640 × 400 builds four levels — the first, two fp16 middle levels,
the fp32 tile level — so every level shape compiles; a larger frame adds
middle levels that differ only in those constants. Measured by listing
three's pipeline cache at `sol` and `mw120`, 640 × 400 @1 against
1280 × 800 @2 on SwiftShader: compute and vertex programs identical, two
more fragment programs and two more pipelines at the larger size, both
reduction levels. A settled gate says the app stopped asking for
frames, not that the device has reported, so the verdict waits for
`drainDevice` — the queue's submitted work done, then one task. It reads no
pixels and no clock, only two error channels:
every console error three logs (its `THREE.` prefix — a failed pipeline,
its WGSL diagnostics, every uncaptured device error, and the node-graph and
binding errors `THREE.TSL` and the `THREE.WebGPU*Utils` report), plus every
uncaught page exception, since a node-graph build that throws never reaches
the WGSL compiler. Exit **0** clean · **1**
any diagnostic, a boot that failed or never settled, or `--software`
landing on a hardware WebGPU adapter (judged on WebGPU alone: a GPU-less
host's WebGL is always SwiftShader) · **2** bad flags or an unreachable
`--url`.

```
pnpm run check:pipelines -- [--url http://localhost:5173] [--software]
```

**`build-catalog` runs it with `--software`, on SwiftShader** (Chromium's
CPU rasteriser, for WebGPU and WebGL alike: the boot's attitude indicator
needs a WebGL context too), against a Vite server over the built artifacts.
Chromium validates WGSL with its own compiler before any adapter sees it,
and the app requests no limits above the defaults, so SwiftShader reports
what a GPU reports: on Apple Metal and SwiftShader alike, a store through
a read-only storage node gave the same diagnostic text, and the default
limits matched. What it cannot see is a failure translating valid WGSL to a
GPU's native shader language; run it without `--software` against a dev
server for that. It reads no clock, so it needs no arm, but must not run
while a perf run is armed: two headless Chromiums would share the GPU.

**Here rather than in `scripts/ci/`:** it imports the perf runner's boot,
and the import boundary (`tests/pipeline-viewer-boundary.test.ts`) lets only
perf and release tooling reach the viewer.
