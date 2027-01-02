# SIMBAD table readers, and what they adjudicate

The parsers for the two per-source SIMBAD pulls the catalogue build joins on,
and the identifier rule the TYC → HD witness settles. What the tables ARE, how
they were pulled and what they cover is `data/simbad/README.md`; this folder
owns how they are read and what a consumer may conclude from them.

## Files in this area

```
scripts/catalog/simbad/
  simbad-namespace-ladder-pure.ts The namespace ladder both pulls index and
    (+ test)                      join through: SIMBAD_NAMESPACE_VALUES (the
                                  walk order), indexSimbadRow,
                                  walkSimbadNamespaces, and the GJ and HIP
                                  key folds. Pure
                                  (../spectral/README.md#the-ladder-is-ordered-by-what-an-identifier-names).
  simbad-values-source.ts         SIMBAD_VALUES, the pull declared
                                  (../../util/sources/).
  simbad-values-parse.ts          data/simbad/simbad_values.tsv indexed by
    (+ test)                      every namespace the pull keyed on. Bottom
                                  tier of the rv, direction/PM and distance
                                  cascades alike.
  simbad-tyc-hd-source.ts         SIMBAD_TYC_HD, declared, with
                                  ../classic-ids/'s Tycho-2 HD corrections
                                  applied (../classic-ids/crossed-hd/README.md#crossed-hd-numbers).
                                  build:membership reads it for the pair
                                  rule's check; the adjudication test reads
                                  it too.
  simbad-tyc-hd-parse.ts          data/simbad/simbad_tyc_hd.tsv on the full
    (+ test)                      TYC, plus `hdNumbers` — the component letter
                                  dropped, for the integer comparison against
                                  IV/25. The test carries the adjudication
                                  below, pinned over the committed tables.
  close-pair-hd-pure.ts (+ test)  closePairHdVerdict, the four-witness rule
                                  below as one function: the label merge
                                  (../classic-ids/label-merge/README.md#the-close-pair-rule),
                                  and the adjudication test call it;
                                  iv25HdSets, IV/25's HD set per Tycho entry,
                                  which ../primaries/link-tables-pure.ts reads too.
                                  Pure.
  simbad-idents-source.ts         SIMBAD_IDENTS, data/simbad/simbad_idents.tsv
  simbad-idents-parse.ts          declared and read as one object per row; which of
                                  its numbered idents are Flamsteed numbers is
                                  ../flamsteed/'s rule.
```

## What the TYC → HD pull adjudicates

Held against the manifest's shipped `hd` and IV/25's HD for the row's own TYC,
over the 331,777 manifest rows carrying both a TYC and an HD that this file
answers for, both IV/25 and this pull read through their curated corrections
([Crossed HD numbers](../classic-ids/crossed-hd/README.md#crossed-hd-numbers)) — the two classes, and only the first is reachable without them:

- **SIMBAD shares no HD with IV/25 on the row's own TYC — 200 rows.** IV/25 is
  internally consistent on every one (`n_hd=1 n_tyc=1`, and its HD→TYC
  direction agrees with its TYC→HD one), so **no committed table could detect
  this class**. It splits two ways, and the split is the load-bearing part:
  - **195** where the manifest faithfully carries IV/25's HD and SIMBAD
    rejects both. Many are mutual swaps between a pair's two entries, and the
    set is full of named stars: τ Oph and ξ Sco (both entries of each),
    20 Lyn, 8 Lac, 65 Psc, ε Ari.
  - **5 where SIMBAD backs the manifest's shipped HD against IV/25** —
    HD 17479A, HD 18281 and HD 18282 (a mutual swap), HD 213973B,
    HD 224646B. A rule keyed
    on the row's own TYC in IV/25 would corrupt every one, which is why the
    second witness is a prerequisite rather than a refinement.

  **Compare against IV/25's HD SET for the TYC, never one row of it.** An
  entry IV/25 marks `n_hd=2` occupies **two rows**, one per HD — 197 TYCs do —
  so a single-valued lookup keeps one and reads SIMBAD's agreement with the
  other as a disagreement. Measured when the class held 220, a single-valued
  lookup read 227: all 7 of the surplus are rows where SIMBAD names
  an HD IV/25 does publish for the entry, on the row the lookup dropped. β Lyr
  is the shape — IV/25 gives TYC 2642-2929-1 both 174638 and 174639, SIMBAD
  says 174638, the manifest ships 174638, and nothing disagrees with anything.
- **SIMBAD and IV/25 agree and the manifest ships a different HD — 1 row.**
  Both TYC witnesses against the shipped cell: HD 72737.

  **Two witnesses agreeing about a TYC is not two witnesses agreeing about the
  RECORD**, and this section read this class as manifest errors "with no
  remaining doubt" before that was measured. A fourth witness splits them and
  backs the shipped cell on most: [Which witness decides a close pair's HD](#which-witness-decides-a-close-pairs-hd)
  partitions them and carries what is left of the move set.

  **Two things keep the class this small.** A record the label merge moves
  ships the HD both TYC witnesses name. And a HIP sits on its own Tycho-2 entry
  and is seeded with that entry's HD
  ([The HD of a seed](../membership/seeding/README.md#the-hd-of-a-seed)).

Three more pairs SIMBAD vindicated — HD 48766 / 48767, π Aql
and HD 224635 / 224636 — left the class once IV/25's swapped numbers were
corrected to SIMBAD's lettering, and γ Ari left it the other way, its pull
corrected to IV/25's on V/50 and the IAU WGSN's authority
([Crossed HD numbers](../classic-ids/crossed-hd/README.md#crossed-hd-numbers)),
π Aql and TYC 2772-917-1 among them: the two dissents `stellata-3bsf.50`
measured live, which is what said the file agrees with the hand measurement
that motivated it.

Every count in this section is pinned against the committed tables by
`simbad-tyc-hd-parse.test.ts`'s *adjudication over the committed tables*, so a
re-pull that moves one fails the suite rather than ageing this prose.

A consumer therefore has four verdicts to handle, not two — agrees, dissents,
silent, and never asked, which the index's type holds it to (`SimbadTycHdAnswer`).
Silent is the rows SIMBAD gives no HD for ([Which
witness decides a close pair's HD](#which-witness-decides-a-close-pairs-hd), Silence is silence).

**`build:membership` reads it twice.** A seed's HD is the one IV/25 or this pull
names for its entry, and an HD both give another entry is no HD of this one
([The HD of a seed](../membership/seeding/README.md#the-hd-of-a-seed)); and the
label merge applies the next section's rule
([The close-pair rule](../classic-ids/label-merge/README.md#the-close-pair-rule)).

## Which witness decides a close pair's HD

Some records display a neighbour's HD number, and the shape is always the
same: Gaia fits ONE source across a pair Tycho-2 resolves into two entries, so
the row's TYC cell and its HD cell can end up naming different components. The
question a rule has to answer is **which cell is the crossed one**, and the
answer is not the one two TYC witnesses give.

**A record's identity is its Gaia binding.** The `gaia_source_id` is what the
manifest justified and what `readStars` builds the record from
([The identifier columns are read, never re-derived](../membership/README.md#the-identifier-columns-are-read-never-re-derived)),
so the star the record IS is the star SIMBAD's object for that
source is. A TYC cell is a designation the row carries, and on a resolved pair
it can be the sibling's — that is the crossed-cell case, and it cannot move
an HD on its own however many printed indexes agree with it.

So the rule takes **four witnesses**, and only moves a cell where they all
name the record's own component (`closePairHdVerdict`; two objects are the
same component when their SIMBAD oids are equal):

```
IV/25 for the row's own TYC, read as a SET  ┐
SIMBAD's HD for that same TYC               ┤ agree on an HD the row does not ship
SIMBAD's object for that TYC                ┤ names the same component as
SIMBAD's object for the record's SOURCE     ┘ the record's own binding
```

### The verdicts

`ClosePairVerdict`, of a record with a TYC and the HD it would ship:

- `unanswered` — IV/25 or SIMBAD gives its entry no HD, so there is nothing to
  hold the cell to.
- `unasked` — IV/25 prints another HD for the entry, and SIMBAD was never asked
  about it.
- `split` — the two share no HD.
- `uncontested` — they share one, and either names the HD the record ships.
- The rest are contested, and SIMBAD's object for the record's source settles
  them: `move`, with the HD; `ambiguous`, where the two share several; `refuse`,
  where the TYC cell is the crossed one; `source-silent`, where there is none.

### The measured split

Measured over the manifest, 2026-09-09. 23 rows have both TYC witnesses
against the shipped HD ([The TYC → HD pull](/data/simbad/README.md#the-tyc--hd-pull)); the
fourth witness splits them:

| Verdict | Rows | What it is |
|---|---|---|
| move | 9 | the record's source and its TYC are the same component, and the shipped HD is the neighbour's — α Psc A, f Eri A, ζ¹ Cnc A, δ Ser A, κ¹ CrA, κ² CrA, 12 Aqr A, ζ² Aqr, HD 330123 |
| refuse | 12 | the record's source is the OTHER component, so the TYC cell is the crossed one and the HD stands |
| silent | 2 | no SIMBAD object for the record's source (TYC 8568-3121-1, 2604-1777-1) |

Over today's manifest the split is move 1 / refuse 0 / silent 0, the one being
the move `classic_id_overrides.tsv` holds, HIP 41861. A refused
row's TYC cell is the crossed one, and the pair rule moves all twelve records
onto their own entry: eleven on the source Gaia cross-matches, the twelfth,
HD 197312 (HIP 102206), on HIP2's position, Gaia naming no source for it.

**HD and HR move together or not at all.** V/50 pairs an HR with an HD, so
moving one while the other stays composes a pair no catalogue publishes: every
row in that move set carries both (α Psc A's HR 595 → 596, and so on), and
HD 330123 carries neither.

**ε Bootis is the case the rule exists for, and it lands in `refuse`.** Its
record holds HIP 72105 and TYC 2019-1250-1; IV/25, SIMBAD-by-TYC and I/239 all
call that Tycho entry HD 129988 (ε Boo B), and a rule keyed on the TYC would
hand Izar its companion's number. SIMBAD's object for the record's own source
is `* eps Boo` — Izar — so the shipped HD 129989 is right and the TYC cell is
the crossed one, and the pair rule now moves the record onto Izar's own entry,
TYC 2019-1251-1. **`kappa` Pup, ζ Boo and 32 Eri were refused on the same
evidence**, which is why `stellata-3bsf.50`'s first rule — prefer the own-TYC
HD — was reverted after reaching them.

**I/239's HD for a HIP is not a fourth opinion.** Hipparcos resolved a close
pair as ONE star ([The record-side join](../naming/README.md#the-record-side-join)), so its HD is
whichever component the blended entry printed; it backs the shipped cell on 18
of the 23 and agrees with the TYC on 5, and neither reading is component
evidence.

**Silence is silence.** 21,600 manifest rows carrying both a TYC and an HD get
no answer from the pull at all, f Pup among them, and a rule must leave a row
whose source has no object alone rather than treat absence as agreement. The
two of these 23 that were silent (TYC 8568-3121-1 / HD 72737, 2604-1777-1 /
HD 157778) bound no source then; each now binds one SIMBAD names under the
row's own TYC, so both are moves: ρ Her A's applied, HIP 41861's held.

The partition is pinned in `simbad-tyc-hd-parse.test.ts`'s *the four-witness
split, over the committed tables, so a re-pull that moves a row fails the suite
rather than ageing this section.

**A moved record leaves that partition**, since it ships the HD both TYC
witnesses name. So the same test checks each record the label merge moves
(`label_flips.tsv`) on the manifest: the HD uncontested, the HR the one V/50
pairs with it. It holds any move left over to exactly the ones
`classic_id_overrides.tsv` holds. What a move costs the search index is
[What a freed number costs](../classic-ids/label-merge/README.md#what-a-freed-number-costs).
