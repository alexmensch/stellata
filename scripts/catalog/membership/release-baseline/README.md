# The release baseline — the manifest against the last release's

What the membership manifest holds otherwise than the one the last release
shipped, listed in full, and the gate that fails on a difference the lists
leave out. `build:membership` writes the lists once every record is decided, so
nothing here can influence one.

## Files in this area

```
scripts/catalog/membership/release-baseline/
  release-manifest-source.ts   RELEASE_MANIFEST, the baseline, read under the
                               columns its own header names.
  release-changes-pure.ts      releaseDiff; releaseDiffCounts, its summary; and
    (+ test)                   unaccounted, the gate's check. Pure.
  record-pairing-pure.ts       pairRecords: which manifest record each baseline
                               record is (#pairing). Pure; tested with the above.
  release-changes-tsv.ts       The two lists' codecs (#the-two-lists).
  release-rekeys-tsv.ts
  release-head-pure.ts         The head file, and baselineProblems, the rules
    (+ test)                   the baseline is held to (#the-baseline). Pure.
  release-manifests.ts         The manifests git holds at release tags.
  advance-release-baseline.ts  `pnpm run advance:release-baseline`.
  release-manifest-outputs.ts  Its outputs declaration.
  release-baseline.test.ts     The committed baseline against git, and what
                               left the manifest since it against the SID
                               registry.
```

## The baseline

`data/membership/release-manifest.tsv` is a byte copy of the manifest at a
release tag, and `release-manifest-head.json` names the release and the copy's
sha256. Git LFS names an object by its sha256, so the copy is the released
object itself: it takes no storage of its own, and the tag's pointer alone says
what the copy must be. `release-baseline.test.ts` holds both to that, in every CI
job, since it reads pointers as well as content:

- **Not self-generated.** The head's sha256 is the one the release tag's pointer
  holds, and the copy's own. No build writes the baseline.
- **Not stale.** A branch that changes the manifest must stand on the newest
  release its merge-base with main is built on. Changing it means differing from
  the merge-base's own, so a branch that leaves it alone owes nothing however
  far main is ahead of that release, nor does main itself.

`pnpm run advance:release-baseline` moves it to the newest release, fetching the
object through git LFS. Then `pnpm run build:membership --update-snapshots`
rewrites the lists: everything the release shipped leaves them.

## Pairing

A baseline record and a manifest record are one where they hold one SID: the
classes SID allocation resolves a record through (`sameAsClasses`,
`/scripts/sid/sid-pure.ts`), over the manifest's designations plus
`data/sid/sameas-overrides.tsv`, a designation two records carry keying neither.
The record is followed by its first ladder-ranked designation the manifest
knows, so a lower-ranked one moved to a sibling does not split it. Where two
baseline records reach one, the higher-ranked designation's is the survivor and
the other is dropped.

The pairing never rests on `origin_key`: a record under a new key is a re-key of
one star, not one star gone and another come.

## The two lists

Every manifest column is compared, `origin_key` included.

- **`data/membership/release-changes.tsv`**: one row per record `added` or
  `dropped`, per `cell` a record holds otherwise (`was`, `now`), and per column
  one side lacks (`column-added`, `column-dropped`). A record's row carries its
  origin key and five identifier cells, a dropped record's as the release had
  them. A designation the release shipped and no record does now is
  `designation-gone`; one held by other records than it was, or by more or fewer,
  is `designation-moved`. Both name it in `cell`, with the origin keys of its
  holders then and now in `was` and `now`, each record under its key now.
  Regular git, so a review reads the rows.
- **`data/membership/release-rekeys.tsv`**: each record whose `origin_key`
  changed, old and new. Apart, because one rule change re-keys tens of thousands
  of records and would bury the changes above. On LFS.

### The summary

`releaseDiffCounts` folds both into `membership-manifest-expected.json`'s
`membership-derived` stage: `release.added`, `.dropped`, `.cell.<column>`,
`.designation-gone.<namespace>` and `.designation-moved.<namespace>`, and
`release.rekeyed.<from>.<to>` per pair of founding catalogues
(`release.rekeyed.iv25.i259`). `build:membership` fails on any count that moved
until `--update-snapshots`, so a re-key nobody meant is a line of its own in a
small diff.

## The gate

- `membership-manifest-gate.test.ts` (i) turns the baseline into the manifest by
  the two lists alone, cell for cell (`unaccounted`), and works the designation
  rows out again from the pairs the lists state. A pair whose two records share
  no designation, directly or through a stored same-as edge, names two stars. So
  a wrong pairing or a list edited by hand fails it.
- `release-baseline.test.ts` holds what left to the SID registry. A designation
  gone from a class a SID in service is keyed on must leave that class another
  name some record ships. A SID key that moved to another record is on no stored
  same-as edge, which would declare the two one star. Each dropped primaries
  record is a survivor's, retired, or a `component:` row of the additions
  ledger; a magnitude-term record's reason is the floor
  ([the column is the ledger](../magnitude-term/README.md#the-column-is-the-ledger)).
