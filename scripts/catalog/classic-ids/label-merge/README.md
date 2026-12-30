# The label merge — overlay ∪ spine, per identifier

The per-identifier rule that turns the source_id-keyed overlay (`../README.md`)
and the inherited spine's cells into the manifest's final labels, with the
collision guard, the close-pair rule, the curated overrides and the review
queue behind it. The
contract is [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia).

## Files in this area

```
scripts/catalog/classic-ids/label-merge/
  label-merge-pure.ts (+ test)    The merge itself: the per-identifier rule,
                                  the collision guard, the close-pair rule,
                                  the curated overrides,
                                  the designation delta, and
                                  the unnetted removals the parity ledger's
                                  canonical-key audit reads. Pure.
  label-flips-tsv.ts              LABEL_FLIPS, the review queue's codec.
  classic-id-overrides-source.ts  CLASSIC_ID_OVERRIDES, the curated
                                  overrides, declared (../../../util/sources/).
```

`mergeClassicIdLabels` (`label-merge-pure.ts`) runs in **one place**, and one
producer is what makes `label_flips.tsv` describe the labels it ships; the
derived-only fills and moves after it are lineage rows
([Settling a derived-only cell](../../membership/merge-derivation/README.md#settling-a-derived-only-cell)).

**The key is the DERIVED binding** ([The four sources, in precedence order](../../membership/binding/README.md#the-four-sources-in-precedence-order)).
Keyed on the frozen cell a label
names a source the record is no longer bound to, and 1,371 rows reach no
overlay entry where the derivation leaves 578 — mostly the bright end, whose
saturated 2-parameter sources are an identity statement rather than a
measurement.

**`build:catalog` runs no merge**: `readStars` reads the manifest's cells,
`hd_alt` / `hr_alt` included, as FINAL. A second pass would re-apply an overlay
already applied.

Per identifier (`hip`, `hd`, `hr`, `gl`, `flam`), first hit wins:

```
a curated row names the cell   -> its value, or the spine's where it is empty
the close-pair rule moves it   -> the HD the witnesses name, and its HR
overlay asserts nothing        -> the spine's value stands (the backstop)
overlay confirms the spine     -> the spine's own SPELLING is kept
spine has no value             -> the overlay's is added
the two disagree               -> the overlay wins (/docs/catalog-driver.md#4-how-hd-reaches-gaia precedence)
```

**Bayer STRINGS are not merged.** IV/27A spells Bayer letters `alf` where the
spine spells them `Alp`; choosing between the conventions is the naming
ladder's gate ([§ 4](/docs/star-naming.md#4-canonical-designation-forms)). So the overlay's `flamsteed` cell is
read for its NUMBER only, its `bayer` cell for nothing at all, and the
constellation those cells carry reaches the build through the separate
designation-keyed route ([The designation constellation](../designation-constellation/README.md#the-designation-constellation)).

Record fields are single-valued while overlay cells are not, so where the
overlay asserts several values the field takes ONE for display and the rest go
to the record's alias list — `hdAlt` / `hrAlt`, queued as `extra-alias`. The
record answers to every one of them: they become extra keys on the search
index's `hdMap` / `hrMap` ([Star search](/src/client/typeahead/README.md#star-search)) and
extra `hd:` / `hr:` designations in its same-as class ([§ 4.1](/docs/sid.md#41-same-as-equivalence-graph)).
The overlay asserts 130 such values today (129 hd + 1 hr); **<!-- count:membership-manifest/membership.label.extra-alias.hd -->95<!-- /count --> are carried**,
and which ones is the next section's rule.

**HD and HR are the only fields with an alias list**, and that follows from the
join rather than from today's data: HD numbered both components of many close
pairs, and the `hr` route resolves through `hd`. `sourcesWithMultipleGj` and
`sourcesWithMultipleFlamsteed` are 0 because a GJ carries its component letter
and a Flamsteed number names one star. `hip`, `gl` and `flam` therefore have
nowhere to put an extra and queue it as `extra-dropped` instead — a label the
record will not answer to.

## An alias stops at the blend

**A second HD number names the pair's other COMPONENT, not a second name for
one star**, so whether the record may answer to it turns on whether that
component is a record of its own. 14 Lyncis is the shape: the Henry Draper
survey photographed two spectra of a 0.3″ pair and numbered them 49618 and
49619, Tycho-2 carries the pair as the single entry TYC 3778-1982-1 (IV/25
flags it `n_hd=2`), and the overlay hangs both numbers on the one Gaia source
without saying which component is which. Three outcomes:

| Disposition | Values | When |
|---|---|---|
| `extra-alias` | 95 | the pair is unresolved — one record, both components' light |
| `extra-sibling-rendered` | 35 | the secondary is a record of its own, so the number is its |
| `extra-dropped` | 0 | the field has no alias list, or the guard withheld the value |

Where the pair is unresolved the single record **is** the granularity the
catalogue has, and answering to both numbers is accurate rather than sloppy:
**93 of the 95 have no `multiples.tsv` row at all**, so no separation,
position angle or component magnitude exists to split them with, and the two HD
numbers are the entire trace of duplicity; the other two carry a standalone row
and no pair (below).

The predicate is a source SIMBAD's WDS cross-IDs
(`data/simbad/simbad_wds_xids.tsv`) attribute to a WDS system they list
another component of (`sourcesWithSiblingComponent`,
`../../membership/binding/binding-gate-pure.ts`), or one
`data/membership/sibling-rendered.tsv` lists: the 24 SIMBAD does not name —
less the sources `data/membership/sibling-unrendered.tsv` lists, which SIMBAD
gives a sibling `multiples.tsv` renders no pair for (`siblingRenderedSourceIds`,
`../../membership/sibling-rendered-source.ts`).
`../../membership/sibling-rendered.test.ts` holds both lists to the committed
`multiples.tsv` — a rendered-listed source with no sibling there, an
unrendered-listed one none of whose SIMBAD-named siblings is left without a
pair, or that SIMBAD stops naming, or a shipped alias on a source
`multiples.tsv` gives a sibling no list names, fails it. An unrendered-listed
source may also have a drawn sibling: HIP 68964's D is drawn, while B, the
HJ 4642 component, has no pair. It is keyed on the SYSTEM rather than the
source_id — a secondary routinely carries its own source_id or none, so
grouping by source_id misses the sibling on exactly the resolved pairs this
asks about. It reads no `multiples.tsv`: `build:binaries` reads the manifest
this merge writes, so the step table refuses that read as a cycle
([Loops through committed files](/scripts/pipeline/README.md#loops-through-committed-files)).
Promotion can still decline to render a member row, so the set is a
deliberate **superset** of what ships — 35 withheld
(<!-- count:membership-manifest/membership.label.extra-sibling-rendered.hd -->34<!-- /count --> hd + the <!-- count:membership-manifest/membership.label.extra-sibling-rendered.hr -->1<!-- /count --> hr) across the records whose system names a sibling. HD 13729 (on HIP 10382) and
HD 122939 (on HIP 68964) ship as aliases: SIMBAD names a sibling binaries
keeps no pair for, so their one record holds both components' light. SIMBAD
files HD 122939 on the A object itself, beside HD 122938.

An alias also clears [The collision guard](#the-collision-guard)'s rule, which the guard itself
cannot apply — aliases are not display cells, so its tally never sees them.
Those are withheld to `extra-dropped`; 0 fire today, measured and guarded.

The **<!-- count:membership-manifest/sharedDesignations -->67<!-- /count -->** ambiguous designations SID allocation drops are spine-side component
pairs, unrelated to this list ([Ambiguous designations](../../../sid/README.md#ambiguous-designations-are-dropped-not-assigned)).
No carried alias is among them, and none keys a ledger row, so
the additions cannot fuse two same-as classes or move a canonical key.

A promoted companion inherits neither list. The overlay names no component, so
handing the anchor's alternative HD to the companion would invent the very
attribution the table declines to make ([Promoted-companion field inheritance](../../companions/README.md#promoted-companion-field-inheritance)).

### A withheld number attaches to no record, and that is the answer

**Where the component has a Tycho entry of its own the manifest already admits
it as a row, and that row is where the number belongs; where it does not, no
witness attributes it.** So the merge withholds and stops, and nothing in this
folder attributes a withheld number to a promoted companion. Measured over the
34 withheld on 2026-09-09 (HD 13729 and HD 122939 are outside these figures),
and each figure refutes a cheaper rule that looks available:

- **IV/27A disambiguates 6.** Its `hr` / `hip` columns are not evidence of
  componenthood: on 3 of those 6 — 14 Lyn, 113 Her, ο Leo — SIMBAD holds ONE
  object for both numbers, so a rule reading "the number carrying neither is
  the secondary" splits a star the authority does not split.
- **SIMBAD splits 9 and folds 25** (live `ident` join, both numbers per pair).
  A fold is not silence: it is the authority declining to attribute, which is
  the same statement `extra-alias` already makes for the unresolved pairs.
- **Of the 9, five have a second Tycho entry both IV/25 and SIMBAD give the
  number to** — TYC 2013-959-2, 103-2864-2, 1065-3144-2, 4522-1564-2 and
  8707-1990-2. Every one of those five, plus TYC 1655-484-2, is **already a
  manifest row carrying the withheld HD as its display cell**
  ([The additions](../../membership/additions/README.md#grouping-and-admission)). Handing the number to a
  promoted companion as well would put two claimants on a designation an
  existing row keys, which is what admission's collision guard and
  [§ 4.1](/docs/sid.md#41-same-as-equivalence-graph) refuse.
- **The four left have no committed route at all**: HD 19135, 91173, 171397 and
  174639 are distinct SIMBAD objects that no second Tycho entry names.

None of the 34 is searchable today, and the six with a row of their own are why
that is a distance problem rather than a label one: all six park
`no_parallax_published`, so the row that names the number builds no record
(`stellata-hooj.13`).

## The collision guard

**The merge may not turn an unambiguous spine designation into an ambiguous
one** — the rule, and why attaching a designation another record holds costs
both records their SID key rather than buying one, is
[§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia). It fires on 29 cells; p Eridani is the case, the
overlay attaching HIP 7751 to the HD 10361 component. A record whose only
claim is a duplicate's is corrected as a merge decision
(`../../membership/README.md`).

Scored against the POST-merge assignment, on the designation a value would key
— `gl` keeps its component letter — so the four HD mutual swaps stay legal,
neither value gaining an owner. A fixpoint, not one pass: withholding one
proposal can re-expose a value its partner had proposed to vacate.

**A HIP a pair disposition gives to an addition counts as held**
(`hipsHeldElsewhere`), though no spine record carries it yet: admission hands
it to the addition after this merge runs
([Disposing a queued pair](../../membership/merge-derivation/README.md#disposing-a-queued-pair)).
Without it the overlay re-adds the HIP to the record the disposition took it
off — 36 Oph A, whose source's CNS5 row names HIP 84405.

## The close-pair rule

Gaia fits one source across some pairs Tycho-2 resolves, and such a record can
print its neighbour's HD. The merge asks `closePairHdVerdict`
([Which witness decides a close pair's HD](../../simbad/README.md#which-witness-decides-a-close-pairs-hd))
about the HD each record would ship, the overlay's proposal included, and on a
`move` writes the HD the witnesses name as `close-pair`.

- **HR follows HD through V/50's pairing**, as a `close-pair` row of its own
  where it changes. A move onto an HD V/50 pairs with no HR, on a record that
  would ship one, throws: hold the record or settle it.
- **The collision guard withholds no move, and a move leaves no extras**, as
  with a curated value: withheld, the HD and its HR could part. A move onto an HD
  or HR another record keeps throws instead, naming both records
  (`requireUnheldMoves`). A mutual swap goes through, neither value gaining an
  owner (κ¹ / κ² CrA, κ² reached by the overlay alone).
- **It judges what the overlay proposes, before the guard.** Where the guard
  then withholds the overlay's HD, the rule is asked again about the spine's, and
  a `move` throws (`requireSettledHds`).
- **It can settle on the spine's own value.** Propus is the case: its TYC
  cross-match keys its source to the secondary, so the overlay proposes the
  sibling's HD 253820 and the rule keeps η Gem's 42995. The row records the
  decision and moves no designation.
- **A record that would ship no HD is not asked**; that cell is
  [Settling a derived-only cell](../../membership/merge-derivation/README.md#settling-a-derived-only-cell)'s.
- **Witnesses that share several HDs move nothing** (`ambiguous`): the record
  keeps its HD, and the test below pins that none is in that state.
- **A curated `hd` row outranks it**: an empty value is a hold.

`label_flips.tsv` lists the records it moves.
`../../simbad/simbad-tyc-hd-parse.test.ts` checks each against the witnesses and
V/50, and pins the move held.

## Curated overrides, and what does NOT belong in them

`data/classic-ids/classic_id_overrides.tsv` pins one record's one identifier —
an explicit value, or empty for "keep the spine's". It is for the case
[§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) names: review finding the CDS join wrong. It holds
**6 rows**, in three shapes. The count is the `membership.label.override-spine.*`
and `membership.label.override-value.*` codes summed in
`../../membership/membership-manifest-expected.json`.

**One is a hold on the close-pair rule** (HIP 41861): an empty `hd` keeps the
spine's HD, and the HR with it. Its HR 3386 is the pair's in V/50
([Hoffleit 1991](/data/papers/index.md#hoffleit1991); the file states the
evidence), and a blend's number stays on the brighter star
([§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it)),
so it cannot follow the HD. The test pinning the hold fails one the rule would
no longer move.

**One is a malformed spine spelling the overlay cannot reach.** AT-HYG
transcribed V/70A's `comp` null marker `-` into HIP 102970's cell, reading
`GJ 1255-`; the overlay asserts no GJ for its source, so the backstop would
keep that spelling. The row pins `GJ 1255`, the V/70A row whose HD is the
record's own. `../../membership/membership-manifest-gate.test.ts` asserts no
manifest `gl` cell ends in punctuation, so a second such cell fails there
rather than shipping.

**Four are CNS5 renumberings no overlay entry reaches** (HIP 65109 → GJ 9441,
HIP 69962 → GJ 9477, HIP 107522 → GJ 9753, HIP 102488 → GJ 9707A). The rule is the overlay's own,
the one that renames ψ Ser's `Gl 596.1A` to `GJ 9527`: CNS5's number for the
star wins. CNS5's row carries the record's HIP and no Gaia source, and the HIP
walk has no row for it, so nothing keys the renumbered GJ onto the record's
source; widening that route retires the four rows (`stellata-hooj.17.11.3.5`).
Each keys its SID on its HIP, so the rename needs no same-as bridge.

An override is applied before the collision guard and before the extras
partition, so a curated value neither suppresses nor aliases: it is what the
record ships.

Four shapes that LOOK like exceptions are reached mechanically instead, and
the file's header names the first three: a proposal that would make another
record's designation ambiguous ([The collision guard](#the-collision-guard)); a Gliese renumbering
(`Gl 157.1` → CNS5's `GJ 9140`), an IDENTITY bridge in
`data/sid/sameas-overrides.tsv` since both designations name the star and `gl:`
is the canonical key of all five affected records; and a swapped GJ component
letter ([The gl comparison is specificity-aware](#the-gl-comparison-is-specificity-aware)). The fourth is upstream of
this file entirely — IV/27A stating a Bayer or Flamsteed designation for a
star that is not the one it names, which leaves the cross index before any
consumer reads it ([One designation, two HD numbers](../README.md#one-designation-two-hd-numbers)).

### What a freed number costs

**Correcting a crossed cell frees the neighbour's number, and the freed number
is not guaranteed a record.** It reaches whatever the primaries admit for it,
and admission is not a promise of a record
([Admission is not a promise of a record](../../membership/additions/README.md#admission-is-not-a-promise-of-a-record)). Seven
of the ten freed an HD the primaries then admitted as a row of its own, and six
of those ship, one as its pair's drawn companion. Where a number ships nowhere, before the correction it shipped on the WRONG
star:

| Freed | Lands on | Ships |
|---|---|---|
| HD 24071 · HR 1189 | `7570-1586-1`, f Eri B | a record |
| HD 138917 · HR 5788 | `933-1239-1`, δ Ser B | a record |
| HD 200496 · HR 8058 | `5204-1584-2`, 12 Aqr B | a record |
| HD 68255 · HR 3210 | `1381-1641-1`, Tegmine C (ζ² Cnc), its own source through SIMBAD | a record |
| HD 213051 · HR 8558 | `5226-1605-2`, ζ¹ Aqr: a 2p Gaia source whose only other parallax is SIMBAD's Gaia DR2 value, refused | the companion drawn on its source ([Per-row pipeline](../../parse/README.md#per-row-pipeline)) |
| HD 157778 · HR 6484 | `2604-1776-1`, ρ Her B | a record |
| HD 12446 · HR 595 | `40-1338-2`, α Psc B: no Gaia source and no parallax of its own | nothing; α Psc B is drawn as a promoted companion the number does not reach |
| HD 330122 | no manifest row — no Tycho entry names it | nothing |

**Three designations therefore leave the search index**, HD 330122, HD 12446 and
HR 595: no record, so no key on `hdMap` / `hrMap`
([Star search](/src/client/typeahead/README.md#star-search)); re-checkable on the
built artifact:

```
jq '[.[] | .hd] | index(330122), index(12446)' public/search-index.json     # null null
```

That is the correction's real price and it is paid knowingly: a number
resolving to the wrong star is worse than one resolving to nothing. No second
Tycho entry names HD 330122 — the case [A withheld number attaches to no record](#a-withheld-number-attaches-to-no-record-and-that-is-the-answer) already
describes for the withheld set.

The split is a ratchet, not a note: the *HD numbers the close-pair rule frees* case in
`../parity-ledger.test.ts` pins which six ship and which two do not, so a ninth freed
number, or one of these eight changing side, fails rather than ageing this
table. It keys on the `close-pair` disposition where the withheld ratchet
keys on `extra-sibling-rendered`, which is why they are two suites and not one.

## What the merge compares values on

`gl` compares on its bare GJ number (the `Gl`/`GJ` prefix is a display form and
CNS5's trailing `.0` a formatting artifact — not collapsing it scored 14
same-star pairs as disagreements), `flam` on the number alone (its row is
already keyed on one source_id, so a same-number-different-constellation match
is not reachable). Each routing writes a `membership.label.<disposition>.<field>`
lineage row, folded into `../../membership/membership-manifest-expected.json`, the
build that runs it; the coverage partition (`labelAgree`, `labelSpineOnly`,
`labelNoOverlayEntry`) writes no row and sits in its `membership-derived` block.

### The gl comparison is specificity-aware

The number decides the STAR; the component letter takes a PAIRWISE rule beside
it (`FieldSpec.confirms`) and its own ownership key (`FieldSpec.identity`),
because neither strict nor collapsed comparison is right. Two different
components of one system disagree and [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) precedence decides them — collapsed,
Gl 563.2's swap read as agreement, though CNS5 rows 3664/3665, SIMBAD and the
HIP all letter HIP 72509 B and HIP 72511 A against AT-HYG. But a SYSTEM-level
claim contradicts nothing on EITHER side: `gj_comp` states a multi-component
entry's letters COMBINED (Gl 423 is one entry reading `ABCD`) and a bare number
names the system too, so strict comparison would read a hundred-odd such pairs
as disagreements and swap a component for a system spelling.

`membership.label.overlay-wins.gl` reaches **13 records**, 8 as four mutual A↔B swaps (Gl 66,
Gl 150.1, Gl 421, Gl 563.2), each on CNS5's own Gaia-keyed row rather than a
walk. Two key `gl:` and nothing else, so the relabel renames the canonical key
and identity rides a `data/sid/sameas-overrides.tsv` bridge as the Gliese
renumberings do: `GJ 3196A`→`B`, `GJ 4378A`→`B`, each a star whose pair sibling
holds its own GJ number (`GJ 3197`, `GJ 4379`), so no second record can claim
the retired spelling — `../parity-ledger.test.ts` pins that bridged set. On
GJ 4378 the letter is contested (SIMBAD and `multiples.tsv` both root the star
as WDS J23573-1259**A**); precedence takes CNS5's B, and `stellata-3bsf.47`
adjudicates.

`normaliseGjKey` (`../../simbad/simbad-namespace-ladder-pure.ts`) is where the `.0` is collapsed once,
for this comparison and for the joins that key off the same cells
([The GJ fold stops at the component](../README.md#the-gj-fold-stops-at-the-component)). `glieseNumber` states
the same rule for the label side, where the component letter it strips is
compared separately.
