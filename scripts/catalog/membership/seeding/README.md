# Seeding — the roster's records from the primaries' own links

Which Tycho-2 entry, HIP, HD, HR and GJ name one star, derived from the
primaries alone. `build:membership`'s spine side is to start from these
records, so that no merge decision is read from the inherited spine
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
                           takes), and a seed's cells: seedHds, seedGl over
                           positionalGls. Pure.
```

## Placing a HIP

Tycho-2's `hip` column gives a HIP its entry. Where it gives one HIP to
several, a pair-review disposition decides, else the
[pair rule](../merge-derivation/pair-rule/README.md#connected-is-not-unique--the-pair-rule).
A HIP on no entry, or on several that nothing decides between, seeds a record
of its own with no entry. Two HIPs on one entry, a disposition restating another
pair, and one naming a HIP I/239 lacks each fail the build.

An HD printed beside a HIP never places it: I/239 prints HD 224598 beside
HIP 118240, a star 62″ from the one IV/25 gives that HD to.

## Which seed a line takes

`SpineRoster` answers one question per identifier — which line carried this
TYC, or this HIP — and never which two sat on one line. A seed whose HIP is on
a line takes that line, on its own entry's line where it has one. A HIP that a
`hip2_position` disposition puts on an entry with no line leaves the line to
the other entry's seed (36 Oph, μ Dra, 53 Aqr).

## The HD of a seed

IV/25's for the seed's entry. With none, the HD I/239 and IV/27A print for its
HIP, less any that IV/25 gives a roster entry carrying no HIP, which is
another star's. A pair's two HIPs can both print one HD; both keep it.

## The GJ of a seed

CNS5 issues the number: its row for the seed's Gaia source, else for its HIP.
V/70A supplies its own spelling where it names the same star — by its `HD`
column, by its position alone among the entries within the
[positional witness](../positional-witness/README.md)'s tolerance, or by the
number SIMBAD's object for the seed's source carries, where V/70A prints that
number with no HD to check it by. SIMBAD's number alone names nothing. A V/70A
entry covering several components is spelled with the first
(`Gl 25 AB` → `Gl 25A`). A rung naming two numbers names neither.
