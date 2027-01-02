# Merge decisions — the reviewed cells and the pair rule

What decides which identifiers name one star where the primaries' links do not:
the hand-written cell dispositions here, and the rule for a HIP two Tycho-2
entries carry in [`pair-rule/`](pair-rule/README.md). `../seeding/` reads both
([Seeding](../seeding/README.md)).

## Files in this area

```
scripts/catalog/membership/merge-derivation/
  cell-dispositions-pure.ts  The reviewed cells' dispositions: columns, closed
    (+ test)                 basis set and the reader, which refuses a value a
                             row's kind has no use for. The test recomputes
                             each decision that rests on a measurement. Pure.
  cell-dispositions-source.ts  CELL_DISPOSITIONS, declared.
  merge-links-fixture.ts     The Tycho-2 pair and link tables the pair and
                             seeding tests share.
```

## Disposing a queued cell

`data/membership/cell-dispositions.tsv` is hand-written and read by
`build:membership`, which never writes it: one row per reviewed cell, with
the record's `tyc`, the `divergence` (the question the row answers), the
`cell`, a `basis`, a [`fault`](/data/errata/README.md#the-fault-column) and the
`evidence`. This section covers `hd` cells; an
`unlinked` row is [Disposing an unlinked cell](#disposing-an-unlinked-cell)'s.

A `differs` row answers which of several HDs an entry ships: `ships` is the
answer, `derived` the ones another primary names, `from` the record cell that
primary's link reads. A `derived_only` row answers which of two entries carries
one HD (`derived`). Its `issuer_record` form states the entry the number
`leaves`, the `authority` and the `printed` value: those of a re-keyed number
([A number on the wrong entry](../../classic-ids/crossed-hd/README.md#a-number-on-the-wrong-entry)),
or `simbad`, which prints none, where SIMBAD's TYC → HD pull gives the bare HD to
this entry alone. `cell-dispositions-pure.test.ts` recomputes each
(`printedMisfit`), and holds each `printed` value to the cell the Henry Draper
catalogue has for the number (`hdCatalogueMismatch`).

| `basis` | `differs` | `derived_only` |
|---|---|---|
| **`issuer_record`**: the catalogue that issued the number puts it on this star | the entry ships `ships` | the number is taken off the entry it `leaves` |
| **`undecided`**: the issuer's record, position and brightness cannot say which star the number is, and the curated listings disagree ([§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it)) | the entry ships `ships` until a measurement decides | the number is not taken on this entry, though IV/25 prints it there |

An undecided cell is a row of the invariants'
[rule 3](../../validate/invariants/README.md#3-each-identifier-names-one-component-or-is-marked-a-blend)
until a measurement settles it.

Which file takes a decision turns on which source is wrong. An HD the entry
should not carry is a correction to the catalogue that put it there
([Crossed HD numbers](../../classic-ids/crossed-hd/README.md#crossed-hd-numbers),
[A number on the wrong entry](../../classic-ids/crossed-hd/README.md#a-number-on-the-wrong-entry)).
Where IV/25 is right and I/239 prints the number beside the other HIP, the
decision is a disposition.

## Disposing an unlinked cell

An `unlinked` row settles a GJ or HIP no primary's link puts on its star. It
states the value the record `ships`. A GJ row's `tyc` is empty where the record
has no Tycho-2 entry, and the row then names the record's HIP in `from`.

| `basis` | Cell | Effect |
|---|---|---|
| **`issuer_record`**: V/70A prints this star, by its motion, brightness or cross-name, at a wrong or shared position | `gl` | the record ships the number |
| **`cns5_position`**: CNS5's own positions for the number, carried back to Hipparcos's epoch, lie on the star | `gl` | the record ships the number |
| **`other_star`**: V/70A's motion, brightness or cross-name is another star's | `gl` | the number leaves this entry for the one `onto` names, or for none where `onto` is empty |
| **`blend`**: Hipparcos measured a pair as one star ([§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it), rank 4) | `hip`, `gl` | the pair's number stands on its primary: the HIP sits on `tyc`, or the HIP's record ships the GJ |
| **`simbad_entry`**: SIMBAD's one object for the HIP carries the entry, and Tycho-2 prints no HIP on it | `hip` | the HIP sits on `tyc` |

V/70A's position is good to about 10″ and wrong by arcminutes on some rows,
while its proper motion and V come from the star itself, so those decide where
the position fails. Two records can exchange their numbers: GJ 1141 A and B
print one shared place, and the brighter star, WDS's A, is HIP 53953.
`cell-dispositions-pure.test.ts` recomputes each GJ row from V/70A's motion
against HIP2's, or Tycho-2's for an entry with no HIP: a move lands on the nearer of its two stars, and a row with one
star to weigh is held to the miss that one in a hundred GJs with a confirmed
HD exceeds. The GJ 1141 swap is recomputed from brightness, and
`cns5_position` from the two catalogues' places at J1991.25.
