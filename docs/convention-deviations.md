# Deviations from convention

Where Stellata knowingly shows something other than what most references show,
and why. Each section is one decision: a reader who finds us disagreeing with
SIMBAD, Wikipedia or an atlas should find the reason here.

**What belongs here.** A choice a visitor can see, where common usage or a
naming authority says otherwise and the evidence sided with us. A source's
plain misprint stays in the corrections file beside its data, and a choice
between sources nobody would notice stays in the folder that makes it.

**What a section holds**, in this order: the convention · what we do instead ·
why · what a visitor will notice, by star or object · how the common version
came about, with inference marked as such · what would change our mind. It
states the decision and its evidence; the rule that applies it is its folder's
README, linked once.

## Flamsteed numbers name the star Flamsteed catalogued

Decided 2027-01-01.

**The convention.** Star names and designations follow the IAU, whose WGSN
lists are our naming authority
([§ 2](star-naming.md#2-authority--one-source-approves-names-everything-else-compiles-them)).
Where it lists no Flamsteed number, references follow whichever catalogue they
copied. No authority rules on the numbers that have drifted.

**What we do.** A Flamsteed number belongs to the star he catalogued, as
[Wagman 1987](/data/papers/index.md#wagman1987) accounts for the 2,935 stars of
his 1725 catalogue. That account comes before the IAU list, IV/27A and SIMBAD,
and a number past the count he gave a constellation is not his, whoever prints
it. The rule: [`scripts/catalog/flamsteed/`](/scripts/catalog/flamsteed/README.md).

**Why.** The number has no meaning apart from his catalogue: `47 Oph` is the 47th
star of his Ophiuchus. Nobody reassigned the ones that moved. They are copying
errors, and a catalogue whose purpose is to say which star is which should not
repeat them.

### What a visitor will notice

| Number | We show it on | Often shown on | What the paper says |
|---|---|---|---|
| 47 Oph | HIP 85397 (HR 6496, HD 157968) | HIP 85365 (HR 6493, HD 157950): Wikipedia, SIMBAD, IV/27A | p. 219: "In Serpens, HR 6496 … *Sky atlas* erroneously assigns 47 Oph to HR 6493." The IAU list agrees |
| 38 Oph | HIP 84605 (HD 156252), which is also 31 Sco | U Oph (HIP 84500, HR 6414): IV/27A | p. 219: the first Bright Star Catalogue gave it to U Oph, "which was repeated in later editions", until the fourth corrected it |
| 18 UMi | HIP 76695 (HD 141652) | HIP 78661 (HD 145622): IV/27A | p. 223 lists it as HD 141652. SIMBAD agrees |
| 30 Sco | HIP 84478 (HD 156026), 36 Oph's wide companion | 36 Oph C: the IAU list | p. 221 lists 30 Sco as HD 156026, in Ophiuchus. 36 Oph is the close pair 12′ away, HIP 84405 |
| 1 Sgr · 11 Sgr | HIP 89153 (HR 6801) · HIP 88943 (HD 165921) | 11 Sgr on HIP 89153: IV/27A | p. 221: later astronomers "have somehow confused 1 Sgr with 11 Sgr", *Sky Atlas* among them, after two errors in Flamsteed's own reduction. The IAU list has 1 Sgr right |

HIP 85365 carries no Flamsteed number, and a search for `47 Oph` finds HIP 85397
alone.

Some printed numbers go unshown because they are past his count for the
constellation: 47 Tuc, 68 Cas, 212 Pup, 33 Vel and 70 Sgr from the IAU list, and
145 CMa, 256 Cru and others from IV/27A. 74 Cnc (IV/27A, SIMBAD) goes unshown
because the paper finds no star where he put it. Flamsteed observed from Greenwich and
numbered no star at all in Tucana or Vela.

### How 47 Oph came to sit on the wrong star

- **1725.** Flamsteed numbers his stars constellation by constellation, in order of
  right ascension. His 47 Oph is HR 6496.
- **1930.** The IAU fixes the constellation boundaries and HR 6496 falls in Serpens.
  Numbers left outside their constellation this way "have been dropped in order to
  avoid confusion" (p. 209).
- **The gap.** The Bright Star Catalogue's fifth edition
  ([Hoffleit 1991](/data/papers/index.md#hoffleit1991)) lists 44, 45, 49 and 51 Oph,
  and prints 47 on neither star.
- **1981.** *Sky Atlas 2000.0* prints 47 Oph on HR 6493. It is the one source the
  paper names for the error.
- **Since.** IV/27A ([Kostjuk 2002](/data/papers/index.md#kostjuk2002)) and SIMBAD
  carry the same assignment.

**Inferred, not documented:** that the later catalogues took it from *Sky Atlas*,
directly or through each other; and why HR 6493 was picked. It is the brighter star
(V 4.5 against 6.2), lies inside the modern Ophiuchus, and has nearly the same right
ascension, so it fits the gap in the sequence. The two are 7.4° apart. Wikipedia's
article on 47 Ophiuchi (read 2027-01-01) describes a transfer, citing the Bright
Star Catalogue for HR 6493; the fifth edition's name column does not print it.

### Where we depart from the paper itself

- **9 Lyn** is HIP 31526 (HD 46318). The paper prints HD 43618, two digits
  transposed: that star is at declination −65.5°, never above Greenwich's horizon,
  and the paper's magnitude, 6.5, is HD 46318's 6.56.
- **20 Lyn** is both stars of a 15″ pair, HIP 35731 and HIP 35726. The paper gives one
  HD number, 57066, with magnitude 6.86, which is the two stars' combined light (7.49
  and 7.72).

### What would change our mind

Flamsteed's own position for a star, from the 1725 catalogue or Baily's 1835
edition, pointing at another one. We have read neither; the identifications rest on
the paper's account of them.
