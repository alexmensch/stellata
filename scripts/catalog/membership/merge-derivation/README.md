# Merge derivation — the spine's merge decisions held against the primaries

`build:membership`'s spine side held against the primaries: for every spine
row left after the corrections ([Correcting a merge decision](../spine-corrections/README.md#correcting-a-merge-decision)),
what the primaries' own links derive for its identifier cells, and where that
departs from the merge decision the spine records. **The pair rule is applied**
([Applying the pair rule](pair-rule/README.md#applying-the-pair-rule)), and so are the
derived-only fills and moves
([Settling a derived-only cell](#settling-a-derived-only-cell)), the GJ
renumberings ([The GJ of a HIP](#the-gj-of-a-hip)) and the GJs that are
another star's ([Settling an unlinked cell](#settling-an-unlinked-cell)); no other
divergence changes a manifest row. Its output is the divergence ledger that `stellata-hooj.17.11` switches
the build onto: every row of it becomes an evidenced correction, a review
queue row, or a manifest change with a lineage row, and the spine stops being
read for merge decisions. The plan it serves is
[§ 3.2](/docs/catalog-driver.md#32-retiring-the-spines-consumers--per-column-per-consumer-in-order).

## Files in this area

```
scripts/catalog/membership/merge-derivation/
  merge-derivation-pure.ts   labelLinksFrom (the links the label cells derive
    (+ test)                 from) and mergeDivergences, one row's divergences
                             with each differs, unlinked and derived-only
                             cell's verdict; renumberedDivergences;
                             unlinkedDivergences;
                             shippedHolders (the records shipping each value).
                             Pure.
  label-edits-pure.ts        derivedLabelEdits (the fills, moves,
    (+ test)                 renumberings and departures as per-cell edits),
                             applyLabelEdits, and withoutDepartedGjs, the
                             spine rows the additions are measured against. Pure.
  merge-links-fixture.ts     The link tables and rows both folders' tests use.
  cell-dispositions-pure.ts  The queued cells' dispositions:
    (+ test)                 columns, closed basis set, reader (which
                             refuses a value a row's kind has no use for), and
                             CellDispositions, which looks one up and
                             fails on a stale or unused one. Pure.
  cell-dispositions-source.ts  CELL_DISPOSITIONS, declared.
```

[`pair-rule/`](pair-rule/README.md) decides which entry of a resolved Tycho-2
pair a HIP's record sits on, and runs first: the rows here are the ones it moved.

`../membership-manifest-pure.ts` applies the pair rule to the kept spine rows
before the binding derivation reads them, then runs the derivation over them
and adds each
divergence to the stage's lineage as a `merge.*` code; the ledger is a view of
those rows ([Membership lineage](../README.md#membership-lineage)), its codec
`../merge-divergence-tsv.ts`.

## The divergence ledger

`data/membership/merge-divergence.tsv`, keyed on the record's five identifier
cells like the other ledgers, one row per divergence:

| `divergence` | `cells` | `derived` | `evidence` |
|---|---|---|---|
| `unlinked` | one cell outside the row's largest connected group | the witnessed partition | the published partition, the queue reason or the GJ that left the record and the entry it went onto, and the positional witness's separation where it ran |
| `pair_moves` | `hip` | the entry the pair rule moved the HIP onto, another spine record's | the HIP's Gaia source |
| `hip_leaves` | `hip` | the entry a disposition put the HIP on, no spine record's: the HIP leaves for that star's addition | the disposition's basis |
| `derived_only` | the cell | the value a primary's link puts there | `held` if another spine record ships it, else `free`; the queue reason, or for a move the confirming rule and the record the value left |
| `renumbered` | `gl` | the GJ CNS5 gives the record's HIP, now shipped | the GJ it replaced, and the rule |
| `differs` | the cell the spine fills | the values a primary's link puts there, none of them one the record ships | the cell the link reads, and the value the record ships (`none` where a label rule emptied it) |

`unlinked` is the association audit's `witnessed` residual over the corrected
rows, one row per cell, and only for a value that leaves its record or a cell nothing settles
([Settling an unlinked cell](#settling-an-unlinked-cell)). `derived_only` covers a cell the spine leaves empty and a primary fills,
ledgered only where a rule moves the value between records or none settles it
([Settling a derived-only cell](#settling-a-derived-only-cell)):
a HIP through Tycho-2's column (only on the entry the pair rule names), an HD
through IV/25 or the HIP's I/239 and IV/27A links, an HR through V/50, a GJ
through CNS5's `hip` or V/70A's `HD`, each GJ written in the record's own
form. `differs` is the filled-cell side of the same links — HIP by Tycho-2's
column, HD by IV/25 and by the HIP's I/239 and IV/27A rows, HR by V/50, GJ by
CNS5 and by V/70A — read off the spine row's cells, one row per link whose
values name nothing the record ships in that cell once the label merge has
run: its display value or an alias, a GJ compared on the merge's own
[specificity rule](../../classic-ids/label-merge/README.md#the-gl-comparison-is-specificity-aware).
A spine cell the merge already moved onto the primary's value therefore
writes no row, its label flip being the decision; a pair of HDs swapped
between two records shows on both. On a pair
row IV/25's TYC→HD link does not count, since which entry the HD belongs to
is the pair rule's verdict. Rows the pair rule confirms carry
`merge.pair.confirmed` in lineage and no ledger row.

The counts are the `membership.merge.*` codes in
`../membership-manifest-expected.json`; read them there.

## Settling a differs cell

A `differs` cell is weighed by the rule that already decides that kind of
cell elsewhere in the pipeline, and **only a cell no rule settles reaches the
ledger**, where it waits for review with the shipped value standing. A
settled cell writes `merge.differs.<to>.<from>.<settlement>` in lineage and
no ledger row. The spine's value and I/239's HD are never evidence: the first
is the decision being replaced, and Hipparcos printed one HD for a pair it
did not resolve
([I/239's HD for a HIP is not a fourth opinion](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)).

| Cell | Rule | Settles as |
|---|---|---|
| `hd` | the close-pair rule, `closePairHdVerdict` ([Which witness decides a close pair's HD](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)) on the shipped HD | `close-pair-uncontested` (both TYC witnesses share an HD and one names the shipped value), `close-pair-refuse` (the record's source is another object than its TYC's, so the HD stands) |
| `hr` | V/50 publishes HD and HR as a pair | `v50-pair` (V/50 pairs the shipped HR with the shipped HD) |
| `gl` | [the GJ of a HIP](#the-gj-of-a-hip) | `cns5-source`, `cns5-hip` (CNS5's row for the record's own source, or for its HIP, names the shipped GJ) |
| `hip` | none | — |

Everything else queues as `merge.differs.<to>.<from>.queued` until a
disposition takes it ([Disposing a queued
cell](#disposing-a-queued-cell)), the reason as the evidence's last
field:
`close-pair-split` (the two TYC witnesses share no HD), `close-pair-unanswered`
(IV/25 or SIMBAD has no row for the record's TYC, or it has none),
`close-pair-source-silent`, `close-pair-ambiguous` (the two TYC witnesses share
several HDs, none the shipped one), `close-pair-move` (all four witnesses name another
HD, and a row of `classic_id_overrides.tsv` holds the record out of the rule), or
`no-rule`.

## Disposing a queued cell

`data/membership/cell-dispositions.tsv` is hand-written and read by
`build:membership`, which never writes it: one row per queued cell, with
the record's `tyc`, the `divergence`, the `cell`, a `basis` and the `evidence`.
This section covers `hd` cells; an `unlinked` row is
[Disposing an unlinked cell](#disposing-an-unlinked-cell)'s.
A `differs` row names the record cell the link reads (`from`) and restates the
value the record `ships` and the ones the primary names (`derived`); a
`derived_only` row names the one value (`derived`), the record shipping none.
One that moves the value also states the entry it `leaves`, the `authority` and
the `printed` value: those of a re-keyed number
([A number on the wrong entry](../../classic-ids/crossed-hd/README.md#a-number-on-the-wrong-entry)),
or `simbad`, which prints none, where SIMBAD's TYC → HD pull gives the bare HD to
this entry alone. `cell-dispositions-pure.test.ts` recomputes each
(`printedMisfit`). HD 15146 is the one `simbad` move: its stars are 0.13 mag
apart in VT, under the magnitude margin.

| `basis` | `differs` | `derived_only` |
|---|---|---|
| **`issuer_record`**: the catalogue that issued the number puts it on this record's star | the shipped value stands, the primary that differs being wrong; `merge.differs.<to>.<from>.disposed`, no ledger row | the value moves onto this record, off the one other record shipping it; `merge.derived-only.<cell>.moves.disposed`, ledgered |
| **`undecided`**: the issuer's record, position and brightness cannot say which star the number is, and the curated listings disagree ([§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it)) | the shipped value stands; `merge.differs.<to>.<from>.undecided`, ledgered | the value stays on the record shipping it; `merge.derived-only.<cell>.undecided`, ledgered |

An undecided cell is a row of the invariants'
[rule 3](../../validate/invariants/README.md#3-each-identifier-names-one-component-or-is-marked-a-blend)
until a measurement settles it. The build fails on a disposition whose restated
values have moved, on a move whose number ships on any record but the one it
`leaves`, and on one that
settles no queued cell, so a cell a rule starts to settle drops its row here.

Which file takes a decision turns on which source is wrong. An HD the record's
own Tycho-2 entry should not carry is a correction to the catalogue that put it
there ([Crossed HD numbers](../../classic-ids/crossed-hd/README.md#crossed-hd-numbers),
[A number on the wrong entry](../../classic-ids/crossed-hd/README.md#a-number-on-the-wrong-entry)).
Where that catalogue is right and another record holds the number, on I/239's
word and AT-HYG's, the decision is a disposition: six HDs shared by two HIPs
sit on the brighter one so (HD 157789, 133031, 54649, 2973, 210604, 15146), and
three are undecided (HD 335569, 281159, 66964).

## Settling a derived-only cell

A `derived_only` value is held against the record **as shipped**, as a
`differs` cell is, and weighed by the same per-cell rule, asked of the record
as if it carried the value (`DERIVED_ONLY_CONFIRMS_BY_CELL`: the close-pair
rule's `uncontested` for `hd`, `v50-pair` for `hr`, `cns5-source` and `cns5-hip` for `gl`;
`close-pair-refuse` names the record's TYC as the crossed cell, so it never
confirms). The owner's, 2026-12-02. Codes `merge.derived-only.<cell>.<verdict>`:

| Verdict | When | Effect | Ledgered |
|---|---|---|---|
| `shipped` | the record already answers to the value after the label merge | none; the merge's row is the decision | no |
| `fills.<rule>` | no other spine record ships it, the rule names this record, and its cell is empty | the record takes the value | no |
| `holder.<settlement>` | another spine record ships it, and the `differs` rule settles that record | it keeps the value | no |
| `moves.<rule>` | another record ships it, the rule names this record and does not settle the holder | the value moves onto this record and off the holder | yes |
| `refused.cns5-other-star` | CNS5 prints the GJ against the HIP on another row than the record's ([The GJ of a HIP](#the-gj-of-a-hip)) | none; it is another star's | no |
| `moves.disposed`, `undecided` | a disposition settles a queued `hd` ([Disposing a queued cell](#disposing-a-queued-cell)) | the value moves; none | yes |
| `queued` | anything else | none; the shipped cells stand | yes |

**The close-pair rule moves no HD between records** (`DERIVED_ONLY_MOVES_BY_CELL`,
the owner's, 2026-12-02): it reads only the Tycho-2 entries' witnesses, while
the holder is a HIP Hipparcos resolved, whose HD I/239 prints. On the seven
HDs it would have moved, SIMBAD's own HIP object contradicted two (HD 53404
is HIP 34008's companion `53404B`; HD 223621 would land on the fainter star).
Such a cell queues as `close-pair-held`, for a disposition or a correction to
IV/25 to settle ([Disposing a queued cell](#disposing-a-queued-cell)). A GJ moves where CNS5's row for the
record names it — GJ 1150, 854 and 369 by its source, GJ 4231 by its HIP.

The queue reasons are the `differs` ones plus `close-pair-refuse`,
`close-pair-held`, `both-confirmed`, `several-holders` and `ships-other` (the
rule confirms the value but the record's single cell already ships another).
`derivedLabelEdits` turns the unlinked departures
([Settling an unlinked cell](#settling-an-unlinked-cell)), fills, moves and
renumberings into per-cell edits by origin key — one value added or removed.
Every departure comes off its record before any lands, so two records can
exchange numbers, and the rest follow. It fails where two edits land one value
on two records (each verdict read the holders before any edit), and
`decideMembership` runs the spine side again with them applied
(`applyLabelEdits`) to the label merge's records, before attestation. Each
edit touches its own cell alone, so a label attestation drops is still there
to drop and keeps its `label-drops.tsv` row; an add into a cell the merge
fills but attestation emptied fails the build rather than replacing it.
The derived-only verdicts read the records before any edit. The `unlinked`
cells are weighed after the fills, moves and renumberings, so a record a move
took a value off reads that cell as `not-shipped`; the `differs` cells after
the unlinked departures too, and a primary still naming
the value there writes no `differs` row, the move's row being the decision. A record the
pair rule moved, disposed or refused, or one that received a HIP, takes no
edit: the rule's SIMBAD check read its labels as merged, and the build fails
rather than edit one. A row queued without a move keeps its entry and takes
edits like any other (HIP 90153's HD 313300).

## The GJ of a HIP

CNS5 issues the number, so its row for the record decides (`cns5Naming`): the
row carrying the record's own Gaia source; else the one row printed against its
HIP with no source, whose astrometry is Hipparcos's; else the HIP's only row,
whatever source it carries. The last covers a system CNS5 lists once, under its
HIP and the companion's source: GJ 11889 (HIP 63762) and GJ 13241 (HIP 110922)
are the system's number and ship on the primary. Two rows with other stars'
sources name neither (HIP 102141). A HIP's remaining rows are other stars'.

A spine row's GJ the HIP's row contradicts is **renumbered** to CNS5's
(`merge.renumbered.gl.cns5-hip`) unless another record ships the new number or
`classic_id_overrides.tsv` settles the record's GJ, the route for a CNS5 row
review finds wrong:
HIP 65109, 69962, 107522 and 102488. Where the record's source has a row, the
label merge's overlay has already done it.

## Settling an unlinked cell

An `unlinked` cell — one only AT-HYG joins to the rest of its row — is weighed
the same way, cell by cell: a settled cell writes
`merge.unlinked.<cell>.<settlement>` in lineage and no ledger row. A GJ that is
another star's leaves the record (`merge.unlinked.gl.leaves.*`, ledgered), by
CNS5 or by a disposition ([Disposing an unlinked cell](#disposing-an-unlinked-cell)).
Anything else is `merge.unlinked.<cell>.queued`, ledgered with its reason, the
shipped value standing while it waits.

| Cell | Settles as |
|---|---|
| any | `not-shipped`: an earlier rule — the pair rule, the label merge, a label drop, a derived-only move or a renumbering — already moved the spine's value off the record, and that rule's row is the decision |
| `hd`, `hr` | the `differs` rule for the cell, above |
| `gl` | `cns5-source` or `cns5-hip`, else `v70a-position`: the [positional witness](../positional-witness/README.md) puts V/70A's position for the shipped GJ inside its tolerance of the record's own Tycho-2 entry |
| `tyc` | `entry-relabelled`: the record no longer ships the HD or HR the spine row carried (a cell the spine left empty passes), and ships the entry's own in their place (IV/25's HD for the entry, V/50's HR for that HD), so it ships the entry's star under its own names; the spine rows of 65 Psc (HIP 3885) and 36 Oph (HIP 84405) put one star's Tycho-2 entry beside the other's HD and HR |
| `hip` | no rule |

A GJ the witness cannot settle queues as `v70a-none` (the entry is outside the
tolerance), `no-v70a-astrometry` (V/70A prints no position for it) or
`no-tycho2-entry`; the separation rides in the
evidence. The other reasons are the `differs` ones. The counts are the
`membership.merge.unlinked.*` codes in `../membership-manifest-expected.json`.

**A GJ CNS5 gives only to other stars leaves the record**
(`leaves.cns5-other-star`): CNS5 issues the number, and every row it has for it
carries another Gaia source or HIP. The rule is asked only of an unlinked GJ
the witness did not match, and a row lettered otherwise than the number
(`GJ 914` for `Gl 914B`) counts only where V/70A's position fell outside the
tolerance (`letters: 'system'`), since it may name the system. Both limits carry the rule: asked of
every manifest GJ it names records that own theirs, because CNS5's one row
under the number is the system's or a sibling's (Gl 559B, GJ 1245A).
`../membership-manifest-gate.test.ts` holds that list.

A GJ that leaves for no spine record is free for the additions
(`withoutDepartedGjs`), which admit CNS5's star for it
([Grouping and admission](../additions/README.md#grouping-and-admission))
unless a sibling's GJ already represents the system: GJ 1054B and Gl 914B are
drawn as companions of HIP 14555 and HIP 171.

## Disposing an unlinked cell

An `unlinked` row of `cell-dispositions.tsv` settles a GJ or HIP that would
queue. It restates the value the record `ships`, and its `tyc` is empty where
the record has none. The build fails on one whose cell a rule settles or whose
value has moved.

| `basis` | Cell | Effect |
|---|---|---|
| **`issuer_record`**: V/70A prints this star, by its motion, brightness or cross-name, at a wrong position | `gl` | the number stands; `merge.unlinked.gl.disposed`, no ledger row |
| **`other_star`**: V/70A's motion, brightness or cross-name is another star's | `gl` | the number leaves the record for the one on the Tycho-2 entry `onto` names, or for none where `onto` is empty; `merge.unlinked.gl.leaves.disposed`, ledgered |
| **`blend`**: Hipparcos measured a pair as one star ([§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it), rank 4) | `hip` | the number is the pair's and stands on its primary; `merge.unlinked.hip.blend`, no ledger row |

V/70A's position is good to about 10″ and wrong by arcminutes on some rows,
while its proper motion and V come from the star itself, so those decide where
the position fails. Two records can exchange their numbers: GJ 1141 A and B
print one shared place, and the brighter star, WDS's A, is HIP 53953.
`cell-dispositions-pure.test.ts` recomputes each GJ row from V/70A's motion
against HIP2's: a move lands on the nearer of its two stars, and a row with one
star to weigh is held to the miss that one in a hundred GJs with a confirmed
HD exceeds. The GJ 1141 swap is recomputed from brightness.
