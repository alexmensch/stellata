# Label attestation — the last cells of a manifest row

After the label merge (`../../classic-ids/label-merge/README.md`), each
manifest row takes its Flamsteed number, and the `routes` column names the
primary attesting each classical cell ([Columns](../README.md#columns)).

## Files in this area

```
scripts/catalog/membership/label-attestation/
  label-attestation-pure.ts       labelledRow: the row with its Flamsteed
    (+ test)                      number and its routes, and the unattested
                                  outcomes. attestIdentifiers: which primary
                                  publishes each classical cell. Pure.
```

**The Flamsteed number comes from `../../flamsteed/`, by the HD and HIP the
record ends on** ([The rule](../../flamsteed/README.md#the-rule)), so a label
merge that moves the HD moves the number with it. Each writes a
`flamsteed.<source>` lineage row. A Flamsteed number is no designation
([§ 7](/docs/catalog-driver.md#7-identity-and-ordering-rules)), so gaining or
losing one writes no SID event.

The index hands each Flamsteed number over with its source, which is its route.
Every HD comes off a primary, and `labelledRow` fails the build on one none
attests.
