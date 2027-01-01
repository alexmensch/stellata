# Dust resampler

`build-dust.py` —
[Edenhofer 2024](/data/papers/index.md#edenhofer2024) dust
posteriors → resampled voxel chunks. Outputs to `data/dust/`
(LFS-committed). `build:dust-sync` (`sync-dust.ts`, over
`dust-mirror-source.ts`) mirrors it → `public/dust/` on dev/build: only
what `dust-mirror-outputs.ts` declares (`manifest.json` and the
`DUST_CHUNK` family), so folder docs and build intermediates never ship
([mirror-to-public.ts](../util/README.md)). `tests/bundle-content.test.ts`
guards the built tree.
`dust-manifest.test.ts` here pins the manifest encode contract + the
Zucker column-check provenance.

Python deps in `requirements-dust.txt` ([Python environment](#python-environment)).

`prefilter/` is analysis only — the sweep that picked the Milky Way band's
prefilter mechanism against this grid. Its own README. `march-taps/` is
the other analysis folder: the per-star extinction march's tap budget
priced against the converged integral. Its own README.

## Output layout

Canonical; must stay in sync with `src/client/loaders/dust-loader.ts`. The
manifest's name and `version` are `artifacts.dustManifest` in
`src/astro-core/baker-constants.json`, and the loader refuses any other version:

```
data/dust/
  manifest.json          # grid params, chunk index, encoding constants
  chunk_XXX_YYY_ZZZ.bin  # raw uint8 voxels, 128**3 = 2,097,152 bytes each
```

Grid: 512³ voxels total, split into 4³ = 64 chunks of 128³. Covers a
symmetric cube [-1250, +1250] pc on each axis in heliocentric
equatorial (ICRS) Cartesian — same frame as `catalog.bin` so the
renderer samples the texture using raw star xyz with no rotation.
Voxel size ≈ 4.883 pc.

## Encoding

[Edenhofer 2024](/data/papers/index.md#edenhofer2024) density
spans ~6 orders of magnitude (1e-7 diffuse ISM to ~1.3e-1 dense cloud
cores). Linear or log1p encoding collapses this range poorly. We use
pure log encoding over a fixed `[DENSITY_MIN, DENSITY_MAX]` window:

```
log_clamped = log10(clamp(d, d_min, d_max))
encoded     = round(255 * (log_clamped - log10(d_min)) / log10(d_max/d_min))
decoded     = d_min * pow(d_max/d_min, encoded/255)   # shader
```

`DENSITY_MIN` sits below the noise floor (~1e-7) so "empty" voxels
decode to a vanishingly small density (integrates to < 0.01 mag A_V
over realistic sightlines). `DENSITY_MAX` is a **fixed ceiling**
(`DENSITY_MAX_REAL = 0.2` E_ZGR/pc) covering the raw grid maximum
(0.135, the ρ Oph core) with 1.2× headroom, asserted each build. It
used to autotune to the 99.95th percentile (0.0053), which silently
clipped molecular-cloud cores 25× — peak cloud columns encoded at
0.06–0.6 mag A_V where the raw field carries 0.8–2.7 mag
([§ 2.2](/docs/science-molecular-clouds.md#22-encoding-ceiling--the-fixed-density_max)). Changing the ceiling re-scales
the decode of every voxel, so a rebuild ships with a catalog rebuild
(build-time de-extinction integrates the same encoded grid —
[Build-time de-extinction](/scripts/catalog/distance/dust/README.md#build-time-de-extinction)).

The build also runs a per-cloud column check (`zucker` block in the
manifest): peak A_V columns through each
[Zucker 2021](/data/papers/index.md#zucker2021) profiled cloud vs the
[Leike 2020](/data/papers/index.md#leike2020)-resolution targets,
pinned in `dust-manifest.test.ts`. Each cloud's box, target and the
galactic→ICRS rotation come from
`data/molecular-clouds/zucker-profiled.json`, which `build:clouds` writes
([Outputs](../clouds/README.md#outputs)); the bake refuses any version but
`artifacts.zuckerProfiled`'s. The grid half-extent is `cloudModel` in
`src/astro-core/baker-constants.json`, the one the clouds build's in-grid
split reads.

## The Edenhofer 2024 pulls

The map comes from Zenodo record 8187943 through the `dustmaps` package,
into `dustmaps`' own cache outside the repo, so no bake read of it is a
repo file the recorder could hash. Each variant the bakes read is therefore
a pull step of its own (`edenhofer2024.py`, entries
`refresh-edenhofer2024-{main,2kpc}.py`): it downloads the file,
checks its md5 against the identity `VARIANTS` states, and writes that
identity to `data/dust/edenhofer2024-<variant>.json`. A bake reads the
identity file through `edenhofer2024.require(flavor)` before touching the
map, which orders it after its pull, and fails naming the pull when the
identity file is missing or names another dataset, or when dustmaps' cached
file is missing or fails the md5 (a checkout where the pull never ran). The dust bake reads `main`;
cloud-surfaces reads `main` and `2kpc`. A new upstream version is an edit
to `VARIANTS`, which stales both the pull (its `--describe` prints the
identity) and every bake that reads it.

`rehearse_pull.py <entry>` runs either pull with no network and no `dustmaps`
installed: it stubs the download, the cached file and its md5, and sends the
identity file to `build/rehearsal/`. The step table's check of a pull's inputs
records such a run
([A pull's inputs are declared](../pipeline/step-table/README.md#a-pulls-inputs-are-declared)).
It fails when the entry never asks for the map, so a pull it does not fit
cannot pass.

## Python environment

The pulls (`refresh:edenhofer2024-{main,2kpc}`) and the real-mode bake
(`build:dust`) run through `scripts/pipeline/record.ts`, which starts bare
`python3`, so `requirements-dust.txt` must be importable from the shell that
runs them. Pin it to a local virtualenv:

```bash
python3 -m venv .venv
.venv/bin/pip install -r scripts/dust/requirements-dust.txt
source .venv/bin/activate
```

**`.venv` is gitignored, so a git worktree has none** — a run from one
dies on `ModuleNotFoundError: dustmaps` after resolving its paths perfectly
well, which reads like a code fault and is not one. Put the main checkout's
venv first on `PATH` and run the target
(`PATH=<main-checkout>/.venv/bin:$PATH pnpm run refresh:edenhofer2024-main`):
the scripts resolve `REPO_ROOT` from their own location, so they still read
and write the worktree's `data/`.

## Usage

```
pnpm run refresh:edenhofer2024-main             # download + record the map
pnpm run build:dust                               # resample real map, record data/stamps/build-dust.json
pnpm run build:dust --synthetic                   # fake pattern for dev
pnpm run build:dust --flavor less_data_but_2kpc   # extended-range run
```

A run with arguments writes no record, so its outputs read stale until a
plain `pnpm run build:dust`
([Recording a manual step](../pipeline/README.md#recording-a-manual-step--recordts)).

Real mode needs the [Python environment](#python-environment) and the
pulled map (~3.2 GB); a re-encode (e.g. a `DENSITY_MAX` change) reuses the
gitignored `.voxels-<variant>-<md5>.npy` cache (`edenhofer2024.voxel_cache_path`, one per dataset variant and version) and needs only numpy. A fresh resample deletes
that variant's older-version caches and the unkeyed `.voxels.npy`
(`stale_voxel_caches`), so each variant keeps one ~512 MiB grid.
