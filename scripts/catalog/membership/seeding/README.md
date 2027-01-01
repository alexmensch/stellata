# Seeding — records from the primaries' own links

Which Tycho-2 entry, HIP, HD, HR and GJ name one star, derived from the
primaries alone. `build:membership`'s spine side starts from these records, so
no merge decision is read from the inherited spine
([§ 3.2](/docs/catalog-driver.md#32-retiring-the-spines-consumers--per-column-per-consumer-in-order)).
The labels a record ends on are still the label merge's
(`../../classic-ids/label-merge/README.md`), which runs over them.

## Files in this area

```
scripts/catalog/membership/seeding/
  hip-placement-pure.ts    placeHips: the Tycho-2 entry each I/239 HIP sits
                           on. Pure.
  seed-records-pure.ts     seedPlaces (every entry and HIP a star is seeded
    (+ test)               from), rosterSeeds (which seed each roster line
                           takes), a seed's cells (seedHds, seedGls),
                           v70aRowsByNumber, V/70A's rows of stars, and
                           seedRulings, what the reviewed cell dispositions
                           say of them. Pure.
  ruling-checks-pure.ts    requireRulingsHold: each cell disposition still
    (+ test)               rests on what the primaries print, and still
                           changes a record. Pure.
  seed-rows-pure.ts        seedRows: one row per roster line in line order,
                           then the V/70A cohort's, then the Sun's; and
                           seedOutcomes, their lineage. Tested through
                           ../membership-manifest-pure.test.ts. Pure.
  v70a-cohort-pure.ts      v70aCohort: which V/70A rows seed a star of their
    (+ test)               own, and why each other one does not
                           (#the-v70a-cohort). Pure.
  v70a-listing-pure.ts     listedRows and coveredRows: the lineage and identity
                           rows of each V/70A row no record answers to, and of
                           each CNS5 row the cohort answers for. Pure.
  seed-origin-pure.ts      seedOrigins: the primary's row each seed is
    (+ test)               founded on, its lineage origin key. Pure.
  spine-roster-pure.ts     spineRoster, the one door to the spine. Pure.
  label-links-pure.ts      The HD, HR, GJ and HIP links the seeds read,
                           indexed. Pure.
  primaries-cells-pure.ts  primariesCells, for build:astrometry-request. Pure.
```

## What is still read from the spine

`SpineRoster` hands out one thing: which line carried a TYC, and which a HIP,
one lookup each, never which two shared a line. The roster decides which
records take the label merge and which are additions (`stellata-hooj.17.20`). A
line carrying either that reaches no primary fails the build.

CNS5's row for the Sun states neither number nor position, so `seedRows` writes
its row.

## Placing a HIP

Tycho-2's `hip` column gives a HIP its entry. Where it gives one HIP to
several, a pair-review disposition decides, else the
[pair rule](../merge-derivation/pair-rule/README.md#connected-is-not-unique--the-pair-rule).
A HIP Tycho-2 names nowhere sits where a reviewed cell disposition puts it: a
number Hipparcos measured for a pair as one star stands on the pair's primary.
Any other HIP on no entry, or on several that nothing decides between, seeds a
record of its own with no entry. Two HIPs on one entry, a disposition restating another
pair, and one naming a HIP I/239 lacks each fail the build.

An HD printed beside a HIP never places it: I/239 prints HD 224598 beside
HIP 118240, a star 62″ from the one IV/25 gives that HD to.

## Which seed a line takes

`SpineRoster` answers one question per identifier — which line carried this
TYC, or this HIP — and never which two sat on one line. A seed whose HIP is on
a line takes that line, on its own entry's line where it has one. Where a
pair-review disposition gives the HIP to an entry IV/25 numbers apart from the
other, the line stays with the other entry's seed (36 Oph, μ Dra, 53 Aqr).

## The V/70A cohort

A star V/70A prints that is no **place** — no Tycho-2 entry or HIP that seeds a
record, on the roster or not — seeds one of its own, and takes the label merge
and the binding dispositions like any roster record. `v70aCohort` judges each of
V/70A's rows, by number and then component, in this order:

1. A place carries the number: the row is that place's **component**, unless it
   is an earlier component than the place's own (Gl 333.2 A, whose B is a place).
2. The HD it prints, SIMBAD's object for it, CNS5's `hip` or a place binding its
   Gaia source makes it a place. A
   source the binding gates refuse still says whose number it is: GJ 3450 B is
   HIP 36642, whose own record the same gate leaves unbound.
3. A Gaia source an earlier row took, or none beside an earlier row's: that
   star's component.
4. Something held names its star — a Gaia source the
   [binding](../binding/README.md) weighs, passed or refused, a SIMBAD object
   without one, CNS5's own row for it, or a binding disposition — so it
   **seeds**.
5. V/70A prints one entry for a system no source is held for, and CNS5 numbers
   its stars with theirs: the [census](../additions/README.md) admits those.
6. Nothing held says which star it is.

### The CNS5 rows it answers for

Under a number the cohort seeds, a CNS5 component whose
[binding](../binding/README.md) reaches a Gaia source no seeded star took is a
census record, so the second star of a pair neither of whose stars is a place
ships: Gl 65 B, UV Ceti. The cohort answers for the others (`covered`). One that
is not the seeded star's own row writes a `membership.cns5-covered` lineage row
with the source CNS5 prints for it: where the gates refuse that source the star
is real and undrawn here, GJ 1080 B (`stellata-hooj.50.2`).

### The rows it lists

`data/membership/v70a-listed.tsv` names every V/70A row no record answers to,
by its number or as the row that founds it, in V/70A's own `name` and `comp`, so a row is on a record or on this list
(`../membership-manifest-gate.test.ts`). It is a view of the
`membership.v70a-listed.*` lineage rows.

| `reason` | Rows | `evidence` |
|---|---|---|
| `component` | <!-- count:membership-manifest/membership.v70a-listed.component -->359<!-- /count --> | the GJ of the record that holds the number, or of the one on the same source |
| `hd_on_record` | <!-- count:membership-manifest/membership.v70a-listed.hd-on-record -->47<!-- /count --> | the HD, a place's |
| `star_on_record` | <!-- count:membership-manifest/membership.v70a-listed.star-on-record -->6<!-- /count --> | the place's HIP or TYC |
| `cns5_components` | <!-- count:membership-manifest/membership.v70a-listed.cns5-components -->12<!-- /count --> | CNS5's numbers for the system's stars |
| `unidentified` | <!-- count:membership-manifest/membership.v70a-listed.unidentified -->140<!-- /count --> | empty: SIMBAD is asked about the manifest's own numbers, so its silence on one of these says nothing. Identifying them is `stellata-hooj.50.1` |

## The origin of a seed

The row that founds the record, and the key all its
[lineage](../../lineage/identity/README.md#the-origin-key) is filed under: its
Tycho-2 entry (`i259:`), else its HIP's I/239 row (`i239:`), else CNS5's row for
its GJ (`cns5:`), else V/70A's (`v70a:`). CNS5's row counts only where it numbers
that star, component letter included: where it lists the system's components
alone, or files the star under another number (Gl 157.1, its GJ 9140), V/70A's
row is the record's. The key is the founding row's, so it stays where the label
merge re-spells the GJ. The Sun's is CNS5's row 0. A GJ in neither catalogue
fails the build, as does one row founding two records. A record whose
founding row moves is a re-key, counted by catalogue
([The summary](../release-baseline/README.md#the-summary)).

## The HD of a seed

IV/25's for the seed's entry. Where the HIP's own printed HD is one that IV/25
or SIMBAD gives the entry, that one is shown and IV/25's others are aliases,
as the [close-pair rule](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)
lets either witness name it. With no IV/25 row, the HD I/239 and IV/27A print for
the HIP, less any that is another star's (`hdHolders`): one IV/25 gives a
roster entry carrying no HIP, or one IV/25 and SIMBAD's TYC → HD pull both give
an entry Tycho-2 names no HIP on, SIMBAD not naming it on this one. The second
splits what AT-HYG made one row of: HD 224598 (V 8.3) from HIP 118240 (V 11.4,
62″ away), HD 25035 from HIP 18600 and HD 63229 from HIP 38014. HIP 117081 keeps
HD 222834, 6″ from the entry IV/25 gives it to: SIMBAD names it on both, as
222834A and 222834B. A pair's two HIPs can both print one HD; both keep it.

A [cell disposition](../merge-derivation/README.md#disposing-a-queued-cell)
overrides both: the HD it says ships is shown, one it moves is gone from the
entry it leaves, and an undecided one is not taken from its holder.

Every HD that is not simply IV/25's for the entry writes a `seed.hd.*` lineage
row saying why, and a withheld one names the entry that holds it.

### A ruling that no longer holds

`requireRulingsHold` fails the build on a cell disposition whose evidence has
moved: a `differs` row whose `derived` is no longer what its `from` link reads,
or whose `ships` the other link no longer prints; a `derived_only` row whose HD
IV/25 no longer gives the entry; a row naming a place no roster record is seeded
on. It also fails on one that changes no record, found by seeding the roster a
second time under no ruling. An `undecided` `differs` row is exempt from the
second test, since it records an open question the default happens to answer the
same way (HD 18281, HD 18282).

## The GJ of a seed

CNS5 issues the number: its row for the seed's Gaia source, else for its HIP.
V/70A supplies its own spelling where it names the same star, by the first that
names one number: its `HD` column, its position on one entry within the
[positional witness](../positional-witness/README.md)'s tolerance, or the number
SIMBAD's object for the seed's source carries, where V/70A prints it with no HD
to check it by. SIMBAD's number alone names nothing. An entry covering several
components is spelled with the first (`Gl 25 AB` → `Gl 25A`), and a number
V/70A prints under `Gl` keeps that prefix.

A number two seeds claim goes to the one the earlier rung names, or to neither
on a tie. Then a seed left with several components of one system takes the
first no other seed holds. A disposition decides before any rung.

## Every cell a binding starts from

`primariesCells` lists each place and each CNS5 and V/70A number once, for the
astrometry request to pull every source a record's binding can weigh. It reads
no spine, so a GJ that leaves one star's record is covered on the star CNS5
gives it to ([The request](../../astrometry-request/README.md)).
