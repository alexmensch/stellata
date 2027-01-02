# Band floors — the least a dwell row must move to count

Every dwell row in both gates is banded at the pair's two-sigma standard
error, floored at a constant this folder owns. How the band itself is built
and read: [Reading the table](../diff/README.md#reading-the-table) and
[Reading `--against-pin`](../pins/README.md#reading---against-pin).

```
scripts/perf/floors/
  floors.ts (+ test)    DWELL_FLOOR_MS / DWELL_FLOOR_FRACTION, the
                        per-vantage COMPUTE_GATE (statistic and floor)
                        and CPU_SCATTER_FLOOR_MS, CPU_CLOCK_STEP_MS, and the
                        three functions both gates band through
                        (dwellFloorMs, computeFloorMs, cpuFloorMs). The test
                        derives both per-vantage tables from the archived
                        runs.
```

**One module for both gates.** `--baseline` (`../diff/`) and
`--against-pin` (`../pins/`) must floor the same row the same way: the
tighter of two gates is the one that decides, so a Tier 1 band under the
Tier 2 one it feeds would mark a move Tier 2 calls unresolved
([Perf pin](/RELEASING.md#perf-pin)).

## The whole-frame floor

`dwellFloorMs` is `max(DWELL_FLOOR_MS 0.25 ms, DWELL_FLOOR_FRACTION 1 % ×
baseline)`, under every frame row — the GPU stream, wall, throughput. Two sigma of the medians' own scatter describes
sampling alone, and a dwell's run conditions move it further than that: the
same vantage read 21.950 and 21.464 ms across two runs of identical code,
differing only in where the context sat in its run. Both forms were derived
from the cold-to-cold spread of two pins on identical code. On the GPU-paced
M6 pin the millisecond term is the larger at every canon frame row: the 1 %
term binds only on a frame past 25 ms.

**The frame rows are deliberately NOT re-floored, and the asymmetry is the
finding.** Their repeat scatter runs *past* the 0.25 they are gated on: of
the same-tree pairs on disk, 4 of 9 at mw120, 6 of 11 at sol and 3 of 5 at
earth land outside the band, the worst 1.272 ms at mw120 — 7 % of the frame,
so a floor sized for it ends the gate rather than tightening it. What
covers that instead is an operator rule, [What a mark means](/RELEASING.md#what-a-mark-means):
a frame-row `✗` does not stand until a second cold run reproduces it.
`stellata-8cg.74` carries both measurements and the decision. Those pairs
are rAF-paced GPU-stream rows; a GPU-paced throughput row's own repeat
scatter is measured separately
([CPU and GPU, apart](../dwell/README.md#cpu-and-gpu-apart)).

## The comparable population

Every per-vantage constant below is derived by `floors.test.ts` from
`.perf-runs/` itself. The population is every GPU-paced M6 dwell there that a
gate would compare against the pin (`isComparable`) — 960 frames,
4.096 Mpx, canon position, a record count within 1 % of the others', no
setup lever, **and its frame row steady**, the last because a trending
context is refused rather than banded ([State guard](../pins/README.md#state-guard)).
The tables here read fifteen full sweeps and fourteen Tier 1 runs visiting
mw120 and sol alone, from 02cf403f to 44909cd4.

**Archiving a run puts it in the population**, so a run that moves a statistic
or a floor fails the test in the PR that adds it, which re-derives the constant
and the table. The one thing kept by hand is `SAME_TREE_RUNS`: a second run of a
frame-path-identical tree is added there, and every other run is its own group.

**The runs are grouped by tree, and the two readings of the population
answer different questions.** Its **population span** — max minus min over
every run — is what chooses a compute row's statistic, because a statistic
that crosses a mode boundary once anywhere is one that can mark on nothing.
Its **repeat span** — the largest max-minus-min inside any one group — is
what every floor covers: the scatter between runs of identical code, with
none of main's render-path changes between commits counted as noise. Five
groups hold more than one run: the 2026-11-03 `8cg-49-42-gpu-all-{3,4}` pair
(02cf403f, one dirty tree), the 2026-11-04 `8cg-49-38` pin, check and two
Tier 1 runs (1b0a6a68 to feb31d8e, no frame-path change across them), the
2026-12-01 `uadc30-tier1{,-run2}` pair (0d1a9bb6), the 2026-12-01
`hooj-17-9-2-tier2-{b,c}` pair and the 2027-01-01 `uadc-29-tier2{,-rerun}`
pair, the last two with no change under `src/`. So sol takes its repeat span
from all five groups, earth, mw50 and lg from the four holding full sweeps,
and mw120 from the four holding two steady dwells of it.

## The CPU floor

**The `|cpu` row's floor is its own, one number per vantage, and uncapped** —
`CPU_SCATTER_FLOOR_MS`, applied by both gates through `cpuFloorMs` from
`CPU_JUDGEMENT`. The row reads 1.1–3.4 ms in 0.1 ms steps (Chrome's
`performance.now()` resolution, `CPU_CLOCK_STEP_MS`), so each constant is
1.5× the cpu-p50 repeat span ([The comparable population](#the-comparable-population)) rounded up to a whole
step, and never under one step. **`cpuFloorMs` applies it half a step
wider.** Every median is itself a whole number of steps, stored as float32, so
a move of exactly the constant would land on the band edge and the rounding
would pick its verdict — sol 1.3→1.6 marked where mw50 3.2→3.5 did not. Half a
step puts the edge between two moves the clock can show: up to the constant
reads `~`, one step more marks, wherever the median started.

```
        repeat span   FLOOR
mw120       1.0        1.5
sol         0.2        0.3
earth       0.1        0.2
mw50        0.3        0.5
lg          0.1        0.2
```

**mw120's main thread holds two modes, near 1.4 and near 3.0 ms, and the
share between them is set per run.** Of the six 2026-11-03/04 runs, the
`8cg-49-38` pin held the upper mode on 30 % of its frames and the other five
on 54–68 %, every run's quarters flat. So its
median, its p10 and its mean all step together with the share, and no
statistic of that stream holds still across runs of identical code. The
floor covers the step rather than refusing the row, so mw120's CPU row is
blind to a move under 1.5 ms — about its whole CPU time in the lower mode.
**Uncapped, unlike the compute floor**, because capping at 0.25 marks every
Tier 1 run on unchanged code whenever the pin and the run caught different
shares.

**mw50's floor does not cover its step.** Its main thread holds two modes too,
near 1.4 and 3.4 ms, and 0.5 is the repeat scatter of pairs that caught similar
shares. Against the pin's 2.7 ms, 8 of the other 14 archived sweeps mark the
row, 0.6–0.8 ms away, across trees. So an mw50 `|cpu` mark is the share until
the samples say otherwise (stellata-8cg.49.53).

## The compute floor

**The compute row's statistic and floor are its own, one pair per vantage** —
`COMPUTE_GATE`, keyed on the vantage the way `RAF_UNGATED_SCENARIOS` keys
lg's stand-down, and applied by both gates through `computeJudgement`
(`../dwell/dwell-pure.ts`) and `computeFloorMs`. Why the stream needs a
choice at all: [The compute row](../pins/README.md#the-compute-row).

```
           population span         GATES ON   repeat span   FLOOR
         p10     p50   dear-p50
mw120   0.034   0.171   0.083        p10         0.019       0.05
sol     0.443   0.538   0.104     dear-p50       0.039       0.10
earth   0.459   0.539   0.077     dear-p50       0.073       0.15
mw50    0.047   0.117   1.547        p10         0.017       0.05
lg      0.539   0.113   0.045     dear-p50       0.028       0.05
```

**Each vantage gates on whichever statistic has the smallest population span,
and its floor is 1.5× that statistic's repeat span rounded up to 0.05**
([The comparable population](#the-comparable-population)). `floors.test.ts`
derives both, so a run added to the population can move a vantage from one
statistic to another and the test names the move; it also reads every pair
of runs of one tree through the gate's own `judgedMove`, so a gate that stopped
banding on these constants fails there. Both
tables key on every canon vantage and on nothing else: `assertPerfFile` and
`assertPinFile` refuse a file naming any other scenario, so no lookup here
meets one.

<a id="the-dear-mode-median"></a>**At sol, earth and lg neither end nor middle
of the stream holds still, so the row reads one mode of it: `dear-p50`, the
median of the samples in the dear mode.** The stream holds a cheap mode near
0.40–0.45 ms and a dear one near 0.75–1.0, and the cheap mode's share is set
per run: under 22 % of the samples in most, 43–60 % in some, on identical code
(earth's two `uadc-29` runs: 60 % and 2 %). The p10 crosses modes at the first
range and the median at the second; the dear mode's own median moves by 0.021
between those two runs, where the whole stream's moves by 0.539.

**The dear mode is the samples at or above `DEAR_MODE_FROM_P90` (0.7) of the
dwell's own 90th percentile** (`dearModeMedian`, `../dwell/dwell-pure.ts`).
The p90 sits in the dear mode while the cheap share is under 90 %, and the cut
lands in the thin stretch between the modes or on the dear mode's lower edge:
at most 4.5 % of a dwell's samples sit between 0.7 ms and the cut, and any share from
0.65 to 0.75 gives the same three floors. It scales with the dwell so that a cost every
sample pays moves both modes and the cut together: against a cut fixed in
milliseconds the cheap mode crosses it at +0.3 and the row reads cheaper. Past
about +0.9 ms the cheap mode does reach the scaled cut, and the row then reads
low but still far past its band. What the row cannot see is a cost confined to
the cheap samples; the `floor` column prints the p10 beside it.

**A dearer group past about 10 % of the samples becomes what the row reads.**
It then holds the p90, which lifts the cut over the ordinary dear mode: 1 ms
added to 8 % of a sol dwell's samples moves `dear-p50` by 0.011, and added to
10 % by 1.001. Under that share only `spread` shows it. So a `✗` with a large
`spread` move beside it is a tail near the boundary as readily as a cost: read
the samples before accepting it. No archived dwell at these three vantages has
such a group.

At mw120 and mw50 the order reverses: the cheap mode holds 59–90 % of the
stream, so the p10 sits in it on every run, and the samples above the cut are
a tail whose membership changes.

**Every compute floor sits under `DWELL_FLOOR_MS`**, so no compute row is
looser than a frame row, and `floors.test.ts` fails a re-derivation that
would reach it. That is what lets a compute mark stand on one run
([What a mark means](/RELEASING.md#what-a-mark-means)); a vantage whose
steadier statistic still scatters past 0.25 reopens that rule.

A cost that every frame pays shifts every percentile with it, so for that
kind of cost the choice is of which scatter to band, not of what the row can
see. A cost confined to some frames is another matter, and unmeasured here:
it moves whichever percentiles those frames occupy, so it can lift the
median and leave the p10 or the reverse, and a tail past a tenth of the
samples moves `dear-p50` whole ([above](#the-dear-mode-median)). Work spread across frames, as the
extinction refill is, reads first in `spread`, which is printed on every row
and never gated. Where the gated statistic is `dear-p50`, the `floor` column prints the p10's
move, which is how a mode crossing reads on a table: a large floor move under
a `~`.

**The floor IS the whole band on this row.** The gated statistic's own
sampling term runs an order of magnitude under every constant above, and the
constants are measured repeat scatter, which contains it; so the two-sigma
term would change no verdict and is not taken. The 1 % term survives for a
row that has run away — under `--force-recompute` mw120's compute reads
13.17 ms, where 1 % is 0.132 and the vantage floor is not what binds.

The whole-frame `max(0.25 ms, 1 % × pinned)` does not transfer to this row:
it was drawn from how far two cold **whole-frame** dwells of one tree
disagree — a 10–30 ms reading. On the M6 the gated statistic's repeat span
runs 0.017 ms at mw50 to 0.073 at earth, so that one constant would read as 15×
the noise at mw50 and 3× it at earth. At mw120 the compaction could have got most
of the way to twice as dear and printed `~`, which is the row's whole purpose
missed.
