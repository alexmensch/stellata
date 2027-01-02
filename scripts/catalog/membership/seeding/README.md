# Seeding — every primaries record, from the primaries' own links

Which stars the primaries list, and which Tycho-2 entry, HIP, HD, HR and GJ name
each, derived from the primaries alone. Every primaries record of the manifest
starts here, on one path: no rule asks which catalogue, or AT-HYG, had the star.
The labels a record ends on are the label merge's
(`../../classic-ids/label-merge/README.md`), which runs over the seeded ones.

Four sets of stars seed records, each taking only what the ones before it leave:

1. **The places** — every Tycho-2 entry IV/25 gives an HD, every HIP of I/239, and
   the two together where a HIP [sits on an entry](#placing-a-hip), less
   [the entries that are components](#an-entry-that-is-a-component).
2. **[The V/70A cohort](#the-v70a-cohort)** — V/70A's stars that are no place.
3. **[The CNS5 census](#the-cns5-census)** — the stars CNS5 alone numbers.
4. **The Sun**, whose row in CNS5 states neither number nor position, so
   `seedRows` writes it.

## Files in this area

```
scripts/catalog/membership/seeding/
  hip-placement-pure.ts    placeHips and joinBySource: the Tycho-2 entry each
                           I/239 HIP sits on. Pure.
  seed-records-pure.ts     seedPlaces (every entry and HIP a star is seeded
    (+ test)               from), a seed's cells (seedHds, seedGls),
                           splitComponents (#an-entry-that-is-a-component),
                           v70aRowsByNumber, V/70A's rows of stars, and
                           seedRulings, what the reviewed cell dispositions
                           say of them. Pure.
  ruling-checks-pure.ts    requireRulingsHold: each cell disposition still
    (+ test)               rests on what the primaries print, and still
                           changes a record. Pure.
  seed-rows-pure.ts        seedRows: the four sets' rows in order, and the
                           primaries' rows that found none; and
                           seedOutcomes, their lineage. Tested through
                           ../membership-manifest-pure.test.ts. Pure.
  v70a-cohort-pure.ts      v70aCohort: which V/70A rows seed a star of their
    (+ test)               own, and why each other one does not
                           (#the-v70a-cohort). Pure.
  cns5-census-pure.ts      cns5Census: which CNS5 rows seed a star, and the
    (+ test)               record each other one's star is on
                           (#the-cns5-census). Pure.
  component-rows-pure.ts   componentRows: the lineage and identity rows of the
                           primaries' rows whose star is on another record,
                           and the Gaia sources they leave to the magnitude
                           term. Pure.
  v70a-listing-pure.ts     listedRows and coveredRows: the lineage and identity
                           rows of each V/70A row no record answers to, and of
                           each CNS5 row the cohort answers for. Pure.
  seed-origin-pure.ts      seedOrigins: the primary's row each seed is
    (+ test)               founded on, its lineage origin key. Pure.
  label-links-pure.ts      The HD, HR, GJ and HIP links the seeds read,
                           indexed. Pure.
  primaries-cells-pure.ts  primariesCells, for build:astrometry-request. Pure.
```

## Placing a HIP

Tycho-2's `hip` column gives a HIP its entry. Where it gives one HIP to
several, a pair-review disposition decides, else the
[pair rule](../merge-derivation/pair-rule/README.md#connected-is-not-unique--the-pair-rule).
A HIP Tycho-2 names nowhere sits where a reviewed cell disposition puts it: a
number Hipparcos measured for a pair as one star stands on the pair's primary.

**A HIP Tycho-2 names nowhere sits on the entry that binds its Gaia source**
(`joinBySource`, `seed.hip.same-source`): one star, one record. The entry must
carry no HIP, and the source must be one HIP's and one entry's alone. These are
HIPs Hipparcos published no solution for, so no position speaks, and SIMBAD's one
object carries the HIP and the entry's TYC
([§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it),
rank 3). X Sge is the shape: HIP 98909 and HD 190606, drawn once. Two entries on
one source stay two stars, whatever the best-neighbour walk says.

Any other HIP on no entry, or on several that nothing decides between, seeds a
record of its own with no entry. Two HIPs on one entry, a disposition restating another
pair, and one naming a HIP I/239 lacks each fail the build.

An HD printed beside a HIP never places it: I/239 prints HD 224598 beside
HIP 118240, a star 62″ from the one IV/25 gives that HD to.

## An entry that is a component

IV/25 often gives one HD to both Tycho-2 entries of a close pair, or gives it to
the entry beside the one the HIP sits on. A designation on two records names a
granularity and keys no SID ([§ 4.1](/docs/sid.md#41-same-as-equivalence-graph)),
so an HD ships once, and **an entry with no HIP whose every HD another record
ships founds none** (`splitComponents`). Who ships it, in order:

1. the record with a HIP; two HIPs that print one HD both keep it, each having its
   HIP to key on;
2. of two entries with no HIP, the one whose Gaia source publishes a parallax,
   then one on a source with none, then an unbound one — the others would park
   for want of a parallax;
3. the lower Tycho-2 number. HD 86269 goes to the higher: the lower one's source is
   a 2-parameter solution.

An entry with an HD of its own founds a record without the shared one
(`seed.hd.held-elsewhere`).

## The component ledger

`data/membership/component-ledger.tsv` names each Tycho-2 entry and CNS5 row that
founds no record, a designation of the record concerned, and why, as the
`on-record.*` lineage rows say it:

| `reason` | Rows | What the named record is |
|---|---|---|
| `every_hd` | <!-- count:membership-manifest/membership.on-record.every-hd -->337<!-- /count --> | the holder of every HD IV/25 gives the entry ([above](#an-entry-that-is-a-component)). The entry may still have a Gliese number of its own (`stellata-hooj.46.10`) |
| `same_number` | <!-- count:membership-manifest/membership.on-record.same-number -->0<!-- /count --> | the star of an earlier CNS5 row of the number |
| `same_source` | <!-- count:membership-manifest/membership.on-record.same-source -->0<!-- /count --> | the star on the Gaia source the row binds |
| `same_hip` | <!-- count:membership-manifest/membership.on-record.same-hip -->0<!-- /count --> | the star of the HIP the row prints, the row binding no source |
| `companion` | <!-- count:membership-manifest/membership.on-record.companion -->19<!-- /count --> | **another star**: CNS5 prints the system's HIP on each component, and the row binds a source of its own. The ledger does not say it is drawn (`stellata-hooj.50.2`) |

Every IV/25 entry and I/239 HIP is on a record or on that ledger
(`../membership-manifest-gate.test.ts`). A Gaia source a row leaves goes to the
magnitude term under `admit.magnitude.component`
([A primaries row's unshipped candidate](../magnitude-term/README.md#a-primaries-rows-unshipped-candidate)).

## The V/70A cohort

A star V/70A prints that is no **place** — no Tycho-2 entry or HIP that seeds a
record — seeds one of its own. `v70aCohort` judges each of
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
   its stars with theirs: the [census](#the-cns5-census) admits those.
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
| `component` | <!-- count:membership-manifest/membership.v70a-listed.component -->343<!-- /count --> | the GJ of the record that holds the number, or of the one on the same source |
| `hd_on_record` | <!-- count:membership-manifest/membership.v70a-listed.hd-on-record -->43<!-- /count --> | the HD, a place's |
| `star_on_record` | <!-- count:membership-manifest/membership.v70a-listed.star-on-record -->3<!-- /count --> | the place's HIP or TYC |
| `cns5_components` | <!-- count:membership-manifest/membership.v70a-listed.cns5-components -->12<!-- /count --> | CNS5's numbers for the system's stars |
| `unidentified` | <!-- count:membership-manifest/membership.v70a-listed.unidentified -->139<!-- /count --> | empty: SIMBAD is asked about the manifest's own numbers, so its silence on one of these says nothing. Identifying them is `stellata-hooj.50.1` |

## The CNS5 census

Each CNS5 row whose star no place or cohort star is seeds one (`cns5Census`):
chiefly the `GJ 1xxxx` numbers CNS5 issued itself. A row founds none where

- it is the row of a number a record ships, or of one a `gl:` link of
  `data/sid/sameas-overrides.tsv` joins to it (GJ 9140 is Gl 157.1);
- a record on a Tycho-2 entry carries its bare number and V/70A prints that
  number: the whole system counts as held, so CNS5's other components of it are
  not enumerated (`stellata-hooj.50.2`). A number only CNS5 issues holds nothing
  but itself, so GJ 9681B ships beside GJ 9681A;
- its number or its Gaia source is an earlier row's, its `hip` is a place's, or a
  place or a cohort star binds its source: [the component ledger](#the-component-ledger)
  names that record.

The match is letter-aware: GJ 3131B is the other star of GJ 3131A's pair. A
number V/70A prints under `Gl` keeps that prefix here too.

## The origin of a seed

The row that founds the record, and the key all its
[lineage](../../lineage/identity/README.md#the-origin-key) is filed under: its
Tycho-2 entry (`i259:`), else its HIP's I/239 row (`i239:`), else CNS5's row for
its GJ (`cns5:`), else V/70A's (`v70a:`). CNS5's row counts only where it numbers
that star, component letter included: where it lists the system's components
alone, or files the star under another number (Gl 157.1, its GJ 9140), V/70A's
row is the record's. The key is the founding row's, so it stays where the label
merge re-spells the GJ. The Sun's is CNS5's row 0. The catalogue also names the record's admission code
(`admit.tycho2.*`, `admit.i239.*`, `admit.cns5.*`, `admit.v70a-cohort.*`,
`admit.sun`); a cohort star is admitted from V/70A whichever row founds it. A GJ in neither catalogue
fails the build, as does one row founding two records. A record whose
founding row moves is a re-key, counted by catalogue
([The summary](../release-baseline/README.md#the-summary)).

## The HD of a seed

IV/25's for the seed's entry. Where the HIP's own printed HD is one that IV/25
or SIMBAD gives the entry, that one is shown and IV/25's others are aliases,
as the [close-pair rule](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)
lets either witness name it; where SIMBAD names IV/25's own number for the entry
as well, IV/25's is shown and the other is not the record's (7 CrB, HIP 76669:
HD 139892, HD 139891 being the other star's). With no IV/25 row, the HD I/239 and
IV/27A print for the HIP, less any IV/25 gives an entry carrying no HIP, unless
SIMBAD names it on the HIP's own entry (`hdHolders`). That splits what AT-HYG made
one row of: HD 224598 (V 8.3) from HIP 118240 (V 11.4,
62″ away), HD 25035 from HIP 18600 and HD 63229 from HIP 38014. HIP 117081 keeps
HD 222834, 6″ from the entry IV/25 gives it to: SIMBAD names it on both, as
222834A and 222834B. A pair's two HIPs can both print one HD; both keep it.

A [cell disposition](../merge-derivation/README.md#disposing-a-queued-cell)
overrides both: the HD it says ships is shown, one it moves is gone from the
entry it leaves, and an undecided one is not taken from its holder.

Every HD that is not simply IV/25's for the entry writes a `seed.hd.*` lineage
row saying why, and a withheld one names the entry that holds it. Where SIMBAD
was never asked about the HIP's own entry, which only a build on an
[owed](../../../pipeline/README.md#an-owed-re-pull) pull meets, an HD it could still
name there stays off the record under `seed.hd.unasked`. Once SIMBAD names it on
that entry, the HIP's record takes it: HD 348058 is HIP 89018's (XZ Her, TYC
1571-704-1), though IV/25 prints it on TYC 1571-96-1.

### A ruling that no longer holds

`requireRulingsHold` fails the build on a cell disposition whose evidence has
moved: a `differs` row whose `derived` is no longer what its `from` link reads,
or whose `ships` the other link no longer prints; a `derived_only` row whose HD
IV/25 no longer gives the entry; a row naming a place no record is seeded
on. It also fails on one that changes no record, found by seeding a
second time under no ruling. An `undecided` `differs` row is exempt from the
second test, since it records an open question the default happens to answer the
same way (HD 18281, HD 18282).

## The GJ of a seed

CNS5 issues the number: its row for a Gaia source a cross-match or SIMBAD gives the
seed, else for its HIP.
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
astrometry request to pull every source a record's binding can weigh. A
GJ that leaves one star's record is so covered on the star CNS5 gives it to ([The request](../../astrometry-request/README.md)).
