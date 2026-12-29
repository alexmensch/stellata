# Touched systems — what a multiples.tsv change can make false

`pnpm --silent run audit:touched-systems <base> <head>` prints the WDS id of
every system whose pairs or distances differ in `data/binaries/multiples.tsv`
between the two commits' merge base and `<head>`, one a line, sorted. A review
hands the list to `stale_tickets.py`
([The systems a multiples.tsv change touches](/.claude/skills/stellata-pr-review/SKILL.md#the-systems-a-multiplestsv-change-touches)).

```
scripts/binaries/touched-systems/
  touched-systems.ts              The entry: both commits' copies of the
                                  table, LFS content read from the local
                                  object and never fetched. One not stored
                                  is an error naming the fetch.
  touched-systems-pure.ts         touchedSystems, the rule below.
    (+ test)
```

A system is touched when:

- **a pair row is gained or lost.** Its kept / rejected verdict changed, or a
  kept pair gained or lost its place: one with neither side placed writes no
  row ([The shape of a result](../multiples/README.md#the-shape-of-a-result)).
  A standalone row coming or going is no verdict;
- **any row's `dist_pc` moved over 1.1 times**, or appeared or vanished,
  standalone rows included.

The rows are read through `readTable` for the four columns the rule needs, not
through `MULTIPLES_TSV`: the other commit's table is the other commit's
schema, and this checkout's codec refuses a column or value it does not know.
