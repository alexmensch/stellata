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
                           takes), a seed's cells (seedHds, seedGls), and
                           seedRulings, what the reviewed cell dispositions
                           say of them. Pure.
```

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
a line takes that line, on its own entry's line where it has one. A HIP that a
`hip2_position` disposition puts on an entry with no line leaves the line to
the other entry's seed (36 Oph, μ Dra, 53 Aqr).

## The HD of a seed

IV/25's for the seed's entry. Where the HIP's own printed HD is one that IV/25
or SIMBAD gives the entry, that one is shown and IV/25's others are aliases,
as the [close-pair rule](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)
lets either witness name it. With no IV/25 row, the HD I/239 and IV/27A print for
the HIP, less any that IV/25 gives a roster entry carrying no HIP, which is
another star's. A pair's two HIPs can both print one HD; both keep it.

A [cell disposition](../merge-derivation/README.md#disposing-a-queued-cell)
overrides both: the HD it says ships is shown, one it moves is gone from the
entry it leaves, and an undecided one is not taken from its holder.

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
