# Crossed HD numbers — which entry of a pair an HD names

The curated HD of each Tycho-2 pair whose two catalogues, IV/25 and SIMBAD's
TYC → HD pull, disagree on it, or whose one HD IV/25 prints on the wrong star,
and the correction both are read through.

## Files in this area

```
scripts/catalog/classic-ids/crossed-hd/
  crossed-hd-pure.ts (+ test)     The corrections' reader, and their
                                  application to IV/25
                                  (applyTyc2HdCorrections) and to SIMBAD's
                                  pull (applySimbadTycHdCorrections). The test
                                  checks every committed row against its
                                  authority. Pure.
  printed-fit-pure.ts (+ test)    printedMisfit: whether a printed value fits
                                  one entry of a pair over the other, with its
                                  margins; the test of the re-keyed rows here
                                  and of the moves in
                                  data/membership/cell-dispositions.tsv. Pure.
  hd-catalogue-cell-pure.ts       checkHdCell: whether the `printed`
    (+ test)                      value of an hd_magnitude, hd_combined_light
                                  or hd_spectral_type row is the cell
                                  HENRY_DRAPER holds for the number
                                  (../../henry-draper/README.md). The rows here
                                  and the moves in cell-dispositions.tsv are
                                  held to it by their suites. A computed
                                  magnitude is told from a measured one, and a
                                  combined one settles no hd_magnitude. Pure.
  tyc2-hd-corrections-source.ts   TYC2_HD_CORRECTIONS,
                                  data/classic-ids/tyc2_hd_corrections.tsv
                                  declared, keyed on the TYC; ../tyc2-hd-source.ts and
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
own rows and never mints or drops one. That is one of a row's three operations,
which the parser decides (`op`), refusing an authority the operation does not
take: `exchange`; `rekey`, a row with `printed_on`
([A number on the wrong entry](#a-number-on-the-wrong-entry)); and `add`, an
`hd_extension` row without one: it gives IV/25 an entry and an HD that IV/25 prints nowhere, and the
loader fails where it prints either. Such a row says so (`statedBy`), so its
lineage key, its origin key and the manifest's `routes` name the corrections
file (`tyc2-hd-corrections:<tyc>`, `hd:hd_extension`), and the IV/25 counts
leave it out. `crossed-hd-pure.test.ts` checks every
row against its authority — `hd_magnitude`, `v50_colour` and
`hd_spectral_type`: the values the HD catalogue or V/50 prints for the pair's
two numbers (`printed`) order the entries as Tycho-2's `VT` or `BT − VT` does,
by at least the test's margin; `simbad`: SIMBAD's pull names the HD;
`bsc5_wgsn`: the entry HIP2's position puts the pair's HIP on carries the HD
V/50 pairs with the HR the IAU WGSN gives that HIP, and its partner the
other; `hd_extension`: the entry's own Tycho-2 motion carries it onto the position
and epoch the HD extension charts print — and that every row corrects at least one catalogue.

**Where IV/25 and SIMBAD swap a pair's two HDs, the order of witnesses
decides** ([Which witness decides an identifier's star](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it)).
Over the 16 HIP pairs whose two catalogues each give both entries one HD and
swap them, a measurement decides nine, each for SIMBAD. It compares what the
issuing catalogue records of a number with the entries' Tycho-2 `VT` and
`BT − VT`: the HD catalogue's own magnitude or V/50's, V/50's ADS component
letter on the brighter entry, V/50's B−V (55 Eri), or the HD catalogue's
spectral type (HD 166479 / 166480, HD 82072 / 82073). **Seven of the nine are
corrected here; HIP 13914 (ε Ari) and HIP 88404 (τ Oph) still ship IV/25's
crossed numbers** (`stellata-hooj.46.4.1`). On one more the IAU's own record
speaks: γ Ari, where the WGSN names Mesarthim HIP 8832 / HR 546 and V/50 pairs
HR 546 with HD 11502, so SIMBAD is the crossed catalogue and the `bsc5_wgsn`
rows correct it. The other six:

| HIP | Evidence | Ships |
|---|---|---|
| 32609, 33513, 36914 | none that separates the stars | 32609 and 36914 SIMBAD's numbers, by a row here; 33513 IV/25's |
| 88726 | V/50's component letters and the WDS position angle, for SIMBAD; the stars are 0.03 mag apart | IV/25's |
| 3885 (65 Psc) | the same two, for IV/25; the stars are 0.01 mag apart | IV/25's |
| 47108 | the HD catalogue's types, for IV/25: HD 83231 is A3 and HD 83232 G, on entries 0.205 and 0.820 in `BT − VT` | SIMBAD's, by a row here; `stellata-hooj.46.4.3` |

None of the six rests on a decision, so each is an undecided row in the
catalogue invariants' identifier rule
([rule 3](../../validate/invariants/README.md#3-each-identifier-names-one-component-or-is-marked-a-blend))
until one is taken. I/239's HD for the HIP is no witness here ([I/239's HD for a HIP is not a fourth opinion](../../simbad/README.md#which-witness-decides-a-close-pairs-hd)).

**How far each witness holds**, measured 2026-12-30 on the pairs where IV/25
and SIMBAD agree on both numbers: the HD catalogue's own magnitudes order the
entries as `VT` does on 88 of 89 at 0.15 mag or more apart; its spectral types
order them as `BT − VT` does on 57 of 64 at 0.25 mag of colour or more; V/50's
component letters match the WDS position angle on 37 of 38. The component
letter in the HD catalogue's DM column is no witness: `A` is the brighter
entry on 142 of 163 pairs 0.3 mag or more apart, and on τ Oph it is the
fainter.

HD 336196 is the one row that adds an entry: Ross 709 (HIP 90265), whose proper
motion carries it past both positions the charts list for the number, and for
which I/239 prints a star 12′ away.

Twelve pairs today. HD 83231 / HD 83232 (`7167-1508-1` / `7167-716-1`): without
it the HIP 47108 record that HIP2's position puts on `7167-1508-1` takes over
the entry IV/25 calls HD 83232, and HD 83232 ships on no star. HD 62153 /
HD 62154 (CD-73 375, `9191-1378-2` / `9191-1378-1`): without it the HIP 36914
record on `9191-1378-2` ships HD 62154, and both stars compose the Gould
designation 15 G. Vol. γ Ari (HD 11502 / 11503), HD 48766 / 48767, π Aql
(HD 187259 / 187260) and HD 224635 / 224636: Gaia and HIP2 put each HIP on
the entry that, once corrected, carries the record's own HD. Corrected, each HIP
ships its entry's own HD and HR, and the pair's other entry is admitted as a
record of its own
([Placing a HIP](../../membership/seeding/README.md#placing-a-hip)).
On γ Ari it is SIMBAD that is corrected, and the record keeps HD 11502 /
HR 546 on Mesarthim's star; HD 48766 / 48767 (HIP 32609) is among the
six undecided; π Aql and HD 224635 / 224636 are among the nine a measurement does.
The other six pairs are μ Cyg, 55 Eri, ε² Lyr, HD 166479 / 166480,
HD 82072 / 82073 and HD 4082 / 4083, the last on two HIPs of its own: each
record keeps its entry and takes the entry's own HD and HR. The coded rule for the whole class, which would retire this file, is `stellata-hooj.46.4`.

## A number on the wrong entry

Where a pair of HIPs shares one HD, IV/25 can print it on the star the HD
catalogue did not record. The other entry has no IV/25 row, so there is nothing
to exchange: the row's `printed_on` names the entry IV/25 prints the number on,
and `TYC2_HD` reads that IV/25 row on `tyc` instead (`statedBy: 'hd_rekeyed'`,
keyed on the corrections file like an added row). `printed_on` then carries no
HD, so nothing derives the number on it. The loader fails unless IV/25 prints
that one number, on that one entry, for the pair. SIMBAD's pull is read as it
stands: it names each of these numbers on `tyc`, and on some pairs its lettered
form on the companion too.

Sixteen numbers today, one per pair, each checked against the value its
authority names:

- `hd_magnitude` (10): `tyc` is the brighter entry, by at least the pair test's
  margin, and the nearer to the printed V. HD 93796's V is one the catalogue
  computed from its photographic magnitude and type, not a measured one.
- `hd_spectral_type` (2): HD 9918 is A0 and goes to the bluer entry; HD 153432
  is Nb, a carbon star, and goes to the redder, T Ara.
- `hd_combined_light` (2): HD 82285 and HD 82159, whose printed V is nearer the
  pair's combined light than either star's. The number is the pair's
  ([a blend keeps its number](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it))
  and stays on the entry SIMBAD letters WDS A.
- `hd_extension` (1): HD 318327's charts put it on HIP 86961's entry.
- `v70a_position` (1): V/70A prints HD 66020 for Gl 296, whose own position and
  motion fall on `7663-2861-1`; IV/25 prints it on a star of VT 12.75, 126″ north.

**The HD is on the brighter star.** Over the 569 Tycho-2 pairs 8–50″ apart, both
entries brighter than VT 10.5 and at least 0.15 mag apart, that carry one HD on
which IV/25 and SIMBAD agree, it is on the brighter entry in 559 (measured
2026-12-30). The HD catalogue's type alone picks the right entry on 208 of 285
at 0.25 mag of colour, so it decides only where one star cannot be of the type
printed.

The pairs where the number is on the wrong record instead, IV/25 being right,
are dispositions
([Disposing a queued cell](../../membership/merge-derivation/README.md#disposing-a-queued-cell)).
