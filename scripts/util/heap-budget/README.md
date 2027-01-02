# CI heap budget

A heavy build step runs with its V8 heap capped at its share of the CI
runner's heap limit, so a step that would run out of heap on the runner runs
out on every machine.

- `heap-budget-pure.ts` (+ test) — `CI_HEAP_LIMIT_MIB`, `CI_HEAP_HEADROOM`,
  `HEAP_BUDGET_MIB` (their product, floored), `heapCappedEnv` (the cap as
  `NODE_OPTIONS`), `heapRuntimeVerdict` (the Node major against `.nvmrc`'s),
  `HEAP_CAP_NOTE` (what the runner appends to a capped step's failure) and
  `nodeMajor`.
- `heap-budget.ts` — `nodeRuntime()`, this process's Node major and the
  pinned one.
- `heap-budget.test.ts` — `heapCappedEnv` under real `tsx` processes holding
  a known live heap: one above a small cap fails, one below passes.
- `heap-script-fixture.ts` — test-only: `scriptStatus`, a generated script's exit
  status under a given environment, for both tests that need V8's own limit.
- `stage-chain.ts` (+ test) — `stageChain`, how a capped step's `main` runs
  its stages (#a-step-is-a-chain-of-stages).
- `capped-mains.test.ts` — every capped step's `main` runs through it.

The runner (`../../pipeline/runner.ts`) applies it to every build step whose
entry in `steps.ts` carries `heap: 'ci-budget'`
([Step table](../../pipeline/step-table/README.md#the-step-table--stepsts)).
The cap is a V8 start-up flag, so it is set where the step's process starts,
never inside the step.

## Why the runner, not the machine

A workstation build is no evidence that CI can run the same step: the
catalogue job's `ubuntu-latest` runner gives Node a V8 heap of about 4 GiB,
and a step whose live data nears that fails there with `JavaScript heap out
of memory` while passing locally. `CI_HEAP_LIMIT_MIB` is the runner's
old-space limit, V8's 4,096 MiB default there (a Node 24 out-of-memory log
reports 4,104.1 MiB committed, as "MB"); `CI_HEAP_HEADROOM` (0.85) is the
share a step may use, so a step that grows between builds still fits on the
runner. Figures are MiB, the unit V8's own log uses.

## Completing is the measurement

The cap is the check: a capped step that completes fits the budget, and one
that runs out of heap fails with V8's `JavaScript heap out of memory`, which
the runner reports as the step failing under the cap. Nothing it would have
emitted lands. No figure is sampled. V8 records live heap only at full
collections, which are sparse under a roomy heap, so a sample misses the
peak between them (it read 815–894 MiB for a pull replay that needs
1,313 MiB), while the heap in use at any other moment counts garbage.

**The runtime is part of the measurement.** The same `build:catalog` holds
about 45% more live heap under Node 24 than under Node 26 (measured
2026-10-30: 4,042 MiB against 2,782 MiB), so a pass under one major says
nothing about another. `.nvmrc` is the one place the Node version is named:
every workflow's `setup-node` reads it (`node-version-file`), and the runner
fails a capped step without running it under a different major. Run heavy
steps locally under the pinned Node.

When a step is legitimately bigger, shrink what it holds first — the
placement lineage keeps lines, not objects
([Storage and cost](../../catalog/lineage/storage/README.md)). Raising
the runner's heap (`--max-old-space-size` in CI) is the owner's call, and
moves `CI_HEAP_LIMIT_MIB` with it.

## A step is a chain of stages

A local stays reachable until its function returns, so a table a `main` holds
counts against the heap through every later stage. A capped step's `main` is
therefore `emitArtifacts(await stageChain(first, …, emission))`: each stage
takes what the one before it returned and nothing else, and that hand-off is
unreachable once the stage reading it returns. What a later stage needs goes
into the hand-off's type, so what stays live is the list of its fields.

- The types refuse a hand-off with a field the next stage does not declare,
  and one missing a field it does. They see what a stage declares it returns,
  one level deep: a closure over a table, or a table inside a field, is still
  held.
- **Build a hand-off as a literal**, its nested groups included, against a
  named type. The compiler refuses an undeclared field in a literal, and lets
  one through in a rest or spread object.
- `capped-mains.test.ts` fails a capped step whose `main` does anything before
  the chain.
- Inside a stage the same rule is a matter of functions: a stage that reads a
  table early and builds something large after is two stages.

## Measured need

How close a step runs to the budget is read by bisecting the smallest
`--max-old-space-size` it completes in, as
[How big a table may be](../../refresh/pull/README.md#how-big-a-table-may-be)
did.

### build:binaries

`build:binaries` completes at `--max-old-space-size=2900` and runs out of heap
at 2,800 (Node 26.15, 2027-01-02, run with `--any-baseline`), 17% under the
budget. It runs out while Stage 1 loads the reference tables. Its brightness
and spectral tables are read after Stage 3 and cut to the bound components
([The light tables](../../binaries/components/README.md#the-light-tables)), and
its Gaia rows are calibrated as they are read
([One calibrated Gaia map](../../catalog/membership/magnitude-term/README.md#one-calibrated-gaia-map)):
with the published rows held beside them it ran out at 3,200.

### build:classic-ids

`build:classic-ids` completes at `--max-old-space-size=1100` and runs out of
heap at 1,000 (Node 26.15, 2027-01-02, run with `--any-baseline`), 68% under the
budget.

### build:astrometry-request

`build:astrometry-request` completes at `--max-old-space-size=1900` and runs out
of heap at 1,800 (Node 26.15, 2027-01-02), 45% under the budget.

### build:catalog

`build:catalog` completes at `--max-old-space-size=3100` and runs out of
heap at 3,000 (Node 26.15, 2027-01-02, the step run with `--any-baseline` so
every stage's lineage diff ran, each against a baseline from the same inputs):
11% under the budget. It runs out at the end of the manifest walk, as the walk
writes placement's lineage with the reference tables and every walked record
held, so the walk is where a saving would count. SID allocation's working set
comes after the reference tables are released
([Heap](../../catalog/stages/README.md#heap)); beside them it pushed the step
past the budget.

A wide diff costs little of it, since no diff holds its changed lines
([Run-to-run diff](../../catalog/lineage/README.md#run-to-run-diff)). Against a
baseline altered in one key of every eight, 121,891 of placement's among them,
the step also completes at 3,100. Against one altered in every line of every
stage, a catalogue-wide change, it completes at 3,300 and runs out at 3,200: 5%
under the budget. The diff texts sit outside the V8 heap and are held until the
step's one emission: 3.0 GB of them in that last case, for a peak resident set
of 8.5 to 10 GB (Node 26.15, 2027-01-02, `--against` the altered baseline). The
runner has 16 GB (GitHub's standard `ubuntu-latest` for a public repository).
The heap cap does not bound this memory and no check guards it.

**A record's fields are listed where it is created.** V8 stores a field added
later, or spread into the literal, outside the object, and past about a dozen of
those turns the object into a hash table. The walk's record gains 14 fields after
it is built ([Field groups](../../catalog/record/README.md#field-groups)); two
fewer in its literal once tipped every record over at the last of them, 617 MiB
in one pass. `rowResolver`'s literal therefore names each designation instead of
spreading them, and `../../catalog/parse/stars-parse.test.ts` holds that a record
keeps its fast layout through every group.

The runner refuses `--any-baseline`, so the step runs under `node` directly,
handed the input map a prior `pnpm run build:catalog` stamped; bisect `<N>`:

```bash
node -e "process.stdout.write(JSON.stringify(require('./build/stamps/build-catalog.json').inputs))" > build/catalog-inputs.json
PIPELINE_STEP_INPUTS=build/catalog-inputs.json PIPELINE_STEP=build:catalog \
  node --max-old-space-size=<N> --import tsx scripts/util/launch.ts scripts/catalog/build-catalog.ts --any-baseline
```

For a wide diff, write an altered copy of the current lineage outside `build/`
and run the same command with `--against <dir>` in place of `--any-baseline`.
`n=8` alters every line of one key in eight, `n=1` every line:

```bash
for f in build/lineage/*.tsv.gz; do
  gunzip -c "$f" | awk -F'\t' -v n=8 'NR > 1 && $2 != key { key = $2; k++ }
    NR > 1 && k % n == 1 % n { $0 = $0 ($NF == "" ? "i259:1" : "x") } 1' | gzip -1 > "<dir>/$(basename "$f")"
done
```

A run rewrites `build/lineage/` and `public/`, so copy both aside first and
put them back, or rebuild the step.

### build:membership

`build:membership` completes at `--max-old-space-size=2700` and runs out of
heap at 2,600 (Node 26.15, 2027-01-02, the step run with `--any-baseline` so its
lineage diff ran against a baseline from the same inputs; it also reached its
last check at 2,700 against a release baseline whose every roster record was
under another key): 22% under the budget. The peak is the end of the membership phases, before the
[release baseline](../../catalog/membership/release-baseline/README.md) is
read, the input tables and the
phases' indexes still held; both are released before the identity rows, lineage
and ledgers are built ([Heap](../../catalog/membership/README.md#heap)). Held
through that step, the build ran out at 3,300, and intermittently at the 3,481
cap. Bisect it with the command above, reading
`build-membership.json`'s inputs and naming the `build:membership` step and
`scripts/catalog/membership/build-membership-manifest.ts`.
