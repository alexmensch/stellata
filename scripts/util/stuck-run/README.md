# Stuck runs

The watchdog that ends a stuck vitest run. Tests carry no time limit
([No time limits](/tests/README.md#no-time-limits)), so this is the suite's
only hang detector.

- `stuck-run.ts` (+ test) — `StuckRunWatchdog`, a vitest reporter that counts
  silence; `stuckRunWatchdog()`, the plugin `vitest.config.ts` loads, which
  prints what was running, stops every process below vitest and exits 1.
- `descendants.ts` (+ test) — `stopDescendants(pid)`: SIGKILL to every process
  below `pid`, found in one `ps` listing.

## What counts as silence

The wait starts again whenever any file, test, suite hook or test hook
anywhere in the run starts or finishes. One slow test therefore never trips it
while others are moving; the case that comes closest is the longest single
step running alone at the end.

It runs in vitest's main process, so a worker in an endless loop, which no
limit inside that worker can interrupt, is caught like a promise that never
settles. Such a worker may block before its message naming the test is sent;
the report then names the file alone.

A test that waits on a script of its own needs no bound: unless every worker
is stuck, the other files have all run and printed their results by the time
the watchdog fires.

Silence is counted in 30 s ticks rather than read off a clock, so a laptop
asleep for an hour mid-run wakes to one late tick, not an hour's silence.

## Why 15 minutes

About eight times the longest single step on record: `build-binaries.test.ts`'s
setup, about 114 s on a CI runner (2026-12-29); the longest test took 97 s in a
full run on a machine at load 34–38 (2027-01-01). Both figures already carry
some slowdown from the rest of the suite.

The two errors cost differently. Too short fails a healthy run; too long only
makes a stuck one take longer to say so. It is a fixed number, so a suite that
grows slower does not raise it. When one step nears two or three minutes in
ordinary runs, make the step faster or split it.

## Wiring

It is added through the plugin hook `configureVitest` because a `--reporter` on
the command line replaces the config's `reporters` list, and CI's full run
passes one ([Vitest with every input](/scripts/ci/README.md#vitest-with-every-input)).
Killing the main process alone would leave a looping worker running at full
CPU, and a child process a test started beside it, hence `stopDescendants`.
