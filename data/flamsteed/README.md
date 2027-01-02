# Flamsteed's own catalogue

What Flamsteed numbered in 1725, as [Wagman 1987](/data/papers/index.md#wagman1987)
accounts for it: how many stars in each constellation, and which star each
number names where the Bright Star Catalogue prints none. The rule that reads
it is [`scripts/catalog/flamsteed/`](/scripts/catalog/flamsteed/README.md#the-rule);
why it outranks the IAU list is
[Flamsteed numbers](/docs/convention-deviations.md#flamsteed-numbers-name-the-star-flamsteed-catalogued).

## Files in this area

```
data/flamsteed/
  wagman1987_stars.tsv         One row per number the paper lists, as it prints
                               it: con, number, object, hr, hd, v, second_of,
                               page. 458 rows.
  wagman1987_counts.tsv        con, stars, basis. 55 rows.
  wagman1987_corrections.tsv   HD cells of the stars table other evidence
                               refutes, set right as it is read, by the
                               discipline at
                               /scripts/util/tsv/README.md#cell-corrections.
```

## Provenance

The identifications and counts on pp. 212–223 of the paper, transcribed by hand
from its page images (2027-01-01) and read twice. The paper lists the numbers
the Bright Star Catalogue's fourth edition lacks; its other numbers are that
catalogue's and need no row. The paper itself is never committed.
Terms: the publisher's copyright, no open licence
([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).

`scripts/catalog/flamsteed/wagman-pure.test.ts` holds the transcription to the
totals the paper states — 2,935 stars, 22 duplicates, 83 that cannot be located
and Uranus — and to its magnitudes: each star's printed V against Hipparcos's,
which a misread HD digit would break.

**Four stars miss Hipparcos's V by more than 0.6, and each is the right star.**
SIMBAD gives each the same number, and the General Catalogue number the paper
prints beside the HD falls where the star's right ascension puts it.

| Number | Paper V | Hipparcos V | |
|---|---|---|---|
| 2 Equ | 7.4 | 6.72 | a 2.9″ pair: 6.72 is both stars' light, 7.4 about one's |
| 81 Vir | 7.9 | 7.05 | a 2.7″ pair, likewise |
| 14 Aqr | 7.6 | 6.45 | the variable IW Aqr, a red star (B−V 1.6) |
| 3 Lib | 8.09 | 7.18 | unexplained: one star in Hipparcos |

## Reading the stars table

- **`object`** — `star`, or what else the number names: `nebula` (33 And, M 31),
  `planet` (34 Tau, Uranus), `nova` (11 Vul, CK Vul, which Flamsteed listed from
  Hevelius and never saw), or `none` where the paper says "non-existent". The 83
  are the `none` rows and the nova.
- **`hr`** or **`hd`** — whichever the paper names the star by; both stars of a
  pair where it prints `HR 4443/4` and `HR 5977/8`.
- **`second_of`** — Flamsteed catalogued 22 stars twice. The row is the number
  the star does not go by, and this is the one it does: 40 And is 69 Psc. Each
  pair goes by the number the Bright Star Catalogue prints, save 38 Oph and
  31 Sco, which it lacks: that star lies in Ophiuchus.

## The counts

The paper states 52 of the 55. Centaurus, Corona Borealis and Delphinus have no
section in it, and are `remainder`: the 44 stars left of the 2,935, split as the
IAU list and IV/27A number them without a gap, 5, 21 and 18. A constellation
with no row is one he numbered no star in.
