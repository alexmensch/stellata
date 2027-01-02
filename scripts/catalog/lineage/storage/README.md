# Lineage storage — format, cost and budgets

How a stage's lineage is stored and what it costs: the file format, each
stage's measured size and write-time budget, and how every stage's lines are
held as strings, spilling to disk while another stage's are held. The row
contract they store is [../README.md](../README.md#row-contract).

```
scripts/catalog/lineage/storage/
  line-spill.ts (+ test)   LineSpill: a stage's lines in a temporary file
                           while another's are held (#holding-lines).
  lineage-layout-pure.ts   LINEAGE_LAYOUT, the lineage folders, absolute.
                           Their names, the stage specs and their output
                           declarations: /src/catalog-format/pipeline-outputs/.
  phase-clock-pure.ts      phaseClock: the budget line's per-phase split of
    (+ test)               the timed window.
```

`LineageBudget` and the timed window it bounds live in `../stage-lineage.ts`.

## Format and budgets

`build/lineage/<stage>.tsv.gz`: gzip level 1, sorted by key, every record at
every stage, no reduced-detail mode.

A design-time probe on 1M synthetic rows (2026-10-21) chose the format: the
bulk is Gaia ids, which no format compresses much, and Parquet with zstd
came out about 15% smaller at five to nine times the write cost and the
loss of `zgrep`. The catalogue store's format, measured on a real build
against these files, is
[its own](/src/catalogue-interface/format/README.md). Its per-stage size is
not a sizing figure: plan a new stage from the measured budgets below, and
every build prints its own
(`<stage> lineage: N bytes gzipped`). With `build/lineage.previous/` a
checkout holds about twice the current build, and each new worktree copies
one build's worth in.

The real stages' write time and disk are pinned as a budget: each stage
passes `stageLineage` (`../stage-lineage.ts`) a `LineageBudget`. A run over
its size (`gzipBytes`) fails its emission, since the same rows gzip to the same
bytes on one machine. A run over its write time (`writeMs`) lands, with a GitHub
`::warning::` line naming the stage, its time, the limit and the per-phase split,
which CI shows on the run's summary: the same rows' time swings
several-fold with the machine (`pairs`' render 0.25–1.41 s on CI over unchanged
render code), so a warning is a prompt to compare that split with other runs'. Membership, measured 2026-11-12 on the full tree:
1,651,103 rows (165 MB plain, 17.4 MB gzipped) plus 975,840 identity rows
(22.3 MB gzipped), 39.6 MB together, 1.4 MB under its budget: a change that
adds a row to every record raises the budget with it. The timed window is everything lineage
adds to the build — the baseline headers' file re-hash, the base's input
re-hash each verdict asks for, producing the lines (`lines`, a function the
window calls: a spill reads back there), the diff, rendering,
gzip and invariants: about 8.2 s with a diff
against a full baseline. The merge-base input re-hash measured 116 ms for
membership on a branch where 34 of its 167 inputs differ (2026-11-15,
`inputHashesAt` over `inputHashes(stepInputPaths('build:membership'))`); a
changed 204 MB LFS input adds its own hash of the local object. The header's input map is not in it: a stage hands
`stageLineage` the input hashes the runner took for its step's stamp before
starting it (`stepInputHashes`, `../../../util/step-input-hashes.ts`), so no
step hashes its own input set. `build:catalog` does hash the inputs of the two
stages it reads, membership and pairs, from disk, once per build
(`upstreamFilesAt`), to judge their headers
against the base: membership's 153 paths in 275–352 ms (2026-11-05,
`onDiskHashes(stepInputPaths('build:membership'), {})`), inside the first
catalogue stage's timed window, whose
`baseline` phase took 1.7–2.2 s for both stages and the step's own base map (2027-01-02).
A binding derivation's row carries only its winner, route and component
letters; the binding-review columns ride the rows the queue lists — a
contested or collision verdict and a disposition — since the candidates and
refusals are rows of their own. `MEMBERSHIP_LINEAGE_BUDGET` pins 41 MB and
20 s: a CI run that diffs against a restored merge-base baseline took
11.2 s (2026-11-06) and another 19.8 s, 5.8 s of it the diff (2026-12-26),
against 9.8–13.3 s with no diff. Every other stage's
measured budget sits beside its contract: [component-binding's](/scripts/binaries/resolve/README.md#binding-lineage),
[resolve's](/scripts/binaries/resolve/README.md#resolve-lineage),
[astrometry's](/scripts/binaries/astrometry/README.md#astrometry-lineage),
[orbits'](/scripts/binaries/orbits/README.md#orbits-lineage),
[system-placement's](/scripts/binaries/placement/README.md#system-placement-lineage),
[pairs'](/scripts/binaries/README.md#pairs-lineage),
[anchors'](/scripts/binaries/multiples/README.md#anchors-lineage),
[masses'](/scripts/binaries/multiples/README.md#masses-lineage),
[runtime-pairs'](../../companions/relations/README.md#runtime-pairs-lineage),
[classic-ids'](../../classic-ids/README.md#classic-id-lineage),
[allocation's](/scripts/sid/README.md#sid-events),
[promotion's](../../companions/promotion-lineage/README.md#promotion-lineage),
[overlap's](../../overlap/README.md#overlap-lineage),
[multiplicity's](../../multiplicity/README.md#multiplicity-lineage),
[placement's](../../distance/README.md#placement-lineage),
[brightness-colour's](../../photometry/README.md#brightness-colour-lineage),
[size's](../../spectral/README.md#size-lineage),
[coherence's](../../multiplicity/README.md#coherence-lineage) and
[naming's](../../naming/README.md#naming-lineage). Placement's 349 MB plain outruns
V8's longest string, so stage files and diffs are written and read as UTF-8
bytes in chunks, and the diff walks the baseline a key at a time
(`streamLineage`) rather than holding it.

## Holding lines

A stage that size cannot hold its rows as objects either: 3.9 million
`LineageRow`s, beside the `Placement`s they came from, are about 1.7 GB of
heap. So a stage hands `stageLineage` lines, never rows, and placement,
brightness-colour and size serialise each record to their lines inside the
walk, keeping only the strings; the diff reads the baseline as lines too,
and only a reader that needs fields (trace, a ledger view) decodes them.
Even as strings the three stages' 8.8 million lines (placement 3.9M,
brightness-colour 4.0M, size 0.96M) overrun the heap budget together, so
brightness-colour's and size's go to a `LineSpill` each during the walk and
are read back one stage at a time, once placement's lines are released.
