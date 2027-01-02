# Catalog record — build side

The record layout and its codec are the on-disk contract both the build
and the viewer read, so they live in
[`/src/catalog-format/record/`](/src/catalog-format/record/README.md).
This folder holds the build's own halves of it.

```
scripts/catalog/record/
  gaia-apsis-source.ts (+ test)   GAIA_APSIS with its parse, declared
                                  (../../util/sources/).
  record-phase.ts (+ test)        The phase tag on the build's record list,
                                  `Sorted`, `Unsorted`, `AllocatedSids` and
                                  `Finalised`,
                                  and the tags' constructors (#record-phases).
  record-order-pure.ts (+ test)   `apparentVFromSol` — the key the build sorts
                                  records on — `sortIntoRecordOrder`, the sort
                                  that hands on `Sorted` records (Sol, the
                                  constellation figures' stars, the rest,
                                  no-light records last), and
                                  `assertSolFirst`, throwing unless exactly
                                  one record carries FLAG_IS_SOL and it sorted
                                  to SOL_RECORD_INDEX (record 0, stated in
                                  catalog-pure.ts). Pure.
                                  /src/catalog-format/record/README.md#record-order.
  curated-records.ts (+ test)     CURATED_RECORDS — the curated-records
                                  source (#curated-records).
  search-index-pure.ts (+ test)   buildSearchIndex — one wire entry per
                                  record a user can type an identifier for
                                  (buildSearchEntry owns the wire shape),
                                  with SearchCounts, the snapshot's search
                                  count block. Pure.
  records-stage-pure.ts (+ test)  recordsCounts — RecordsCounts, the
                                  snapshot's records count block, over the
                                  sorted records — and wireVariability,
                                  the period, amplitude and phase
                                  each record writes. Pure.
  encode-catalog-pure.ts (+ test) encodeCatalog — the finalised records
                                  (their SIDs and display names), their
                                  multiplicity statuses and the
                                  binary-primary claims' union to the
                                  assembled
                                  catalog.bin buffer: header, name table (the display
                                  names, NAME tiers only), then each record
                                  with its Apsis cells. The flags byte is
                                  the bits the record carries from its
                                  creation (IS_SOL, the companion bits)
                                  plus the three derived ones
                                  (/src/catalog-format/record/README.md,
                                  byte 35). Throws on a status
                                  list that does not pair one-for-one with
                                  the records, on a binary-primary claim
                                  addressing no record, on NO_SID,
                                  and unless Sol is the one record without
                                  a constellation. Pure.
```

## Record phases

The build's record list carries the phase it has reached, as a compile-time
tag (`Records<P>`, `record-phase.ts`), and each pass whose place in the order
matters takes the phase it runs in, so a pass moved out of its place does
not compile:

| Phase | Entered by | Passes that take it |
| --- | --- | --- |
| `walked` | the manifest walk | `applyStarNames`, `systemCoherenceVerdicts`, `applySystemCoherence` |
| `named` | the walked passes | `promoteCompanions` |
| `promoted` | promotion | `sortIntoRecordOrder` |
| `sorted` | `sortIntoRecordOrder` | `buildHipToIndex`, `inferBinaries`, `applyVariability`, `anchorPulsations`, `ccdmClaims`, `pairVariableClaims`, `buildCatalogRowIndexMap`, `renderableCompanionClaims`, `physicalOverlaps`, `overlapLineageLines`, `multiplicityStatuses`, `buildSystemMembership`, `lentDistanceRecords`, `multiplicityLineageLines`, `catalogSidObjects`, `recordsCounts`, `assignDisplayNames`, `namingLineageLines` |

A reader of positions taken before the sort — `coherenceLineageLines`,
`promotionLineage`, `movedRecords` — takes `Unsorted`, any phase but
`sorted`, so it cannot be handed the sorted list its indices no longer
address.

Each order it holds, and why:

- **Naming, then promotion** — the anchor-is-the-component refusal reads the
  `bayerComponent` naming writes ([Row identity](../companions/identity/README.md#anchor-is-the-component-refusal)).
- **Coherence, then promotion** — minted members project off already-coherent
  anchors ([System distance coherence](../multiplicity/README.md#system-distance-coherence)).
- **The sort, then every index-keyed pass** — indices are final only after it
  ([Record order](/src/catalog-format/record/README.md#record-order)).
- **The row-index map, then the wings** — the wings take resolved pairs, which
  only the map resolves, and the map takes `Sorted`.
- **Naming, then variability** — GCVS fills `desigCon` only where IV/27A
  left it empty, and `desigCon` exists only once naming attaches it
  ([Field groups](#field-groups)).
- **SID allocation, then display names** — the curated overrides key on SIDs,
  and `assignDisplayNames` takes `AllocatedSids`, which only the allocation
  stage tags (`allocatedSids`).

Passes in one phase are free to run in either order: naming and coherence.
The `FLAG_BINARY_PRIMARY` claimants' precedence — geometric, CCDM,
pair variable, renderable wings — is the order of `PRIMARY_CLAIMANTS`, which
`binaryPrimaries` runs them in ([Binary-primary claims](../multiplicity/README.md#binary-primary-claims)),
and `encodeCatalog` sets the bit from its union.

`Finalised` is the sorted records with each one's SID and display name, built
only by `finalise`, which throws unless the three pair one-for-one, and is
what `encodeCatalog` and `buildSearchIndex` take. A record itself carries no
display name.

## Field groups

A field filled after the walk does not exist on a record before the step that
fills it: the walk builds `WalkedStar` (`../parse/stars-parse.ts`), and each
step attaches its group with `attach` (`record-phase.ts`), which writes the
fields onto the same records and hands them back typed with them. A read of a
group member on an earlier handle does not compile.

| Group | Fields | Attached by |
| --- | --- | --- |
| `NamingFields` | `desigCon`, `iauName`, `eponym`, `bayer`, `bayerSup`, `bayerComponent`, `gould`, `gouldHalf`, `aliases` | `applyStarNames`, from IV/27A's `desigCon` (`designationConstellation`) |
| `MultiplicityFields` | `companionIdx` | `sortedPasses`, from `inferBinaries`' nearest neighbours |
| `VariableFields` | `periodDays`, `amplitudeMag`, `varType`, `gcvsEpochJd`, `pairComponent`, `gcvsName` | `applyVariability`, in `sortedPasses` |
| `PhaseFields` | `maximum` | `anchorPulsations`, in `sortedPasses`, which reads `VariableFields` |

Each phase's record type is the default of `Records<P>`: `walked` records are
`WalkedStar`, `named`, `promoted` and `sorted` ones `NamedStar`. The groups
attached inside the sorted phase ride the handle `sortedPasses` returns, which
every later stage takes as `Sorted<Star>`. A record promotion mints is a
`NamedStar` literal, so it states every naming field and no later group;
leaving one to a default does not compile.

`enterPhase` and `allocatedSids` are the tags' only constructors. Each phase
is entered once, by the pass that completes it, the SIDs are tagged once, by
the allocation stage, and `../build-catalog.test.ts` pins those call sites;
tests call both to build fixtures.

## Curated records

A record no source table states — Sol, today — is one `CuratedRecord`: its
placement, V, direction solution and spectral type, each the value one
cascade's `curated` tier answers with. `CURATED_RECORDS` maps a manifest row
to its record on `isSolRecord` (the manifest's `term` is `sol`), the one owner of that identity;
`loadReadStarsInputs` hands it to `readStars` as `curatedRecords`, and the
walk passes each field to its cascade (`../parse/README.md#per-row-pipeline`).
No cascade knows which record it is curating.

Each curated tier keeps its place in its cascade: the bottom of parallax, V
and direction, so a source table that starts reaching the record wins over
the curation there; the top of spectral class, where a curation exists to
overrule SIMBAD ([The resolver](../spectral/README.md#the-resolver)).

**The placement is the origin**, `OriginPlacement` from the parallax cascade:
distance zero, so no parallax and no distance modulus. A record whose parallax
resolves `curated` is therefore at rest, keeps the absolute magnitude its
placement states, runs no proper-motion rescue and has no positional
constellation — the walk reads all four off that one result rather than off
the record's identity.

## Search entry order

`search-index.json` entries run brightest-looking first, whatever the record
order is ([Record order](/src/catalog-format/record/README.md#record-order) puts
the constellation figures' stars ahead). Two readers rest on it: the typeahead
breaks its last ties by entry order and shows ten rows, and the HD, HR and Gliese
maps give an ambiguous number to the first entry carrying it. Records with no
light go last. Each entry states its record in `i`, so nothing reads a record
index off its place.
