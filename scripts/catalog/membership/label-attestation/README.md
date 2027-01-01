# Label attestation — which classical labels a manifest row keeps

After the label merge (`../../classic-ids/label-merge/README.md`), each
manifest row's classical cells are held against the primaries that publish
them: an unattested Flamsteed number leaves the row for
`data/membership/label-drops.tsv`, and the `routes` column names the primary
attesting each cell that stays ([Columns](../README.md#columns)).

## Files in this area

```
scripts/catalog/membership/label-attestation/
  label-attestation-pure.ts       Which labels a row keeps
                                  (attestedLabels, the kept row with its own
                                  attestation; attestRow, the attestation
                                  alone) and its routes column with the
                                  unattested outcomes (routedRow), for spine
                                  rows and additions alike. Pure.
```

## The unattested labels leave the row

**A Flamsteed number no primary attests leaves the row.** The label merge's
backstop still takes the number from the inherited spine
([What is still read from the spine](../seeding/README.md#what-is-still-read-from-the-spine)),
so one IV/27A, WGSN and SIMBAD's accepted numbers
([Which SIMBAD numbers are Flamsteed numbers](../../simbad/README.md#which-simbad-numbers-are-flamsteed-numbers))
all lack for the star is emptied into `data/membership/label-drops.tsv`, keyed on
the manifest row as it stands afterwards: <!-- count:membership-manifest/membership.label-drop.flamsteed-unattested -->3<!-- /count --> today
(`1 Ara`, `11 Sgr`, `18 UMi`, each on `flamsteed-refusals.tsv`). Every other cell
comes off a primary, and `routedRow` fails the build on an HD none attests.

<a id="simbad-attests-it-never-fills"></a>**SIMBAD attests a Flamsteed
cell; it never supplies one.** IV/27A's own Flamsteed column reaches 212 in
Puppis and 89 in Centaurus, so the rule's range admits numbers the IAU WGSN
designates as Gould numbers (`171 G. Pup`) and cannot tell the two apart; a
SIMBAD number agreeing with a cell the record already carries is two
witnesses, a SIMBAD number alone is one. Filling an empty cell waits on a
primary Flamsteed edition (`stellata-hooj.46.3`).

**No dropped label keys its record**: a Flamsteed number is no designation
([§ 7](/docs/catalog-driver.md#7-identity-and-ordering-rules)), so a drop writes no SID event.
