# Crossed HD numbers — which entry of a pair an HD names

The curated HD of each Tycho-2 pair whose two catalogues, IV/25 and SIMBAD's
TYC → HD pull, disagree on it, and the correction both are read through.

## Files in this area

```
scripts/catalog/classic-ids/crossed-hd/
  crossed-hd-pure.ts (+ test)     The corrections' reader, and their
                                  application to IV/25
                                  (applyTyc2HdCorrections) and to SIMBAD's
                                  pull (applySimbadTycHdCorrections). The test
                                  checks every committed row against its
                                  authority. Pure.
  tyc2-hd-corrections-source.ts   TYC2_HD_CORRECTIONS,
                                  data/classic-ids/tyc2_hd_corrections.tsv
                                  declared; ../tyc2-hd-source.ts and
                                  ../../simbad/simbad-tyc-hd-source.ts read it.
```

## Crossed HD numbers

On a Tycho-2 pair IV/25 sometimes gives each entry the other's HD: measured
2026-11-17 against SIMBAD's TYC → HD pull, 64 pairs swap mutually and 97 more
entries carry an HD SIMBAD gives elsewhere. SIMBAD can be the one crossed too.
`data/classic-ids/tyc2_hd_corrections.tsv` states the HD each settled entry
carries and the `authority` that settles it, and both catalogues read it:
`TYC2_HD` corrects IV/25 (`applyTyc2HdCorrections`), so the overlay join, the
primaries tables, the Tycho-2 request and the origin keys all read the
corrected table, and `SIMBAD_TYC_HD` corrects SIMBAD's pull
(`applySimbadTycHdCorrections`), so the pair rule's SIMBAD check does. A
catalogue that already prints the stated HD, or prints none for the entry,
stands. Each loader hard-fails where the catalogue prints several HDs for the
entry and none is the stated one, and on a set that is not a permutation of
the HDs it re-points: a correction exchanges numbers between that catalogue's
own rows and never mints or drops one. `crossed-hd-pure.test.ts` checks every
row against its authority — `simbad`: SIMBAD's pull names the HD;
`bsc5_wgsn`: the entry HIP2's position puts the pair's HIP on carries the HD
V/50 pairs with the HR the IAU WGSN gives that HIP, and its partner the
other — and that every row corrects at least one catalogue.

**Where IV/25 and SIMBAD swap a pair's two HDs, the order of witnesses
decides** ([Testing a proposed identifier rule](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it)).
Over the 16 HIP pairs whose two catalogues each give both entries one HD and
swap them, the measurement decides five: V/50's magnitude and ADS component
letter against each entry's `VT` back SIMBAD on all five and IV/25 on none.
The other eleven print one combined magnitude or differ by under ~0.15 mag,
so brightness is silent. On one of them the IAU's own record speaks: γ Ari,
where the WGSN names Mesarthim HIP 8832 / HR 546 and V/50 pairs HR 546 with
HD 11502, so SIMBAD is the crossed catalogue and the `bsc5_wgsn` rows correct
it. Checked 2026-12-13 over all sixteen, no other pair has the IAU's record
against SIMBAD; on 65 Psc, ε Ari and τ Oph IV/27A's HIP link gives the HIP the
other HD while the IAU NEC's component letters agree with SIMBAD. The other
ten keep SIMBAD's lettering by the owner's ruling of 2026-12-09; nothing
decides between the two catalogues, so their identifiers ship as they are and
each pair is an undecided row in the catalogue invariants' identifier rule
([rule 3](../../validate/invariants/README.md#3-each-identifier-names-one-component-or-is-marked-a-blend))
until a measurement settles it. I/239's HD for the HIP is no witness here ([I/239's HD for a HIP is not a fourth opinion](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)).

Six pairs today. HD 83231 / HD 83232 (`7167-1508-1` / `7167-716-1`): without
it the HIP 47108 record that HIP2's position puts on `7167-1508-1` takes over
the entry IV/25 calls HD 83232, and HD 83232 ships on no star. HD 62153 /
HD 62154 (CD-73 375, `9191-1378-2` / `9191-1378-1`): without it the HIP 36914
record on `9191-1378-2` ships HD 62154, and both stars compose the Gould
designation 15 G. Vol. γ Ari (HD 11502 / 11503), HD 48766 / 48767, π Aql
(HD 187259 / 187260) and HD 224635 / 224636: Gaia and HIP2 put each HIP on
the entry that, once corrected, carries the record's own HD. Corrected, the
pair rule's ordinary move carries the record onto that star and the label
merge gives it the entry's own HD and HR; the vacated entry is admitted as a
record of its own
([Applying the pair rule](../../membership/merge-derivation/README.md#applying-the-pair-rule)).
On γ Ari it is SIMBAD that is corrected, and the record keeps HD 11502 /
HR 546 on Mesarthim's star; HD 48766 / 48767 is among the ten nothing
decides, rule 3's undecided rows; π Aql and HD 224635 / 224636 are among the
five brightness decides. The coded rule for the whole class, which would retire this file, is `stellata-hooj.46.4`.
