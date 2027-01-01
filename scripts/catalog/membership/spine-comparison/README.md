# The comparison with the spine

What each record ships, held against the inherited spine row whose line it
carries. It runs in `build:membership` after every record is decided, so nothing
it reads can influence one, and writes `data/membership/merge-divergence.tsv`:
the complete list of labels that differ from AT-HYG's, which the parity gate and
the SID ledger's key check read. `stellata-hooj.17.5` retires it with the spine
baseline.

## Files in this area

```
scripts/catalog/membership/spine-comparison/
  spine-comparison-pure.ts  spineDiffs, one row's differences. Pure.
  fold-check-pure.ts        foldOutcomes: a folded line's lineage and identity
                            rows, and the check that its survivor answers to
                            every designation it did. Pure.
```

Both are tested through `../membership-manifest-pure.test.ts`.

## The ledger

One row per label cell — `hip`, `hd`, `hr`, `gl`, `flam` — keyed on the record's
five identifier cells: `change` (`added`, `removed`, `replaced`), what the
`spine` printed and what the record `ships`. A cell is unchanged where the
record answers to the spine's value, an alias included, a GJ on the label
merge's [specificity rule](../../classic-ids/label-merge/README.md#the-gl-comparison-is-specificity-aware):
`GJ 162` for `Gl 162` is no difference. It is a view of the `spine-diff.*`
lineage rows. A record on another Tycho-2 entry than the spine's writes a
`spine-diff.tyc.*` row and no ledger row: its SID and its gate match ride on its
other designations.

What decided each value is on the record's own lineage: `seed.hip.*` and
`seed.gl.*` for the seeds ([Seeding](../seeding/README.md)), `label.*` for the
label merge. `flamsteed.*` names a Flamsteed number's source.
A `flam` difference compares the number alone: the spine prints no constellation.

## Folds

A fold is a merge, not a drop: the build fails where the survivor lacks a
designation the folded line carried. The folded row's SID retires with the
survivor's as successor ([§ 4.3](/docs/sid.md#43-ledger--datasidledgertsv)).
