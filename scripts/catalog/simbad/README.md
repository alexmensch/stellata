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
                                  applied (../classic-ids/README.md#crossed-hd-numbers).
                                  build:membership reads it for the pair
                                  rule's check; the adjudication test reads
                                  it too.
  simbad-tyc-hd-parse.ts          data/simbad/simbad_tyc_hd.tsv on the full
    (+ test)                      TYC, plus `hdNumbers` — the component letter
                                  dropped, for the integer comparison against
                                  IV/25. The test carries the adjudication
                                  below, pinned over the committed tables.
  close-pair-hd-pure.ts (+ test)  closePairHdVerdict, the four-witness rule
                                  below as one function: the adjudication
                                  test and build:membership's divergence
                                  ledger both call it
                                  (../membership/merge-derivation/README.md#settling-a-differs-cell);
                                  iv25HdSets, IV/25's HD set per Tycho entry,
                                  which the spine's link tables read too.
                                  Pure.
  simbad-idents-source.ts         SIMBAD_IDENTS, data/simbad/simbad_idents.tsv
  simbad-idents-parse.ts          declared and read as one object per row.
  simbad-flamsteed-pure.ts        The Flamsteed rule below: which `* NN Con`
    (+ test)                      idents count, indexed by HIP and HD, and the
                                  refused ones with their evidence. Pure.
  flamsteed-refusals-pure.ts      The refused numbers on catalogue stars as
                                  ledger rows. Pure; tested through
                                  ../membership/membership-manifest-pure.test.ts.
```

## Which SIMBAD numbers are Flamsteed numbers

SIMBAD writes every numbered designation as `* NN Con` and does not say which
catalogue the number is from, so the ident alone cannot attest a Flamsteed
cell. SIMBAD carries `* NN Con` idents in constellations where IV/27A
publishes no Flamsteed number at all (Ara, Cir, Gru, Hor, Mus, Sct, Tuc) and
past IV/27A's highest number in others (Car, Vel, Lup, Cen).

**The rule: a number counts where it lies within IV/27A's Flamsteed range for
its constellation and IV/27A gives it to no other star.** IV/27A
([Kostjuk 2002](/data/papers/index.md#kostjuk2002)) is the whole Bayer- and
Flamsteed-bearing cross index, so its highest number per constellation bounds
what a Flamsteed number there can be; a number IV/27A gives to a different
star — by HD and HIP both — is that star's. `classifySimbadFlamsteed` applies
it to every object; the accepted numbers index by the object's HIP and HD.

A star SIMBAD numbers in two neighbouring constellations (β Tau carries both
`112 Tau` and `23 Aur`) keeps the number IV/27A publishes:
IV/27A gives one per star, and the number a record already carries is never
replaced.

**The rule errs both ways, so an accepted number only attests a cell a record
already carries.** It refuses some numbers SIMBAD gives a star as its own —
`51 Lib` on ξ Sco lies past IV/27A's highest Lib number, 50 — and it admits
some that another authority names differently: IV/27A's own Flamsteed column
reaches 212 in Puppis, 89 in Centaurus and two numbers in Dorado, so SIMBAD's
`171 Pup` on HIP 37853 passes where the IAU WGSN designates the star
`171 G. Pup`, a Gould number. Both wait for a primary edition of the catalogue
(`stellata-hooj.46.3`); `build:membership` never fills an empty cell from
SIMBAD ([SIMBAD attests a Flamsteed cell](../membership/label-attestation/README.md#simbad-attests-it-never-fills)).

## The refused numbers

`data/membership/flamsteed-refusals.tsv` is every number the rule refuses on
an object whose HIP or HD names a catalogue record: the object, its keys, the
designation, the reason (`beyond_iv27a_range`, `iv27a_names_another_star`) and
IV/27A's evidence. `build:membership` writes it on every run, over the
manifest's own HIP and HD keys, so a re-pull or an IV/27A change that moves a
row shows in CI's regenerate-and-diff; its codec is
`../membership/flamsteed-refusals-tsv.ts`.
<!-- count:membership-manifest/flamsteedRefusals -->37<!-- /count --> rows (`flamsteedRefusals`).

## What the TYC → HD pull adjudicates

Held against the manifest's shipped `hd` and IV/25's HD for the row's own TYC,
over the 331,769 manifest rows carrying both a TYC and an HD that this file
answers for, both IV/25 and this pull read through their curated corrections
([Crossed HD numbers](../classic-ids/README.md#crossed-hd-numbers)) — the two classes, and only the first is reachable without them:

- **SIMBAD shares no HD with IV/25 on the row's own TYC — 212 rows.** IV/25 is
  internally consistent on every one (`n_hd=1 n_tyc=1`, and its HD→TYC
  direction agrees with its TYC→HD one), so **no committed table could detect
  this class**. It splits two ways, and the split is the load-bearing part:
  - **207** where the manifest faithfully carries IV/25's HD and SIMBAD
    rejects both. Many are mutual swaps between a pair's two entries, and the
    set is full of named stars: τ Oph, ξ Sco and ε² Lyr (both entries of
    each), 20 Lyn, 8 Lac, 65 Psc, 55 Eri, ε Ari, μ¹ Cyg.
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
- **SIMBAD and IV/25 agree and the manifest ships a different HD — 3 rows.**
  Both TYC witnesses against the shipped cell: α Psc A, HD 72737, HD 157778.

  **Two witnesses agreeing about a TYC is not two witnesses agreeing about the
  RECORD**, and this section read this class as manifest errors "with no
  remaining doubt" before that was measured. A fourth witness splits them and
  backs the shipped cell on most: [Which witness decides a close pair's HD](#which-witness-decides-a-close-pairs-hd)
  partitions them and carries what is left of the move set.

  **Two things keep the class this small.** An asserted row (`stellata-hooj.14`)
  ships the HD both TYC witnesses name. And a record the pair rule moves onto
  its own Tycho-2 entry — ε Boo, 32 Eri, β Mon, k¹ Pup, ζ Boo, ε¹ Lyr,
  CD-29 12513 and four plain-HD stars — carries a TYC whose HD both witnesses
  agree it ships ([Applying the pair rule](../membership/merge-derivation/README.md#applying-the-pair-rule)).
  Why neither can be re-flagged here: [Which witness decides a close pair's HD](#which-witness-decides-a-close-pairs-hd).

So 210 shipped HD cells are contradicted and 5 are vindicated against the
printed index. Three more pairs SIMBAD vindicated — HD 48766 / 48767, π Aql
and HD 224635 / 224636 — left the class once IV/25's swapped numbers were
corrected to SIMBAD's lettering, and γ Ari left it the other way, its pull
corrected to IV/25's on V/50 and the IAU WGSN's authority
([Crossed HD numbers](../classic-ids/README.md#crossed-hd-numbers)),
π Aql and TYC 2772-917-1 among them: the two dissents `stellata-3bsf.50`
measured live, which is what said the file agrees with the hand measurement
that motivated it.

Every count in this section is pinned against the committed tables by
`simbad-tyc-hd-parse.test.ts`'s *adjudication over the committed tables*, so a
re-pull that moves one fails the suite rather than ageing this prose.

A consumer therefore has three verdicts to handle, not two — agrees, dissents,
and silent, the last being the rows the pull answers for at all ([Which
witness decides a close pair's HD](#which-witness-decides-a-close-pairs-hd), Silence is silence).

**`build:membership` reads it twice.** Its pair rule queues a move
onto the other entry of a Tycho-2 pair wherever SIMBAD names that entry by
HDs the moved record does not ship
([Applying the pair rule](../membership/merge-derivation/README.md#applying-the-pair-rule)),
and its divergence ledger joins the next section's rule to settle or queue an
HD cell a primary contradicts
([Settling a differs cell](../membership/merge-derivation/README.md#settling-a-differs-cell)).
That rule's moves reach the build through curation rather than the join:
eight of the
nine records it licenses are asserted as rows of
`data/classic-ids/classic_id_overrides.tsv` (`stellata-hooj.14`), each carrying
the component the witnesses named. α Psc is the ninth, held back on
`stellata-hooj.16`.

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

Measured over the manifest, 2026-09-09. 23 rows have both TYC witnesses
against the shipped HD ([The TYC → HD pull](/data/simbad/README.md#the-tyc--hd-pull)); the
fourth witness splits them:

| Verdict | Rows | What it is |
|---|---|---|
| move | 9 | the record's source and its TYC are the same component, and the shipped HD is the neighbour's — α Psc A, f Eri A, ζ¹ Cnc A, δ Ser A, κ¹ CrA, κ² CrA, 12 Aqr A, ζ² Aqr, HD 330123 |
| refuse | 12 | the record's source is the OTHER component, so the TYC cell is the crossed one and the HD stands |
| silent | 2 | no SIMBAD object for the record's source (TYC 8568-3121-1, 2604-1777-1) |

Over today's manifest the split is move 3 / refuse 0 / silent 0. A refused
row's TYC cell is the crossed one, and the pair rule moves all twelve records
onto their own entry: eleven on the source Gaia cross-matches, the twelfth,
HD 197312 (HIP 102206), on HIP2's position, Gaia naming no source for it.

**HD and HR move together or not at all.** V/50 pairs an HR with an HD, so
moving one while the other stays composes a pair no catalogue publishes: every
row in the move set carries both (α Psc A's HR 595 → 596, and so on), and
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

**Silence is silence.** 21,602 manifest rows carrying both a TYC and an HD get
no answer from the pull at all, f Pup among them, and a rule must leave a row
whose source has no object alone rather than treat absence as agreement. The
two of these 23 that were silent (TYC 8568-3121-1 / HD 72737, 2604-1777-1 /
HD 157778) bound no source then; each now binds one SIMBAD names under the
row's own TYC, so both sit in the move set, awaiting review.

The partition is pinned in `simbad-tyc-hd-parse.test.ts`'s *the four-witness
split, over the committed tables, so a re-pull that moves a row fails the suite
rather than ageing this section.

**An assertion takes its row out of that partition, so a second suite is what
guards it.** The contested set is keyed on the manifest's SHIPPED HD, and an
asserted row ships the HD both TYC witnesses name — so the row stops being
contested the moment the override lands, and the fourth witness would never be
weighed on it again. `simbad-tyc-hd-parse.test.ts`'s *the asserted move set*
re-derives all four on the value ASSERTED instead, and pins V/50's HD↔HR
pairing, which the move-together rule turns on and nothing else checks. That is
also why [What the TYC → HD pull adjudicates](#what-the-tyc--hd-pull-adjudicates) counts 3: the eight left the
class by being fixed, and the pair rule's twelve by their records moving, not
by being re-measured.

**Eight of the nine are asserted**, in
`data/classic-ids/classic_id_overrides.tsv` ([Curated overrides](../classic-ids/label-merge/README.md#curated-overrides-and-what-does-not-belong-in-them)),
and the move set the test pins is what is left. What the
assertion cost: `labelOverridden` hd 1 → 9 / hr 0 → 7, five freed HD numbers
admitted as manifest rows of their own — three building a record (f Eri B,
δ Ser B, 12 Aqr B) and two parking — one `hd:` SID minted (δ Ser B; the other
two already keyed their designations as promoted companions, so
`companionPromoted` (now `promotion.minted.keyed` + `.synthetic`) falls by the
2 that `companionAlreadyInCatalog` (now the `promotion.adopted.*` codes) gains and
`recordCount` nets +1), `namingDuplicateLabels` 48 → **47**. Five designations
leave the search index in the trade
([What a freed number costs](../classic-ids/label-merge/README.md#what-a-freed-number-costs)). Each
record's spectral type — keyed on its Gaia source, so independent of every
witness above — now matches the component whose HD it carries.

**α Psc is the ninth and is held back.** Correcting it letters the anchor A
where the authority letters HD 12446 B, and promotion's twin guard keys on
exactly that letter, so the 02020+0246-AB row would mint a copy of its own
anchor again — the defect `sid:193218` was retired for. `stellata-hooj.16`.
