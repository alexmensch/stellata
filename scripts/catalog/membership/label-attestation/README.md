# Label attestation — which classical labels a manifest row keeps

After the label merge (`../../classic-ids/label-merge/README.md`), each
manifest row's HD, Flamsteed and other classical cells are held against the
primaries that publish them: an unattested label leaves the row for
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

**A label no primary attests leaves the row.** After the merge, an HD —
display cell or alias — that IV/25, V/50 and I/239's own `HD` column all
lack, and a Flamsteed number IV/27A, WGSN and SIMBAD's accepted numbers
([Which SIMBAD numbers are Flamsteed numbers](../../simbad/README.md#which-simbad-numbers-are-flamsteed-numbers))
all lack for the star, are emptied into `data/membership/label-drops.tsv`: one
row per cell, keyed on the manifest row as it stands afterwards, under
`hd_unattested` or `flamsteed_unattested`. Today that is <!-- count:membership-manifest/membership.label-drop.hd-unattested -->1<!-- /count --> HD — HD 336196
on HIP 90265, where I/239 prints HD 336187 — and <!-- count:membership-manifest/membership.label-drop.flamsteed-unattested -->3<!-- /count --> Flamsteed numbers the
rule refuses (`1 Ara`, `11 Sgr`, `18 UMi`, each on `flamsteed-refusals.tsv`).

**An attested HD that is another HIP's leaves the row too** (`hd_other_hip`):
I/239 prints no HD for the record's own HIP, both I/239's `HD` column and
SIMBAD's identifier pull give the HD to a different HIP, and the spine record
carrying that HIP ships the HD after the label merge. The drop therefore only
ever removes a second copy of a designation another record keeps. Where the
other record ships a different HD, or I/239 prints another HD for the record's
own HIP, the two records hold a swapped or split pair, which is the close-pair
rule's question, not a drop. SIMBAD's identifier pull covers only the objects
`simbad_sptype` reached, so where it holds no object for the other HIP the HD
stays and the row says so in lineage
(`label-drop.not-taken.hd-simbad-silent`, <!-- count:membership-manifest/membership.label-drop.not-taken.hd-simbad-silent -->0<!-- /count --> today) rather than reading
SIMBAD's silence as dissent. Today <!-- count:membership-manifest/membership.label-drop.hd-other-hip -->1<!-- /count -->: HD 96600 on HIP 54335,
which I/239 and SIMBAD both give to HIP 54355.

<a id="simbad-attests-it-never-fills"></a>**SIMBAD attests a Flamsteed
cell; it never supplies one.** IV/27A's own Flamsteed column reaches 212 in
Puppis and 89 in Centaurus, so the rule's range admits numbers the IAU WGSN
designates as Gould numbers (`171 G. Pup`) and cannot tell the two apart; a
SIMBAD number agreeing with a cell the record already carries is two
witnesses, a SIMBAD number alone is one. Filling an empty cell waits on a
primary Flamsteed edition (`stellata-hooj.46.3`).

**No dropped label keys its record**, which is the same question [§ 7](/docs/catalog-driver.md#7-identity-and-ordering-rules) asks
of a dropped binding and the reason neither queue writes a SID event. A
Flamsteed number is not a designation at all, so it cannot move a key. An
HD can, so the gate states the rule rather than the coincidence: whatever keys
the row after the drop must already outrank the cell it lost. Dropping the
display HD promotes the first surviving alias into it, so the cell a record
publishes stays the one a primary attests.
