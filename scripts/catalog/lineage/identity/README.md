# Identity — the origin source row

What every [record lineage](../README.md) row is keyed on, and the one
identity row per record that carries a record's identifiers beside that key.

```
scripts/catalog/lineage/identity/
  identity-pure.ts               The identity row, identityRow its one
                                 constructor, and its file; refuses two
                                 records on one key. RECORD_KEY_COLUMNS,
                                 the five-cell tuple every ledger keyed on
                                 a record (parked, additions, label drops)
                                 spells its columns from, and its typed
                                 form RecordIdentifiers with the cell
                                 codec those ledgers share and recordKey,
                                 the joined tuple a ledger row and a
                                 manifest row match on.
  refounding-pure.ts (+ test)    refoundingOf, the old key → new key map of a
                                 baseline keyed on spine lines, and
                                 refoundedLines, its lines under the new keys
                                 (#re-founding).
  refounding.ts (+ test)         baselineKeys: whether a baseline needs that map,
                                 and the map, off the identity file its header
                                 names.
```

## The origin key

Every row is keyed on the record's **origin**: a `SourceRowRef` naming the
source row that founded the record. `classic-ids` runs before any record
exists, so its rows are keyed on the catalogue row stating each designation
([Classic-ID lineage](../../classic-ids/README.md#classic-id-lineage)).

| Record founded by | Origin key |
|---|---|
| a roster line ([Seeding](../../membership/seeding/README.md)) | its seed's Tycho-2 row, else its I/239 HIP ([The origin of a seed](../../membership/seeding/README.md#the-origin-of-a-seed)) |
| the Sun | CNS5's row for it, `cns5:0` |
| a star of the V/70A cohort | CNS5's row for its GJ, else its V/70A row |
| (no record) a V/70A row on `data/membership/v70a-listed.tsv` | its V/70A row |
| an addition group | the group anchor's source row — its IV/25 star, else its I/239 HIP, else its CNS5 row; the other members are evidence |
| a magnitude-term row | its Gaia DR3 `source_id` |
| a promoted companion | its `multiples.tsv` `(system_id, comp)` |
| (no record) a `multiples.tsv` component's binding | its row, the same `(system_id, comp)` |
| (no record) a component a Stage 5 rejection removes from `multiples.tsv` | the rejected pair's founding row ([Pairs lineage](/scripts/binaries/README.md#pairs-lineage)) |
| a cloud or Local Group object | its record in `clouds.json` / `local-group.json`, by slug (`clouds:<slug>`, `local-group:<slug>`) |
| (no record) a same-class SID merge whose key only a stored same-as edge carries | that edge: `sameas:` followed by its two designations ([SID events](/scripts/sid/README.md#sid-events)) |

## Re-founding

A baseline built while a roster record's key was its spine line
(`spine:<line>`) holds the same records under other keys. The diff reads such a
baseline through the old → new map (`baselineKeys`), in `key`,
`params` and `evidence` alike, so a record shows only what else changed and
never as one deleted and another added. The map is derived, not committed, from
the identity file the baseline was built beside, found by the sha1 its header
records; where that file is gone the diff is refused. An
old key is the current record whose identity row states the same five cells and
designations. A record whose identity also changed, or that shares it with
another, keeps its old key, and
diffs as removed and added. A cited row that the new key names leaves `evidence`,
where a row never cites its own origin ([Row contract](../README.md#row-contract)).

`decideMembership` keys every record on the row that founds it and refuses two
on one; a spine line that reaches no primary fails the
build. `refoundingOf` matches the two builds' identity files, and
the build prints how many of the baseline's old keys it matched.

## The identity row

Record index and SID are attributes, never keys. One **identity row** per
record (`build/lineage/identity.tsv.gz`, `identity-pure.ts`) carries the
origin key, the manifest's current five-cell tuple
(`tyc`/`hip`/`hd`/`gl`/`gaia_source_id`, with the bound Gaia id) and the
full designation set, all written by membership. Each column lands with the
stage that computes it, never as a placeholder: the record index (after the
apparent-V sort) arrives when the sort stage gains lineage, the SID with
allocation's. A later stage writes its columns to a file of its
own (`allocation.sids.tsv.gz`: key → SID), rotated with that stage and
never by rewriting membership's; the identity row is the join of those files
on the origin key. A record membership does not admit — a listed V/70A row, a
component group — still gets one, keyed on the cells it arrived with, so
trace finds it. The ledger views and trace take their key columns from
this row, never re-deriving them — except where the deciding stage's input
cells ARE the ledger's key: `binding-review.tsv` keys on the spine cells
the derivation weighed, which its curated dispositions join on, so those
ride membership's `membership.binding.*` row's `params`. A parked or dropped record never gets an
index or a SID: it has no `allocation.sids` row, and a SID it once held
is carried by allocation's parked, retired or merged row under the deciding
origin, with that decision's code as `cause`.

The manifest's five-cell tuple (`tyc`/`hip`/`hd`/`gl`/`gaia_source_id`) is
not the key: it changes exactly when a binding or label decision changes, so
a re-bind would diff as one record deleted and another added. The SID is not
the key either: mints and merges are what the diff exists to show.

A new Gaia data release changes magnitude-term origin keys. That is a real
identity change and travels as SID merge and retire events
([SID events](../README.md#sid-events)), not as re-keyed lineage.
