---
name: stellata-pr-cleanup
description: Stellata's extension of the user-level `pr-cleanup` skill — bead IDs and closing, the pnpm gates, the derived version, the ruleset that gates merges, and the post-landing step that syncs beads and rebuilds main's seeded artifacts. `pr-cleanup` loads it for every landing of a stellata PR; load it directly only if `pr-cleanup` is already in context without it.
---

# Landing a stellata PR

Load `pr-cleanup` first if it is not already in context; it carries the
authorisation, the steps and the deviations. This skill adds what is true
only here. Each section below names the `pr-cleanup` section it narrows; it
never replaces it.

## Ground truth first — the tickets are beads

Bead IDs match `stellata-<slug>` / `stellata-<slug>.<n>`:

```bash
gh pr view <N> --json title,body,commits \
  -q '.title, .body, (.commits[].messageHeadline)' \
  | grep -oE 'stellata-[a-z0-9]+(\.[0-9]+)*' | sort -u
```

Read each with `bd show <id>`.

## Bring main in — gates, release level

The gates are `pnpm run typecheck && bash scripts/heavy.sh pnpm test`
([Heavy commands](/scripts/README.md#heavy-commands--heavysh)). Who adds
`--landing` to it:
[Heavy commands share the CPU](/.claude/skills/stellata-pickup-epic/SKILL.md#heavy-commands-share-the-cpu).

Syncing is required by the ruleset
([Merge gating](/RELEASING.md#merge-gating)). No version is ever in conflict: the PR carries a release level label
and the version is derived when it lands
([Version policy](/RELEASING.md#version-policy)). A PR with no level label,
or two, fails `version-guard`; that is `pr-cleanup`'s deviation, not a
label to pick here.

## Close the tickets — bd

```bash
bd close <id> [<id>...] --reason="Shipped in PR #<N> (squash merged)."
```

The closes reach the remote with `build:seed`, the last step below.

## Worktree, branches, main — sanity check

After the pull: `pnpm run typecheck`.

## Rebuild main's artifacts — last, in the background

New worktrees are seeded from the main checkout's `public/` and `build/`
artifacts ([Building in a worktree](/scripts/README.md#building-in-a-worktree)); a stamp that
disagrees with the worktree's inputs rebuilds that step. Rebuilding main
right after the pull keeps those stamps matching, so the next worktree starts
without a cold catalogue build. A landing that leaves a lineage stage's
inputs alone skips that stage, and its seeded baseline stays usable while
its inputs match the merge-base's
([The verdict](/scripts/catalog/lineage/baseline/README.md#the-verdict--one-map-comparison)).

The same command first pushes the beads database to its remote, so it runs on
every landing, one that changes no build input included.

Run it from the main checkout with Bash `run_in_background: true`, after
every `pr-cleanup` step has finished:

```bash
pnpm run build:seed
```

Never pipe its output (`| tail` reports `tail`'s exit code, not the build's).
A landing coordinated by `pickup-epic` skips this section: the coordinator
starts it in the background right after the landing instead.

`build:seed` builds only the steps worktrees are seeded from, and
stops a build another landing already started in the main checkout, so
concurrent `/pr-cleanup` runs never build side by side ([Seeding builds](/scripts/README.md#seeding-builds--buildseed)).

Report the landing without waiting on it. When the background task exits,
report its exit status. `superseded by a newer build:seed` with exit 0 is
a newer landing taking over, not a failure. Exit 75 means the build is good
and only the beads push failed: report the `beads sync failed` line; the next
landing pushes again. Any other non-zero exit means main's artifacts are
stale or partial, so name the failing step. Never retry either on your own.

## Deviations — stellata additions

- **Blocked with no failing check:** merge gating lives in ruleset
  `15843287`, not branch protection ([Merge gating](/RELEASING.md#merge-gating)).
- A bead that is an epic with open children.
- The PR declares a release level but `## Release notes` is empty.
