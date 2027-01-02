# Step locks — one run of a step at a time

What keeps two runs of the pipeline from interleaving: the locks a step
holds while it runs. The [runner](../README.md#the-runner--runts) takes them
for each `build` step and each manual step it checks;
[`recordStep`](../README.md#recording-a-manual-step--recordts), which `record.ts`
and, for a stale `rerunAfter` bake, the runner call, takes them for the manual
step it runs; `owePull` for the pull it marks owed.

## The rules

- **One lock per step**, an operating-system file lock (`flock`) on
  `build/locks/<step>`, so the kernel releases it when the holding process
  exits, crashed or not; the file left behind is never itself the lock. The
  file name writes `:` as `-` (`../../util/stamp-path-pure.ts`'s
  `stepFileName`, which names the step's stamp too).
- **A running step** holds its own lock exclusive and a shared lock on each
  build step that writes its inputs, so two runs of one step serialise, and a
  reader in one run never sees a half-replaced set (the catalogue's chunks
  renamed one by one) from a writer in another.
- **A manual step's check** holds the same shared locks and no exclusive one,
  so a pull is never judged against a request mid-replace.
- **A recorded run** also shares the locks of the writers of the files its
  describe names (`requestFrom`), which a step with no record yet has no
  graph edge from (`sharedLocks`).
- **Order**: every lock is taken in step-name order (`lockSpecs`), so two runs
  inside a loop cannot each hold one the other wants.
- **A lost lock fails the step.** A holder that dies while its step runs has
  lost the locks with it, so the runner and `record.ts` each ask it
  (`stillHeld`) between hashing the outputs and writing the step's stamp or
  record, and again before a verdict stands, and fail the step when it does
  not answer (`LOCKS_LOST`).

`build-seed.sh` keeps only its newest-run-wins rule and relies on these locks
for the rest, so a plain build or `dev` beside a seed run cannot interleave
with it.

## Files

- `locks.ts` (+ test) — `holdLocks` starts a holder and waits for its locks;
  `holdStepLocks` takes a step's locks within a loaded table, for the runner
  and `record.ts` alike.
- `lock_holder.py` — the child that takes each `flock` (Node has none) and
  holds them until its stdin closes, so the locks go when the run exits
  however it exits.
