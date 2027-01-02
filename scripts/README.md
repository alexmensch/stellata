# Scripts — build pipeline

Per-pipeline subfolders own their content. This file carries only
cross-script policy and pointers.

## Subfolders

- `catalog/` — single-star catalog build → `public/catalog.bin.<i>`
  transport chunks + `public/catalog-manifest.json` (+
  `build/catalog-row-index-map.json` and `build/catalog-pair-ends.json`; companions promoted from
  `data/binaries/multiples.tsv` ride catalog.bin as first-class
  records with `FLAG_BINARY_COMPANION_ONLY` set). The chunks are a
  byte-range split of the v9 binary that keeps every deployed asset
  under Cloudflare Workers' 25 MiB limit; see [Binary catalog format](../src/catalog-format/record/README.md#binary-catalog-format-publiccatalogbini--manifest).
  Also emits
  `public/constellation-boundaries.json` (IAU boundary arcs precessed to
  ICRS + the fade-quantile table; `/src/catalog-format/boundaries/README.md`).
- `binaries/` — binary-system pipeline → `data/binaries/multiples.tsv`
  (two rows per physical pair, with sep+PA+epoch+Δmag columns) and
  `public/binaries.bin` (runtime artifact, one record per pair, for
  the `BinaryOrbitField` per-frame Kepler walk).
- `wds/` — the WDS summary and ORB6 readers, shared by `binaries/` and
  `refresh/`.
- `distance-validation/` —
  [Vaidman 2025](/data/papers/index.md#vaidman2025) BA-supergiant
  cross-check.
- `refresh/` — Layer 2 external-catalogue refresh (manual,
  infrequent).
- `probes/` — JPL Horizons fetch for the five Sun-escape deep-space
  probes → `data/probes/*.json`, plus the `public/probes/` mirror.
  Fetch is manual (`pnpm run fetch:probes`); only the mirror runs in
  the build.
- `ephemerides/` — JPL Horizons fetch for the nine planet
  osculating-element tables → `data/ephemerides/*.json`, plus the
  `public/ephemerides/` mirror. Fetch is manual
  (`pnpm run fetch:ephemerides`); only the mirror runs in the build.
- `colour/` — blackbody → sRGB LUT generator.
- `milkyway-calibration/` — the resolved catalogue measured against the
  Milky Way band model off a built `catalog.bin`
  (`pnpm run measure:band-resolved`): the
  [Leinert 1998](/data/papers/index.md#leinert1998) cap rows and the
  resolution-hole table, written as one generated module into
  `src/astro-core/milkyway/calibration/`. A manual bake: the build stops
  when a catalogue rebuild moves a column it measures.
- `release/` — `deploy.yml`'s release steps: checks each uploaded version
  on its preview URL before it takes traffic, and derives one version
  + tag + GitHub release per
  releasing commit since the last release pushed. Not part of
  `pnpm run build`.
- `sid/` — SID registry tools: the allocation `build:catalog` runs over its
  records (the writer of the catalogue's registry partition,
  `data/sid/ledger.tsv` and `events.tsv`; `build:local-group` and
  `build:clouds` write their own), DR-churn risk-set export and DR
  reconciliation classifier. See `docs/sid.md`.
- `perf/` — the human-armed headless perf runner (`pnpm run perf`):
  drives `debug.priceFrame()` in Playwright Chromium at the canon
  vantages and prints the differential table. Clocks only, never a
  pixel; launches only past the operator's `.perf-go` marker
  (`hooks/perf-guard.sh`). Not part of `pnpm test` or the build.
- `site/` — what the public pages are derived from: the figures they
  quote (read by `vite.env.ts` at config load), the markdown rendition
  the site pass emits as `dist/index.md`, and the plugin that appends the
  citation index to a page's JSON-LD (`site/README.md`).
- `doc-figures/` — counts quoted in docs, generated from the committed
  `*-expected.json` snapshots (`pnpm run docs:figures`). Run it after any
  snapshot regeneration. Not part of the build.
- `hooks/` — Claude Code guard hooks (PreToolUse / SessionStart).
- `ci/` — helpers only `.github/workflows/` runs: the catalogue build
  cache's key.
- `pipeline/` — the step table and runner design: one model of which step
  writes which file, in what order, and when each is stale. Every build
  step runs through its runner.
- `clouds/`, `cloud-surfaces/`, `dust/`, `local-group/`,
  `local-bubble/`, `textures/` — per-layer build helpers.
  `local-bubble/` turns the
  [Pelgrims 2020](/data/papers/index.md#pelgrims2020) inner-surface
  HEALPix map into `public/local-bubble.bin` (shell mesh), cross-checked
  against the [Edenhofer 2024](/data/papers/index.md#edenhofer2024) dust grid;
  `cloud-surfaces/` traces per-cloud isosurface meshes from the
  [Edenhofer 2024](/data/papers/index.md#edenhofer2024) posterior (offline,
  LFS-committed).

## What ships

Vite copies every file in `public/` into `dist/`, and the deploy uploads
all of `dist/`. So `public/` holds only what the client fetches.
A hand-off between build stages that no client code reads —
`catalog-row-index-map.json`, `catalog-pair-ends.json`, `own-distance-errors.tsv`, `binding-integrity-verdicts.tsv` — goes in
the gitignored `build/` instead, where it costs no deploy bytes and
counts against no asset limit.

Cloudflare Workers rejects any single asset over 25 MiB
(`WORKERS_MAX_ASSET_BYTES`, `release/asset-size-pure.ts`).
`pnpm run check:asset-sizes` walks a built `dist/` against it; CI's
`Deploy asset sizes` step runs it on every PR, so an oversize file fails
the PR, not the post-merge deploy.

## Preprocessor idempotency

Every build step — the catalogue chain (`build:binaries`, `lineage:codes`,
the four generators `build:classic-ids`, `build:wgsn`,
`build:astrometry-request` and `build:membership`, `build:errata`, `build:catalog` and
`build:binaries-runtime`), the two layer emitters `build:clouds` and
`build:local-group`, and the six `build:<layer>-sync` mirrors — runs
through the step table's runner ([pipeline/README.md](pipeline/README.md)):
each `package.json` target is `run.ts <step>`, which runs that step and every
step upstream of it in data-flow order, and skips each on a **content-hash
stamp**, never on mtimes. A stamp (`build/stamps/<step>.json`, written by the
runner alone) records every input the step read — its esbuild import closure
(`src/client/` modules included) and every declared source and count
snapshot it reads — and every output it wrote, and the step is fresh while both re-hash the same. The stamp
is cleared before the step runs and written only once it exits 0 with its
declared outputs in place, so a failed or interrupted build always reruns.
Unstamped families (the lineage baseline and diff) are never recorded. A
no-op `build:data` (all seventeen build steps fresh, every manual step checked)
takes about ten seconds on a warm page cache, measured 2026-11-04; the mirrors'
~0.5 GB of inputs and outputs are re-hashed within it.

An unchanged input invalidates nothing, so a rebuilt `multiples.tsv` with
identical content leaves the catalogue skipped. Forcing a rebuild:
`run.ts <step> --force`, which reaches every build step the run selects, or
delete the stamp. `--update-snapshots` reruns each named step even when fresh and rewrites
the count snapshots of every step it runs. `build:data` is `run.ts data`, every step on the table,
so a stale catalogue is rebuilt before the binaries read its row-index map.

## Building in a worktree

A worktree Claude Code creates starts with the main checkout's build
outputs under `public/` and `build/` (the mirrors' ~0.3 GB among them, by `du -ch` over their public/ outputs) plus
their stamps: `.worktreeinclude` at the repo root
lists them, and the harness copies those gitignored files in at creation. The
stamps make the copy safe — when the worktree's inputs match what the main
checkout last built from, the dev server starts without rebuilding; when they
differ (main checkout built from an older commit, a pipeline change on the
branch), the stamp mismatches and the step rebuilds. Every listed file is
one a stamp records, since a stamp is what tells a copy apart from the
worktree's own build. `build/lineage/` is among them, and seeding it from an
older commit is safe for a second reason: its header records the input map it
was built from, and the lineage diff checks that against the merge-base's
([The verdict](catalog/lineage/baseline/README.md#the-verdict--one-map-comparison)).
Every listed file is an output of a step `build:seed` runs
([Seeding builds](#seeding-builds--buildseed)), so refreshing the main
checkout's seed is that one command. The list itself is gitignored and
`build:seed` writes it before building, from the step table (`pnpm run
worktree:include`, [Derived checks](pipeline/README.md#derived-checks)):
every file, stamped output family and stamp of those steps under `public/` or
`build/`, and nothing else, so nothing a stamp records can be missing from a
fresh worktree. A checkout that has never run `build:seed` has no list, and
its worktrees build from scratch. The lineage baseline copies and diff are declared unstamped
(`stamped: false`) and never seeded, since a worktree pins its own baseline; a
stamp never records them, so their absence leaves the step fresh. A worktree
made any other way
(`git worktree add`) builds from scratch.

The private paper-store link is not in that list — the harness's copy skips
symlinks — and reaches every worktree through
[paper-store-link](hooks/README.md#how-paper-store-link-works) instead.

`pnpm run dev` preprocesses and then serves, so starting the worktree's dev
server builds whatever is missing or stale; a cold catalogue build takes about
six minutes. `pnpm run build` is the headless equivalent when no server is
wanted, and Alex runs one dev server per worktree, each on its own port. A
missing `public/` is a setup step, never a reason to route work back to the
main checkout — not a perf run, not an artifact-backed suite, not anything.

**Never symlink the main checkout's `public/` into a worktree.** Any build in
the worktree then writes *through* the symlinks into the main checkout's
`public/`, leaving it with artifacts that disagree with each other.
**Copy** artifacts, never link them. The runner refuses to load the step table
when a build step's declared output, or a folder above it, is a symlink, and
`tests/artifact-freshness.test.ts` catches the mismatch a write through a
link leaves.

A clobbered main checkout repairs itself: its stamps record the outputs it
built, so the next build there sees them rewritten and rebuilds.

## Heavy commands — `heavy.sh`

`bash scripts/heavy.sh [--landing] <command…>` runs the command once it holds
one of `HEAVY_SLOTS` (default 2) slots shared by every checkout and worktree
on the machine, and the 1-minute load average is below the core count. Each
run writes a ticket `[0]<start ns>.<pid>` into `$TMPDIR/stellata-heavy/`: the
command, then a last line `waiting`, `waiting-landing` or `running`. Registering and claiming a
slot each happen under one file lock (`.lock`), so tickets of one kind appear in
the order their names sort and two waiters never claim the same slot. A ticket whose
process is gone is cleared on sight.

- **Order.** A waiter starts once fewer live tickets than slots either sort
  ahead of it or are `running`; without `--landing`, that is arrival order.
- **`--landing`** prefixes the ticket's name with `0`, which sorts it ahead of
  every stamp: it takes the next free slot, before every job whose command
  has not started, one waiting only on load included, and no job behind it
  starts until it has. Landing tickets keep arrival order among themselves. A running command is never stopped.
- **Older scripts in the queue.** A worktree on an older branch runs its own
  `heavy.sh`, whose tickets have no state line and which counts only the names
  ahead of its own. While such a ticket is live, `--landing` joins in arrival
  order and says so, because a job sorting in ahead of one already running
  could exceed the slots; a later landing job joins behind it in turn. An old
  waiter that arrives after a landing ticket
  counts it as ahead, like any other.
- **Load** is the second gate, for work started outside the script (a dev
  server, another session); after `HEAVY_LOAD_WAIT_S` (default 600 s) of load
  at or above the cores, the command runs anyway.

The exit status is the command's; TERM, INT or HUP stops the command and every
process group below it, then frees the ticket. Who runs what through it, and who passes
`--landing`: [Heavy commands share the CPU](/.claude/skills/stellata-pickup-epic/SKILL.md#heavy-commands-share-the-cpu).
`scripts/heavy.test.ts` pins the slots, the order, `--landing`, the dead-ticket
clear, the signals and the load condition. The ticket name, the lock, the liveness check
and the process-group stop are `run-queue.sh`'s, sourced by `heavy.sh` and
`build-seed.sh` alike.

## Seeding builds — `build:seed`

`pnpm run build:seed` (`build-seed.sh`) runs `bd dolt push`, writes `.worktreeinclude`, then runs `build:data` through
[`heavy.sh`](#heavy-commands--heavysh) — every build step
on the table, exactly the steps whose outputs seed a new worktree
([Building in a worktree](#building-in-a-worktree)) — with one build per
checkout. `build:membership` is among them, which keeps the main checkout holding the
lineage baseline a worktree diffs against.

The push is here because every landing runs `build:seed`, and it is what
carries beads state to the remote (`refs/dolt/data`): bd's git hooks push
nothing. It runs ahead of the `heavy.sh` queue, so a run stopped while its
build is queued has already pushed, and a run stopped mid-push leaves the push
to the one that replaces it. A push that fails, or is still going after 300 s
(`SYNC_TIMEOUT_S`), never stops the build: the run
prints `beads sync failed` and, when the build succeeded, exits 75.

Each run registers `build/build-seed/<start ns>.<pid>`
before looking at the others, then stops every older live run and waits for it
to exit, or exits at once if a newer one is registered; so the newest run
builds and no two ever build at the same time, however many start together. An
entry whose process is gone is deleted on sight.

A stopped run exits only once every process its build started is gone
(`stop_group`, `run-queue.sh`): TERM each second to the build's process group
and every group below it, then KILL after 30 s (`STOP_WAIT_S`). `heavy.sh` and
pnpm each give their command a group of its own, so the build's first group is
never the whole of it. A run still queued in `heavy.sh` frees its ticket.
TERM is resent because a process forked an instant before can drop the first.
`scripts/build-seed.test.ts` pins the single build, the stop and the KILL. The superseded run exits 0 with
`superseded by a newer build:seed`; any other exit but 75 is the build's own status.
Nothing is forced — the step that was interrupted has no stamp and reruns,
every step that finished skips ([Preprocessor idempotency](#preprocessor-idempotency)).
A TypeScript step's outputs land all or none (`emitArtifacts`), so an
interrupted run leaves the previous set whole. On a dirty main membership's
lineage header's input map records the edited inputs, and a branch's diff
refuses that baseline when an edit touched one
([The verdict](catalog/lineage/baseline/README.md#the-verdict--one-map-comparison)). The
client is never run. Newest-run-wins covers `build:seed` runs only; a plain
`pnpm run build` or `pnpm run dev` in the same checkout is never stopped, and
the runner's per-step locks serialise it with a seed run step by step
([The runner](pipeline/README.md#the-runner--runts)).
