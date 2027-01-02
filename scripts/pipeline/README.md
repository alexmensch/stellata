# Pipeline — the step table and the runner

One model of the build pipeline: a typed table of steps, a runner that orders
and gates them, and the content stamp as the only freshness test. This README
is the design; [Files](#files) maps it onto the code. `step-table/steps.ts` holds every
`build` step (`steps.test.ts` pins their order and edges; `MIRROR_STEPS`
the six mirrors) and every pull and bake (`MANUAL_STEPS`, each run by hand
through `record.ts`, the two Horizons fetchers among them).

## The model

Every producer of a file under `data/`, `public/` or `build/` that the build
or a pull depends on is a **step**. Report, draft and on-demand writers,
Vite and the seed wrapper are not: `step-table/non-step-writers.ts`'s
`NON_STEP_WRITERS` names each with its kind and its `declareOutputs`
constants, and `tests/step-coverage.test.ts` holds every `declareOutputs`
constant under `scripts/` to an entry in `steps.ts` or there, and every
`build:` / `fetch:` / `refresh:` script to one of the two or a run of the
runner.

A step's outputs are declared once, its inputs are derived, and the order of
steps follows from which step reads which file. The runner runs the steps it
may run, checks the ones it may not, and decides freshness the same way for
all of them: hash what the step read and what it wrote, and compare with the
record of its last run.

Record lineage (`catalog/lineage/README.md`) is the companion half: the step
graph says which step made which file, lineage says why each record in it is
as it is.

`pnpm run build` and `pnpm run dev` run the data build through the runner,
then Vite.

## Step kinds

| Kind | Runner runs it? | Record | Stale when | Today |
|---|---|---|---|---|
| `build` | yes | `build/stamps/<step>.json` (gitignored) | an input or an output hash moved | the catalogue chain, the four generators, binaries, clouds, local-group, the mirrors |
| `pull` | never | `data/stamps/<step>.json` (committed) | its request rows, a data input, its query or an output hash moved, or a service that answered it left its list | every `refresh:*` (the two Edenhofer variants among them); both `fetch:*` |
| `bake` | never | `data/stamps/<step>.json` (committed) | an input, its projection of a file it reads, or an output hash moved | dust, local-bubble, cloud-surfaces, textures, icons, og (Python); `measure:band-resolved` (TypeScript, declared as a TypeScript pull is) |

A step the runner never runs is a **manual** step. When one is stale, the
runner skips every step that reads its outputs (transitively), still builds
everything else, then exits non-zero naming each stale step's command. So
`pnpm run dev` does not start and CI fails, while unrelated layers still
rebuild.

SID allocation is not a step of its own: `build:catalog`, `build:local-group`
and `build:clouds` each allocate their namespaces in-process, and a failed
allocation fails that `build` step
([SID allocation](../catalog/README.md#sid-allocation)). Each appends to its
own registry partition under `data/sid/`, so every registry file has one
writer; each reads every partition's ledger and events, since SIDs are one
sequence across them ([Registry partitions](../sid/README.md#registry-partitions)).
That read is the registry loop ([Load-time rules](step-table/README.md#load-time-rules)).

## The step table

[step-table/README.md](step-table/README.md): what each step declares and
what the runner derives, how a Python pull's or bake's run is recorded and
checked (listings, probes, writes), and the load-time rules, the kept-loop
back edges and the registry loop among them.

## Freshness — one mechanism

A stamp is `{inputs, outputs}`, each a map of repo-relative path to content
hash (`util/build-stamp.ts` over `util/stamp-hash.ts`, `util/build_stamp.py`). An input that is code
hashes as its token stream without comments or docstrings
(`util/code-identity.ts`), so an edit that cannot change
what a step computes leaves it fresh; an output hashes as bytes. A step is fresh when
its input set re-hashes the same and every recorded output re-hashes the
same. For a build step the input set is computed now; for a manual step it
is the recorded set, re-hashed. A missing or unparseable stamp is stale.
Hashing costs about a second per gigabyte on a warm page cache, measured over
today's stamped steps (about 1.1 GB) on a fast workstation. The runner also
re-hashes every manual step's record (`data/` is about 1.5 GB) and starts the
`--describe` of every manual step that describes itself (every pull, and a
bake that reads a projection) on every run; the runner core quotes a no-op data
phase before and after, warm and cold, on that machine and on a GitHub Actions
runner, which is much slower, and optimises only if that number warrants it.

A **pull's stamp** adds three fields:

- **query hash**, compared: the ADQL text or URL template, batch values
  excluded, with each mirror's form of it where that differs;
- **answering services**, checked against the declared service list (primary
  and fallbacks): one no longer on it stales the pull. Adding or reordering
  services does not, since a service that was never asked cannot have moved
  the data, unless the new one names one of the pull's tables differently,
  which changes the query text above. A record naming none is not checked
  until its next run that a service answers;
- **upstream release**, recorded only: no network call can read it at check
  time.

Its inputs are the request rows and the data files it read. A file the pull
reads only to work out what to ask for counts through the request it yields,
not its bytes: the SIMBAD pulls read the whole manifest to derive their keys,
so the record holds the hash of the derived request list, and an edit that
leaves the list unchanged leaves the pull fresh. The list is computed with no
network call, under `--describe`. Such a file is named in the record's
`requestFrom`, never in its inputs, and so is every member its source reads it
through (`PullRequest` takes the declarations and `filesOf` lists them): it orders the pull after the file's writer,
so the pull is judged against the manifest this run rebuilt, and is never
hashed itself.
Every data input of a pull is [declared](step-table/README.md#a-pulls-inputs-are-declared), or a test fails.

A bake follows the same rule. `cloud-surfaces` reads `public/clouds.json`
only for the geometry it traces (positions and extents) and the SID it keys
each surface by, so its record holds the hash of that projection: a name
change in `clouds.json` leaves it fresh, a geometry or SID change stops the
build. The bake record is the only owner of that fact. Its `requestFrom`
orders the bake after `build:clouds` as a pull's orders the pull, so the
check reads the `clouds.json` this run rebuilt.

A TypeScript bake that reads the built catalogue describes itself the same
way, through `catalogColumnsProjection` (`../catalog/columns/`):
its record holds a hash of each float32 record column it reads, and
`requestFrom` names `public/catalog-manifest.json`, ordering it after
`build:catalog`. The catalogue's bytes are never an input, nor is the
catalogue's count snapshot (declared, and named only by `build:catalog`'s
check), so a rebuild
that moves a name or any column the bake does not read leaves it fresh, and
a committed record needs only those columns, not the whole build, to come
out identical on another machine. The bake passes the same field list to
`readCatalogColumns` and to the projection, so what it hashes is what it
measures. Each run's describe reads the whole catalogue in one `tsx`
process: four columns of the 93 MB catalogue took about 0.3 s and 300 MB
peak memory on a fast workstation (2026-11-05); unmeasured on a CI runner.

An **external dataset** a baker reads from outside the repo is a pull of its
own, whose query is the dataset's identity and version: the two variants of
the [Edenhofer 2024](/data/papers/index.md#edenhofer2024) map (one Zenodo
record), `main` behind `dust` and both behind `cloud-surfaces`, fetched by
the `dustmaps` library into its own cache
([The Edenhofer 2024 pulls](../dust/README.md#the-edenhofer-2024-pulls)).
The audit hook records repo files only, so without that pull a new map
version would never stale either bake.
The pull's code is not an input: a refactor of the plumbing, or its port to
TypeScript, does not make a pull stale; a changed column list or `WHERE` does.
Each pull states its query as data, so the runner can hash the current query
without a network call: every pull prints it under `--describe` (a
TypeScript pull through its exported `describe`, which the launcher prints). A Python pull's describe
path imports the standard library only, since every build runs it and a
worktree has no `.venv` ([Python environment](../dust/README.md#python-environment); `steps.test.ts`, [step-table/README.md](step-table/README.md#files)).

### An owed re-pull

While a pull's service is down, one the step table marks `owable` can be **owed**:
its request has moved, and the build goes on from its last answers. Three are.
`refresh:tycho2`: `build:membership` fails on a shipped entry with no Tycho-2
row (`tycho2Cover`), so none is read as an entry Tycho-2 lacks.
`refresh:simbad-sptype` and `refresh:simbad-values`: a key they never asked
reaches no row, and the reader goes on to its next source or witness, or
queues the record. What `simbad_sptype.tsv` can then miss is a second object
holding a key one object already claims, which only the re-pull shows. Every
other SIMBAD pull has a reader that takes absence as SIMBAD's answer, so an
unasked key would pass its check unasked: no HD for a Tycho entry lets a pair
move stand (`refresh:simbad-tyc-hd`), no component letter lets a source past
the sibling gate (`refresh:simbad-wds-xids`), no object for a HIP keeps the
label (`refresh:simbad-idents`). Marking one takes a reader that tells
unasked from unanswered first.

`pnpm run <pull> --owe <bead>` (`owePull`) writes `owed` into the pull's
record: the hash of the request accepted without answers, and the bead that
owes the re-pull. The rest of the record stays as the last real run left it.

- The runner's verdict is `owed`: the pull's readers build, and every run
  prints the pull and its bead.
- It covers that exact request. A request that moves again, a changed query,
  input or output, or a delisted answering service stales the pull as ever;
  run `--owe` again for a moved request, with the bead the record already
  names: another is refused.
- A real run rewrites the record without it. A mark left when the request has
  moved back to the pulled one stales the pull, and `pnpm run <pull>` then
  clears it without a query.
- **Until a SIMBAD re-pull, a fresh build no longer means every key was asked.** A
  record whose key is new falls to the next tier of its cascade and nothing
  names it. So the change that owes a pull notes on the bead the request lines
  that moved (the `request` list of `pnpm exec tsx scripts/util/launch.ts
  <the pull's script> --describe`, on main and on the branch, diffed) and what to check
  once the service answers.
- Synthetic answers belong in unit tests, never in `data/simbad/`.

Manual-step stamps are committed because frozen data needs a committed record
of what produced it; `build/` is gitignored. One file per step, since several
write more than one file (classic-ids four, Tycho-2 two).

## Committed files depend only on the tree

A committed generated file is a function of what is in the repo: never of a
release tag, which is made after a PR lands, nor of the clock. Otherwise the
same commit fails its check, or goes quietly wrong, once a tag is published.
A date such a file states is written by the author in the declaration it is
generated from ([Reason codes](../catalog/lineage/reason-codes/README.md#the-rules)).

`tests/tree-only-outputs.test.ts` holds it: no TypeScript module in the import
closure of a step or hand-run writer whose outputs git tracks, or of the script
that runs it, reads `releaseAt()` or today's date. That covers `record.ts`,
which writes every manual step's committed stamp; the body of a Python step is
outside it. A step times itself with
`../util/stopwatch.ts`; a pull reads the wait a service asks for through
`../util/retry-after.ts`, which hands out a duration and never a date, so the
guard passes its clock read by name. Its `EXCEPTIONS` are four: a perf record, which
describes a run made on that version, that day; the membership gate's baseline,
which is a named release's manifest
([The baseline](../catalog/membership/release-baseline/README.md#the-baseline));
a SID event's date; and the
day a pull took its outside data (`source.retrievedUtc`, both `fetch:*`).

## The runner — `run.ts`

`run.ts <target…> [--force] [--update-snapshots] [--verify-committed]`

A target is a step name, or `data` for every build step on the table.

1. Load and validate the table.
2. Walk the steps the targets reach, in derived order.
   - A `build` step whose inputs include the output of a stale manual step or
     a failed step (transitively) is skipped. A step fails when it crashes,
     a check refuses its emission, its post-run declaration check fails, or
     its lock holder died (`locks.ts` in [Files](#files)).
   - Any other `build` step: take its lock, then check its stamp, then run or
     skip, then release. Taking the lock before the check is what lets a run
     that waited see the fresh stamp and skip.
   - A manual step is checked, never run. A check whose `--describe`
     cannot run (the file it projects is missing) fails the step.
3. Exit non-zero if any manual step was stale or any step failed, naming each
   stale step's command and each failure.

- **Lock**: one per step, an operating-system file lock (`flock`) on
  `build/locks/<step>`, so the kernel releases it when the holding process
  exits, crashed or not; the file left behind is never itself the lock. A
  running step holds its own lock exclusive and a shared lock on each step
  that writes its inputs, so two runs of one step serialise, and a reader in
  one run never sees a half-replaced set (the catalogue's chunks renamed one
  by one) from a writer in another. A manual step's check holds the same
  shared locks, so a pull is never judged against a request mid-replace.
  `build-seed.sh` keeps only its
  newest-run-wins rule and relies on the locks for the rest, so a plain build
  or `dev` beside a seed run can no longer interleave with it.
- **`--force`** reaches every `build` step the run selects, uniformly. It
  never runs a manual step.
- **`--update-snapshots`** is the one way a count snapshot is rewritten: it
  reruns each named target even when fresh (not the fresh steps upstream),
  and sets `UPDATE_SNAPSHOTS=1` for each step it runs, the one variable
  `snapshotCheck` reads. A forced rebuild therefore
  still checks counts. Every step it runs also gets `PIPELINE_STEP` set to
  its name, so a drift message names this flag rather than the variable.
- **`--verify-committed`** fails a step, fresh or built, whose declared
  outputs git tracks and whose working copy differs from the index, naming
  the files and the command; its readers are skipped as behind any failure.
  Git decides which outputs are committed; the declaration carries no
  committed mark. It does not force: a fresh step's stamp already vouches
  that its outputs are what its inputs build, since a committed output that
  differs from the recorded hash stales the step, and the rebuild then
  shows the diff. With `--force` every selected step is rebuilt first. CI
  runs it over `data` on every push, forced on main
  ([The data build cache](../ci/README.md#the-data-build-cache)).

## Recording a manual step — `record.ts`

`record.ts <step> [--force | --reask-empty | --owe <bead>] [args…]` is every pull's and bake's
`package.json` target, so a hand re-run is what keeps its record fresh. It
takes the step's lock, and the shared locks on the steps writing its inputs,
as the runner does, plus those on the writers of the files its describe
names (`requestFrom`; `locks.ts`'s `sharedLocks`), which a step with no
record yet has no graph edge from; skips a step whose record is fresh unless `--force`;
describes it; runs it (a Python step under `build_stamp.record_run`, a
TypeScript one through `tsx`, its inputs derived and hashed before the run, as a TypeScript build's
are); then writes `data/stamps/<step>.json` with `writeManualRecord`. Extra
arguments pass through to the step (`--dry-run`, `--synthetic`), which then always runs but writes no record: a partial or
non-standard run cannot vouch for the whole step, so whatever it moved
reads stale until a plain run. `--owe` runs nothing: it marks the record
([An owed re-pull](#an-owed-re-pull)).

The record counts as read every file the run read, listed or probed, except
its own outputs, a file named in `requestFrom` (it counts through the
request), an ignored file (a `.ckpt` batch cache, the dust bake's
`.voxels-*.npy`: no other checkout has one, so no listing counts it either),
and, for a pull, code. An ignored
write is scratch; any other write the step does not declare fails the run
and leaves the record as it was. `answeredBy` is the services that answered,
in first-answer order: a Python pull's run record carries them; a TypeScript
pull writes them to the file `PIPELINE_ANSWERED_BY` names
(`build/answered-by/<step>.json`, `../util/answered-by.ts`), which `record.ts`
reads once the step exits 0 and then removes. The other way, it hands a
TypeScript pull the services behind the outputs on disk where the pull may keep
their rows (`reusableServices`), never under `--force`; `--reask-empty` runs a
fresh step too, and refuses one whose describe does not say `incremental` ([Asking only for new
ids](../refresh/pull/README.md#asking-only-for-new-ids)). `release` is the description's.

## Loops through committed files

Fourteen places where a file feeds, directly or through other files, the step
that writes it. Measured 2026-10-27; the SIMBAD TYC → HD row 2026-11-15; the
binaries rows and the identifier pull's 2026-11-16.

| Loop | Disposition |
|---|---|
| manifest → `build:wgsn` → WGSN tables → `build:membership` | Broken. Whether each `data/naming/` eponym and dropped name reaches one record the authority does not name runs in the membership gate test over the committed tables; `build:wgsn` reads no manifest. |
| manifest → astrometry request → astrometry pull → `build:membership` | Broken. The request reads `binding-review-dispositions.tsv`'s `keep_source_id`s in place of the manifest, the only ids the manifest held beyond the candidate legs. Coverage holds by measurement, so the membership gate test asserts every manifest `gaia_source_id` is in the request (a test may read the manifest; a step may not). |
| … → astrometry pull → `build:classic-ids` → overlay → `build:membership` | Broken by the row above. |
| manifest → `refresh:tycho2` → Tycho-2 → `build:membership` | Kept until broken: both pulls still key on the manifest, and they ask different requests — `refresh:tycho2` the TYCs plus the manifest's HIPs, keeping every row whose `hip` names one ([The request set](../refresh/tycho2/README.md#the-request-set)); `refresh:simbad-tyc-hd` the TYCs only. The break: a TypeScript `build` step writes a committed request file carrying both parts — the TYCs of the seeded places ([`seedPlaces`](../catalog/membership/seeding/README.md)), which IV/25's are among, and the HIPs the records carry — and each pull reads its part. The HIP part is not optional: a HIP placed on one entry of a pair leaves the other unnamed, and a TYC-only request then drops that entry's row, so the next build no longer sees the pair. Request byte-identical to the manifest-keyed one. The pull's own check that every manifest TYC was pulled moves to the membership gate test, so the pull opens no manifest. |
| manifest → `refresh:simbad-tyc-hd` → `simbad_tyc_hd.tsv` → `build:membership` | Kept. The pull's request is the manifest's TYCs union IV/25's and every Tycho-2 pair's entries (`pairEntries`, off the Tycho-2 table), and the build reads the answer for every entry a record is seeded on ([The HD of a seed](../catalog/membership/seeding/README.md#the-hd-of-a-seed)). IV/25's part is manifest-free; the pair entries are not, since they come off the committed Tycho-2 slice the manifest selects, so this loop runs through the `refresh:tycho2` row above and is broken when that row is. Build and pull read the same Tycho-2 files, and Tycho-2 is in the pull's `requestFrom`, so a Tycho-2 change stales the pull. The file's bytes still move with the manifest, so the stale-pull stop still fires. |
| manifest → `build:binaries` → `multiples.tsv` → `build:membership` | Broken, and the step table refuses it as a cycle. Binaries' Stage 2 reads the manifest ([The manifest](../binaries/load/README.md#the-manifest)), so `build:membership` reads no `multiples.tsv`: the label merge's sibling rule reads SIMBAD's WDS cross-IDs ([An alias stops at the blend](../catalog/classic-ids/label-merge/README.md#an-alias-stops-at-the-blend)), and the change report's `multiples` column reads the baseline's `component-binding` lineage stage, which no step declares as an input. |
| manifest → binaries Stages 1–2 → astrometry request → astrometry pull → `build:membership` | Broken as the request row above: `build:astrometry-request` runs Stages 1–2 with the manifest withheld, and `../binaries/build-binaries.test.ts` asserts every source binaries binds is in the request or the magnitude pull. |
| `simbad_sptype` → `build:binaries` → `multiples.tsv` → `build:membership` → manifest → `simbad_sptype` | Broken twice: `build:membership` reads no `multiples.tsv` (the row above), and binaries reads only the WDS-keyed spectral types, which are their own pull and file (`refresh:simbad-wds-sptype`, `simbad_wds_sptype.tsv`) keyed on `simbad_wds_xids.tsv`, which the manifest never moves. |
| manifest ↔ `simbad_sptype` (the derivation's fourth binding source) | Kept. The request genuinely depends on the binding outcome. The stale-pull stop is its convergence check, put off while the pull is [owed](#an-owed-re-pull); re-pulling reopens the review queue, as `refresh/README.md` says. The same file also reaches the astrometry request (its derivation candidates), so manifest → `simbad_sptype` → request → astrometry pull → `build:membership` is a second path through this loop, covered by the same stop, or put off with it. |
| manifest → `simbad_sptype` → `refresh:simbad-idents` → `simbad_idents.tsv` → `build:membership` | Kept, an extension of the row above. The identifier pull's request is `simbad_sptype.tsv`'s oids ([The request](../refresh/simbad-idents/README.md#the-request)), so its reached-class rows (`**`, `V*`, `X`) move with that file; `build:membership` reads the pull for Flamsteed numbers ([The rule](../catalog/flamsteed/README.md#the-rule)). The same stale-pull stop covers it. |
| `build:astrometry-request` ↔ the astrometry pull | Kept, same check. The request's binaries share is Stages 1–2 run in-process, whose magnitude gate reads the pull ([The binaries' share](../catalog/astrometry-request/README.md#the-binaries-share-closes-a-loop-through-the-pull)). The share keeps rejected candidates, so the request grows rather than oscillates. |
| `build:catalog` reads the SID ledger and events it appends to | Kept: an append-only file whose committed prefix the step only reads; its stamp records the post-append hash, so the next run rebuilds once and appends nothing. |
| `build:catalog` ↔ `build:clouds` ↔ `build:local-group` through each other's registry partition (ledger and events) | Kept, the registry loop ([Load-time rules](step-table/README.md#load-time-rules)), which also covers the row before: each reads the union for the next SID and the retired state, and appends only to its own partition. |
| `build:naming-parity` reads its own `naming-parity.tsv` | Carries frozen columns forward deliberately; not a pipeline step. |

## Derived checks

Hand-kept lists become derivations over the table:

- `tests/artifact-freshness.test.ts` iterates every stamp in `build/stamps/`
  and `data/stamps/`.
- `.worktreeinclude` is gitignored and generated (`pnpm run
  worktree:include`, which `build:seed` runs before building) from the steps
  `build:data` selects in the loaded table: each one's declared files under
  `public/` or `build/` (`build/lineage/` among them), its stamped families
  there and its stamp, sorted. No copy is committed, so a step added to the
  table is seeded from the next `build:seed` on.
- `tests/bundle-content.test.ts` reads the mirror steps' declarations.

## Migration

- **Bootstrap.** One commit writes `data/stamps/<step>.json` for every pull
  and baker from today's request files, data inputs and the query text in
  today's code, adopting today's committed outputs as fresh. The lineage
  invariants (`../catalog/lineage/invariants/README.md`) vouch for
  Bailer-Jones (`placement.distance.bailer-jones-absent`) and the
  derivation's candidates (`membership.binding.unweighed-no-pulled-row`) and
  the overlay gate's (`classic-ids.unweighed-no-pulled-row`); Apsis and GSPC carry residual pins, which cannot
  show a stale request, and the SIMBAD, Tycho-2, binaries-astrometry and DR2
  neighbourhood pulls carry none, so those are adopted unverified. A baker's first
  record takes its inputs from today's hand list; its next run replaces them
  with the recorded set.
- **Order.** Runner core, then the stamped steps and the four generators, then
  the mtime steps and mirrors (clouds and local-group are TypeScript and each
  sets SIDs in its own record, so no step rewrites another's output), then CI's
  `--verify-committed`, then the derived checks. The four loop breaks ship
  with the slice that moves their step.

## Files

The table's own files are in [step-table/](step-table/README.md#files).

- `run_python_step.py` — a Python pull's or bake's command line under the
  recorder.
- `locks.ts` (+ test) / `lock_holder.py` — `holdLocks` starts a
  `lock_holder.py` child that takes each `flock` (Node has none) in
  step-name order and holds them until its stdin closes, so the locks go
  when the run exits however it exits. A holder that dies while its step
  runs has lost the locks with it, so the runner and `record.ts` each ask it
  (`stillHeld`) between hashing the outputs and writing the step's stamp or
  record, and again before a verdict stands, and fail the step when it does
  not answer. `lockSpecs`
  is that order; `holdStepLocks` takes a step's locks within a loaded table,
  for the runner and `record.ts` alike. A lock
  file is `build/locks/<step>`, `:` written `-` (`util/stamp-path-pure.ts`'s
  `stepFileName`, which names the step's stamp too).
- `freshness.ts` (+ test) — the one stamp test per kind: a build's inputs
  derived now, a manual step's committed record (its inputs, and a Python
  step's listings and probes, re-hashed) plus, for a step that
  describes itself (every pull, and a bake that reads a projection), its
  `--describe` (`describeStep`: `python3 -I -S`, or `tsx` for a TypeScript
  step), parsed into a `Description`: `pullQueryHash` hashes its query text,
  `requestHash` its derived request list, and its service list must hold every
  `answeredBy`. Every kind
  is also stale when a recorded output moved or a declared output is missing
  from the record. `buildFreshness` is a build step's verdict, the runner's
  and `tests/artifact-freshness.test.ts`'s alike. `writeManualRecord` is
  `readManualRecord`'s encoder, the one writer of `data/stamps/`.
- `runner.ts` (+ test) — `runSteps`: the walk of [The runner](#the-runner--runts)
  over a loaded table, the `Verdict` union (`fresh`, `built`, `owed`,
  `stale`, `failed`, `skipped`) matched exhaustively, and the exit status. A step
  marked `heap: 'ci-budget'` starts with its heap capped at the CI budget,
  and fails unrun under a Node major other than `.nvmrc`'s
  ([CI heap budget](../util/heap-budget/README.md)). The runner
  writes every build stamp itself once a step exits 0, its declared
  outputs exist and its lock holder still answers: inputs hashed before the run, those it also wrote (and,
  under `--update-snapshots`, all of them) re-hashed after
  (`stampedInputMap`, `../util/step-input-hashes.ts`).
  `pipeline-tree.ts` is the run's one root: table paths resolve against it,
  stamp keys are relative to it, and a step's build stamp (through
  `stampPath`), manual record, run record, handed inputs and lock folder sit under it.
  `run.ts` passes the repo root; tests pass a temporary folder.
- `run.ts` — the command line over `step-table/steps.ts`. Under GitHub
  Actions it also writes `built=true|false` (whether any step built) to
  `GITHUB_OUTPUT`, which gates CI's save.
- `build-files.ts` (tested through `runner.test.ts`) — `buildClaims`, the
  one statement of what a build step owns: its declared files, families and
  stamp. `buildFiles` is those that exist on disk, family members expanded,
  which is the set CI caches
  ([The data build cache](../ci/README.md#the-data-build-cache)).
- `worktree-include-pure.ts` (+ test) / `worktree-include.ts` (+ test) /
  `write-worktree-include.ts` — `.worktreeinclude`'s generator
  ([Derived checks](#derived-checks)). A family listing its names is
  written name by name; one with a pattern, as the glob `memberGlob` reads
  from it: each run of regex syntax becomes `*`, so the glob matches every
  member and a few names more (`catalog.bin.*`). A pattern it cannot read
  that way (unanchored, flagged, a top-level `|`, a literal glob metacharacter)
  throws rather than guess. `seedSteps` is `build:data`'s selection.
- `record.ts` / `record-args-pure.ts` (+ test) / `record-step.ts` (+ test) — [Recording a manual
  step](#recording-a-manual-step--recordts): `recordStep` and the
  `RecordOutcome` union (`fresh`, `settled`, `recorded`, `partial`, `failed`);
  `owePull` and its `OweOutcome` (`owed`, `refused`).
- `stales.ts` / `stale-steps.ts` (+ test) — `pnpm run stales [<ref>…]`: the
  build steps whose inputs or outputs this branch changed, and the build steps
  downstream of them. The branch's own changes are its differences from one
  merge of its merge-bases with main and every `<ref>` (`withoutBranch`).
- `manual-step-fixture.ts` — test support: `tsManualFixture` writes a
  TypeScript pull or bake and its outputs module under a fixture root and
  hands back its `record()` and `freshness()`, for every suite that records
  one (`record-step.test.ts`, `../catalog/columns/catalog-columns.test.ts`).
- `processes.ts` — how the runner and `record.ts` start a step: `runTs`, a
  TypeScript step under `tsx`, handed the input hashes taken before it
  started (`util/step-input-hashes.ts`), or `runRecorded`, a Python pull or
  bake under the recorder, whose `RunRecord` is read only when it exits 0.
  `tsxCommand` starts `tsx`'s CLI under the runner's own Node
  (`process.execPath`), never a `PATH` lookup, so a step and its describe
  run on the Node major the runner checked.

## Design pass

- **Q1, one owner per fact.** Step order: the data flow. Outputs: each step's
  declaration. Code inputs: the import closure (TS) or the run record (a
  Python pull or bake). Data inputs: the source constants (TS) or the run
  record (Python).
  Freshness, locally and in CI's cache: the stamp. Force, snapshot updating
  and committed-output verification: three runner flags.
- **Q2, wrong states.** Fresh, owed, stale, failed and skipped-behind-a-stale-or-
  failed-step are the variants of one verdict union the runner matches on
  exhaustively; a missing stamp reads as stale, never fresh.
- **Q3, when it is true.** A stamp is written only after the step's checks
  pass and its outputs land (`emitArtifacts`); the lock is taken before the
  stamp is read.
- **Q6, the force.** One table absorbs 3 stamped steps, 2 emitters, 6
  mirrors, 3 CI-only generators and 1 that runs nowhere, 27 pulls (25
  `refresh:*`, two of them the Edenhofer variants, and 2 `fetch:*`, all in
  `MANUAL_STEPS`) and 7 bakes; recount each with
  `MANUAL_STEPS.filter((s) => s.kind === 'pull').length` (`'bake'` for the
  bakes).
  Step kinds exist because two runner behaviours (run it; check it and stop)
  each hold several cases today.
- **Q7, copies.** The two stamp helpers stay one per language with one JSON
  shape, and CI keys no input set of its own.
