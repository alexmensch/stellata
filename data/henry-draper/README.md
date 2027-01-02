# Henry Draper catalogue and its first extension

What the catalogue that issued an HD number prints for it: a magnitude, a
spectral type and a place. Where two stars of a close pair contend for a
number, this is the record the number was given on.

```
henry_draper.tsv   ~14 MB, LFS. 272,150 rows, one per HD number from 1 to
                   272150, sorted by it. VizieR III/135A/catalog, whole.
```

A number above 272150 belongs to the later extension charts, a different
catalogue, and is not in this table.

## Columns

| Column | Holds |
|---|---|
| `hd` | the number |
| `dm` | Durchmusterung number: `BD`, `CD`, `CP` or `AG`, then zone and number in fixed columns. A lower-case last letter is a BD supplement star; an upper-case one a component. Blank on 18,881 rows |
| `ra_b1900_deg`, `de_b1900_deg` | equinox and epoch 1900, in degrees. Printed to 0.1 minute of RA and 1′ of Dec, so a place is good to ±45″ of RA (at the equator) and ±30″ of Dec at best |
| `ptm`, `ptg` | photovisual and photographic magnitude, or a code ([What a magnitude cell holds](#what-a-magnitude-cell-holds)) |
| `q_ptm`, `q_ptg` | `0` measured, `1` computed from the other magnitude and the type, blank where the table does not say |
| `n_ptm`, `n_ptg` | `C`: a combined value, of this entry and a neighbour's (796 and 802 magnitudes, and two codes of each column). The ReadMe says so of `ptg` only, and of `ptm` that it is combined "with Ptg"; all 798 flagged `ptm` cells sit beside another flagged entry and 788 share its value, so both are read as the pair's |
| `sp` | spectral type, in the catalogue's own classes (`Ma`, `Nb`, `Pec`); blank on 4 rows |
| `intensity` | photographic intensity of the spectrum, 1 to 10; blank on 52,891 rows. As published: `14` once, `B` twice, `0` once (HD 59026), and a leading zero on 14 |
| `remark` | `D` entry deleted (13 rows), `E` image at the plate's edge, `G` place taken from AGK1, `M` multiple images used, `R` a remark is printed in the volumes, `*` the type is a cluster's, a nebula's or a nebulous star's |

## What a magnitude cell holds

**20, 30, 40 and 50 are not magnitudes.** They stand for words the catalogue
prints in the magnitude's place:

| Cell | Printed | `ptm` rows | `ptg` rows |
|---|---|---|---|
| `20.0` | Neb., a nebula | 107 | 116 |
| `30.0` | var., a variable star | 927 | 955 |
| `40.0` | Nov., a nova | 21 | 21 |
| `50.0` | Cl., a cluster | 57 | 56 |
| blank | nothing | 38,921 | 1,365 |
| `0.0`, its `q_` cell blank | nothing | 0 | 9,200 |

**The 9,200 zeros are missing values**: every number from HD 231301 to 240500,
where VizieR serves `0.00` in place of the blank its ReadMe gives a value the
catalogue does not print.

η Carinae (HD 93308) and T Arae (HD 153432) are `30.0`, so neither number's
star can be told by its magnitude. `HENRY_DRAPER` reads each as its word
([Reading a row](/scripts/catalog/henry-draper/README.md#reading-a-row)).

**A computed magnitude is no second measurement.** 24,257 `ptm` and 111,125
`ptg` cells are computed from the row's other magnitude and its type.

## The edition

The table is the Astronomical Data Center's machine-readable edition of 1989
with CDS's corrections to 1996, not the printed volumes: errors found since
printing are corrected in it. The ReadMe lists CDS's own changes by number.
HD 194648 is HD 194629 entered twice, and carries `D`.

## Provenance

- **Citation**: [Cannon 1918](/data/papers/index.md#cannon1918).
- **VizieR**: `III/135A/catalog`, over `scripts/refresh/pull/tap/tap-pure.ts`'s
  `VIZIER`: CDS, or a mirror of it when CDS is unreachable. The stamp
  (`data/stamps/refresh-henry-draper.json`, `answeredBy`) names which
  answered.
- **Retrieved**: 2027-01-02.
- **Licence**: none stated by its origin. The ReadMe names no licence or
  copyright; CDS's rule is all there is: free to use in a scientific context,
  citing the authors
  ([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).

## Consumed by

`scripts/catalog/henry-draper/henry-draper-source.ts`, read by `build:errata` and the suites that
check the values `data/classic-ids/tyc2_hd_corrections.tsv` and
`data/membership/cell-dispositions.tsv` quote from the catalogue
([`scripts/catalog/henry-draper/`](/scripts/catalog/henry-draper/README.md)).

## Refresh

`pnpm run refresh:henry-draper` → `scripts/refresh/vizier/refresh-henry-draper.ts`
([Whole-table VizieR pulls](/scripts/refresh/vizier/README.md)).
