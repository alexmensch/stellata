# The primaries — the frozen tables membership is seeded from, and their links

IV/25, V/50, IV/27A, CNS5, V/70A, I/239, HIP2, Tycho-2, the two DR3
best-neighbour walks, SIMBAD's cross-IDs and the Flamsteed index, loaded as one
set. [Seeding](../membership/seeding/README.md) reads which stars there are and
which designations name one off them;
[the binding derivation](../membership/binding/README.md) reads each star's Gaia
source. Which source supplies what:
[§ 2](/docs/catalog-driver.md#2-identifier-sources--frozen-cds-files-not-live-simbad).

## Files in this area

```
scripts/catalog/primaries/
  primaries-tables.ts             loadPrimaryTables, the whole set, for
                                  build:membership and
                                  build:astrometry-request. Every table comes
                                  through the declaration the record build
                                  reads too, so one file has one parse.
  primaries-index-pure.ts         PrimaryTables and BindingTables; the indexes
    (+ test)                      over them (indexPrimaries, indexCns5); and
                                  the GJ key forms: bareGjKey, the gl: ↔ gl:
                                  bridges of data/sid/sameas-overrides.tsv
                                  (glAliasesFromEdges), glKeyVariants,
                                  cns5RowFor.
  link-tables-pure.ts             LinkTables: TYC → HD (IV/25), HIP → HD
    (+ test)                      (I/239, IV/27A), HR → HD (V/50), and the
                                  Gaia source each walk names.
  primaries-tables-fixture.ts     Test-only: PrimaryTables, empty but for the
                                  tables a case states.
```

**A GJ compares on its bare number only where the question is whether a
catalogue numbers the star** (`cns5Keys`). A row whose value a record takes is
looked up under its own key (`cns5ByOwnKey`), so a primary's bare cell never
takes a component's Gaia source
([The GJ fold stops at the component](../classic-ids/README.md#the-gj-fold-stops-at-the-component)).

A renumbering bridge makes both numbers name one star: CNS5's `GJ 9140` row
answers for `Gl 157.1`.
