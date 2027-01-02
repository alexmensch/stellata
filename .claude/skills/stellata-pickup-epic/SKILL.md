---
name: stellata-pickup-epic
description: Stellata's extension of the user-level `pickup-epic` skill, for the coordinator and for every `pickup-task` worker it launches — the GPU pause protocol (a worker, or any session that finds the coordinator's field, pauses the whole pipeline for a perf run so the machine is idle), the machine-wide gate every build and full test run goes through, derived versions, the trial merge's check, `build:seed` as the post-landing step, and what a stellata `SMOKE:` line names. `pickup-epic` and coordinated `pickup-task` load it in stellata; load it directly only if one of them is already in context without it.
---

# Coordinating a stellata epic

Load `pickup-epic` (coordinator) or `pickup-task` (worker) first if it is
not already in context. This skill adds what is true only here; it narrows
them and never replaces them.

## The GPU is one resource for the whole machine

A perf run reads GPU clocks, and any other foreground work — a worker's
build, its test suite, `build:seed` in the main checkout — widens the
spread and walks the baseline, so the run is discarded
([stellata-perf protocol, step 5](/.claude/skills/stellata-perf/SKILL.md#protocol--announce--arm--run-one-run-per-arm)). A
run happens only with every other session paused, and the pause starts
before the arm so the owner can arm the moment they are asked. The requester
is any session that wants a run: a worker, or a session outside the run
that found the coordinator through `pickup-epic`'s coordinator field (in bd,
the epic's `coordinator` metadata key;
[stellata-perf protocol](/.claude/skills/stellata-perf/SKILL.md#protocol--announce--arm--run-one-run-per-arm)).
`await-go.sh` reads the same field to leave the coordinator out of its
busy-session warning, so keep it current.

| Kind | From → to | Send when |
| --- | --- | --- |
| `GPU_REQUEST` | requester → coordinator | before step 1 of the perf protocol (the announcement); carry on only with work that starts nothing heavy |
| `PAUSE` | coordinator → every other worker | on a `GPU_REQUEST` |
| `HOLD` | coordinator → the landing subagent, if one is running | on a `GPU_REQUEST`; the hold in `pickup-epic`'s Land step, unchanged |
| `PAUSED` | worker → coordinator | its current command has finished and it will start nothing heavier than reading files — no build, test run, `pnpm run perf`, `survivors`, or data pull |
| `GPU_GRANTED` | coordinator → requester | every other worker has replied `PAUSED` or is idle, no worker is in a pull wait (as `pickup-epic`'s run state defines it), the landing subagent, if one is running, has replied to `HOLD`, and no `build:seed` is running or queued |
| `GPU_DONE` | requester → coordinator | the runner has exited, whatever its result; or `GPU_DONE unarmed` when `await-go.sh` timed out with no arm |
| `RESUME` | coordinator → every paused worker and the held landing subagent | on `GPU_DONE` |

**Coordinator.** Serve a `GPU_REQUEST` from any session the same way, worker
or not. On a `GPU_REQUEST`, hold every launch, start no step of
`pickup-epic`'s Land that has not begun (the sync or the landing subagent),
and run no `build:seed`. A worker in a pull wait is idle but its background
command is not: the grant waits on its `PULL_DONE`. Tell the requester the
blocking item, its command and its ETA from the run state's `pulling —
<what>, ETA <time>` entry, and the requester tells the owner in one line:
`waiting on <item>'s <what>, ETA <time>`.
Record the pause in the run state. Tell the user nothing: the requester's announcement is what
the owner reads. One request is served at a time; a second waits in the run state
until `GPU_DONE`.

**A grant awaiting the arm is a worker waiting on the user.** At
`GPU_GRANTED` to a worker of this run, record it "waiting on the user — arm",
a reason of its own beside any open question, and the reminder timer runs
while either reason holds. `UNBLOCKED` clears only the question; the arm
reason holds through a question asked under the grant (a busy-session
warning, say). Every `GPU_DONE` ends the grant and sends `RESUME`; a plain
one also clears the arm reason. `GPU_DONE unarmed` leaves it: the grant
lapsed for want of the owner, and its idle hand-off, phase `awaiting owner
answer`, is relaunched when the user says, in the coordinator's session,
that they will arm. A new `GPU_REQUEST` from it clears the arm reason
first.

**Worker.** Announce and start `await-go.sh` only after `GPU_GRANTED`. A
re-run needs a new announcement but not a new request while the grant holds;
send `GPU_DONE` when no further run is planned. `await-go.sh` gives up after
15 minutes unarmed (`PERF_GO_WAIT_S`): send `GPU_DONE unarmed`, carry on with
work that needs no run, and send a new `GPU_REQUEST` when the owner says
they are ready. A `HIBERNATE` before that request: handoff `phase: awaiting
owner answer`, `next:` a new `GPU_REQUEST`. On `PAUSE`, reply `PAUSED` once the current command ends —
never kill a build part-way. A command still queued in `heavy.sh`
([Heavy commands](#heavy-commands-share-the-cpu)) has not started: stop it (the
queue frees its ticket), reply `PAUSED`, and rerun it at `RESUME`.

## Heavy commands share the CPU

Several workers building or testing at once push the load past the core
count, and every one of them slows, enough that the lineage stages warn on
their write-time limits with nothing wrong. Every heavy command goes through
`scripts/heavy.sh`, which admits one once it holds one of two machine-wide
slots, the PR being landed first and the rest in arrival order, and the
1-minute load is below the core count
([Heavy commands](/scripts/README.md#heavy-commands--heavysh)).

- **Gated:** every `pnpm run build` / `build:*` target, a worktree's artifact
  rebuild among them, and the full `pnpm test`. These are the long gates of
  `pickup-task`'s Long gates. A data pull is network-bound and runs ungated,
  as does a single test file; neither is a long gate.
- **Queued:** a gated command is queued until its output has a
  `heavy: running` line.
- **Worker:** `bash scripts/heavy.sh pnpm test`,
  `bash scripts/heavy.sh pnpm run build:catalog`. The queue can outlast a
  foreground command's timeout, so start a gated build with
  `run_in_background`.
- **Coordinator:** `build:seed` queues itself; start it as below. Its
  `heavy: running` line marks the build starting.
- **Landing subagent:** `stellata-pr-cleanup`'s gates already run the
  suite through it; it adds `--landing`.
- **`--landing`** — `bash scripts/heavy.sh --landing pnpm test` — goes ahead
  of every job that has not started. Two users only: the landing subagent,
  and the worker answering a `SYNC` or `LANDING_FIX` whose message says
  `landing`. The coordinator puts ` — landing` at the end of that message's
  first line only for the PR at the head of the landing queue — for a
  `LANDING_FIX`, judged after that PR has moved to the back. Never for a
  `PREMERGE`, a review fix or a first build: the other jobs wait behind it, so
  it holds only while one PR at a time uses it.

The gate knows nothing of perf runs: the pause above stays the message
protocol.

### What a branch stales

Landing a PR stales a build step for every other branch when it changes an
input or an output of that step, a source file the step imports included
([Preprocessor idempotency](/scripts/README.md#preprocessor-idempotency)).
`pnpm -s run stales` prints the `STALES:` line, then the changed files behind
each step. Run `git fetch origin` first. Main's own changes are left out; name
every other head the branch holds to leave out its changes too:
`pnpm -s run stales <ref> <ref>`, each a `PREMERGE`'s `<sha>`, or
`origin/<base>` on a stacked PR.

| The PR changes | Line printed |
| --- | --- |
| docs, skills or CI only | `STALES: none` |
| runtime code no build step imports | `STALES: none` |
| a file some build steps import | `STALES: <each step that imports it>`, with an `if` as below when other steps read their outputs |
| a source table or a build step's own code | `STALES: <each step that reads it>; if their outputs change, also <each step downstream>` |

Run it before the first long gate, for `PR_OPEN`, and again after the rebuild,
for `READY_TO_LAND`, when a committed output that changed counts too. Send the
line as printed. A step under the `if` counts as stale: whether an output git
does not hold has changed is not something the command can see.

The line names only steps `build:data` runs, since every sync reruns `pnpm test`
anyway. `measure:band-resolved` on it means a local `build:data` re-records that
bake on each other branch, which then commits the record.

## Versions are derived

`pickup-epic`'s Land runs unnarrowed: one approved PR at a time, synced with
main (the ruleset requires it up to date,
[Merge gating](/RELEASING.md#merge-gating)), then squash-merged. No worker
edits a version and no landing resolves one; every PR carries one release
level label ([Version policy](/RELEASING.md#version-policy)).

## The trial merge's check

`pickup-epic`'s trial merge, run before a PR's approval question, has one
check here, the README line cap, its path expanded in the main checkout:

```bash
"$PWD/node_modules/.bin/vitest" run tests/readme-size.test.ts
```

Never `pnpm exec`: it installs dependencies into the trial's worktree first,
and a failed install exits 1, which reads as a failed check.

A failure names each README over the cap and its line count, and the worker
splits it
([Split, don't shave](/AGENTS.md#split-dont-shave)). A check added here reads
no Git LFS file: the trial's tree holds only their pointers.

## The post-landing step is `build:seed`

`pickup-epic`'s post-landing step is `pnpm run build:seed` from the main
checkout, run without piping its output, started in the background right
after each landing
([Rebuild main's artifacts](/.claude/skills/stellata-pr-cleanup/SKILL.md#rebuild-mains-artifacts--last-in-the-background)).
A launch waits only while it runs — from its `heavy: running` line to its
exit — never while it is queued. Exit 75 is a failed beads push over a good
build: tell the user, and hold no launch or landing for it. Stellata's seeding detects a main
checkout one landing behind
([Building in a worktree](/scripts/README.md#building-in-a-worktree)), so
`pickup-epic`'s Launch rule applies unnarrowed.
It is heavy: never from a `GPU_REQUEST` until `GPU_DONE`; one still queued,
or still pushing beads, at a `GPU_REQUEST` is stopped and started again at
`RESUME`, as is one owed by a landing that finishes in that window.

## The `SMOKE:` line

A change the owner can see — shaders, renderer, UI, a loader, data a layer draws —
owes a manual smoke in the browser, against the dev server the owner runs on the
branch: named stars to focus, slider values, mode transitions, debug HUDs to
open, and what each should look like. Tests passing is not that. Pure
pipeline, data with no drawn effect, docs and CI owe none; say which.
A check that can only run after the merge — CI on main, a deploy, a cache a
later run saves — is not a smoke either: `pickup-task`'s Do the work says how
it is filed and what the line then reads.

A Tier 1 perf run owed under `stellata-perf` is a precondition like a smoke:
the PR opens as a draft and goes through review while it waits.
