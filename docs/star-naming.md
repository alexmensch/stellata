# Star naming — authority ladder, canonical designations, aliases

The contract governing what name a star **displays**, what a user can
**type** to find it, and where each comes from. Membership, identifiers and
per-field sourcing are `docs/catalog-driver.md`; this document is the
naming half the driver gate deferred. The decision record lives in bd
(epic `stellata-wgp3`, design gate `stellata-wgp3.1`). External tables
verified 2026-07-28.

## 1. The model

Three things AT-HYG's `proper` column conflates are separated:

```
NAME        an authority approved this string for this star.       ~450 stars
DESIGNATION a catalogue's systematic label, rendered.              catalogue-wide
ALIAS       a string that resolves a search but never displays.    unbounded
```

Every displayed label is one of the first two, produced by **one pure
composer** from the star's structured designation set:

```
display(star) = render(highest tier the star carries) [+ component letter]
```

The composer (`src/catalog-format/naming/star-naming-pure.ts`) is imported by
the build — which fills `catalog.bin`'s name table with the NAME tiers —
and by the runtime, which renders every designation below them from the
same function. **No caller composes a display string of its own.** That
single rule is what retired the 536 names once spelled `The-1 Ori C`: the
build composed them by hand and never reached the glyph renderer the
runtime already had.

Two of the composer's rules are RELATIONAL, so it is a collection pass
rather than a per-star function: a component with no designation of its
own takes its WDS root anchor's base, and a component letter is appended
only where a sibling OWNS the same designation.
[Two callers, one composer](/src/catalog-format/naming/README.md#two-callers-one-composer) carries the
implementation's own statement of all three rules.

## 2. Authority — one source approves names; everything else compiles them

| Source | Status | Supplies | Citation |
|---|---|---|---|
| IAU WGSN `NEC.csv` | **authority** | 377 approved names + 4,971 glyph-bearing Bayer/Flamsteed/Gould designations over the V ≤ 6.5 sky (<!-- count:wgsn/necRows -->9,297<!-- /count --> rows) | IAU Div. C WG on Star Names, 2025-05 |
| IAU WGSN `wgsnFaints.csv` | **authority** | <!-- count:wgsn/faintsRows -->132<!-- /count --> approved names below V 6.5; its WDS column ships empty | same, 2025-05 |
| `IV/27A` cross index | mechanical | Bayer/Flamsteed for the sub-naked-eye tail (`data/classic-ids/`) | [Kostjuk 2002](/data/papers/index.md#kostjuk2002) |
| `V/50` | mechanical | HR designations; Bayer below IV/27A, for a star nothing above reaches | [Hoffleit 1991](/data/papers/index.md#hoffleit1991) |
| `IV/25`, CNS5, `I/239` | mechanical | HD / GJ / HIP designations | [§ 2](/docs/catalog-driver.md#2-identifier-sources--frozen-cds-files-not-live-simbad) |
| WDS / CCDM / MSC | mechanical | component letters | `docs/science-multiple-star-pipeline.md` |
| GCVS 5.1 | mechanical | variable-star designations | `data/gcvs/README.md` |
| SIMBAD identifier pull | mechanical, frozen | the citation behind each string designation the authority does not carry (`data/naming/eponyms.tsv`) | [Wenger 2000](/data/papers/index.md#wenger2000) |
| AT-HYG `proper` | **not read** | — | — |
| Stellarium `common_names` | **rejected as authority** | 659 HIP-keyed folk names, alias candidates only | `data/stellarium/README.md` |
| SIMBAD live resolution | **rejected** | — | frozen-data policy, `data/README.md` |

The IAU list is the only source with an approval process. It is also the
**only in-tree source of Unicode Greek designations**: it ships
`α Andromedae`, `ϕ Cassiopeiae`, `β 1 Tucanae` directly. Stellarium's
skyculture file, which `stellata-wgp3`'s description named as the glyph
source, contains **zero Greek glyphs** — only constellation lines and folk
names.

Two IAU properties beyond the names make it load-bearing:

- **Component attribution.** The authority answers *which* star owns a
  name rather than leaving it composed: <!-- count:wgsn/hipComponentCells -->35<!-- /count --> HIP and <!-- count:wgsn/hdComponentCells -->229<!-- /count --> HD cells inline the
  component letter (`HIP 518A`, `62264AB`), and the name itself carries one
  where the IAU approved it. `Acrab` belongs to β Sco **Aa**; AT-HYG hangs
  `Acrab B` on the WDS **C** component. Component-lettered names are not
  per se inventions — `Albireo A` is IAU-approved — so the letter question
  is always "what does the authority say", never "do we append one". The
  faints file's own WDS column is empty in every row, so component rooting
  comes from the key cells, not from it.
- **Designation constellation ≠ positional constellation.** NEC lists
  `ρ Aquilae` with `constellation = Delphinus`, the same split
  `stellata-sp4q.2` introduces as `dc`. The authority agrees with the
  design; it is also an independent check on the positional assignment.

### Measured: AT-HYG's 491 proper names against the authority

Diacritic-folded, over `data/athyg/inherited-spine.tsv`:

| Class | Count | Disposition |
|---|---|---|
| IAU-approved | **445** at the spine's retirement as a naming input (2026-11-18) | name tier, unchanged. 442 match a name cell outright; 3 sit inside a multi-name cell (`Nganurganity / Unurgunite`, `Yunü (Yunu)`, `Bake-eo (or Bake Eo)`) and are only found once [§ 4](#4-canonical-designation-forms)'s normaliser splits it |
| discovery / eponymous designation | 21 | designation tier, each citing a SIMBAD ident (`Ross 128`, `Kapteyn's Star`, `Lacaille 9352`, `Lalande 21185`, `Kruger 60`, `Groombridge 1830`, `Struve 2398 A`) |
| IAU name + AT-HYG component letter | 8 | 3 composed, the component borrowing its system's name with its letter (`Revati B`); 5 alias only, where the record displays its own Bayer label (`Cor Caroli B` is α¹ CVn) |
| Gould designation | 3 | designation tier for `82 G. Eri`, citing the authority's Gould row; alias only for `268 G. Cet` and `96 G. Psc`, which neither the authority nor SIMBAD carries |
| catalogue designation filed as a name | 2 | designation tier (`Cygnus X-1`, `EZ Aqr`) |
| Latin-letter Bayer filed as a name | 1 | Bayer tier (`p Eridani` → `p Eri A` / `p Eri B`, per NEC) |
| unattributed | **10** | **alias only** — the star displays its designation |
| `Sol` | 1 | hand-emitted record, exempt |

The residual cost of strict authority is 10 names, not 495. Seven stars
**gain** a name AT-HYG never carried (`Unurgunite`, `Alrakis`, `Phoenicia`,
…), and spellings the IAU superseded are corrected rather than dropped
(β Cet is `Diphda`, not AT-HYG's `Deneb Kaitos`).

The 10 are enumerated here because the count is otherwise soft in both
directions, and because they are **not** data errors — each is a real name
from pre-IAU atlas literature, applied to a star the WGSN has not named:

| Name | Star | What it actually is |
|---|---|---|
| `Cih` | γ Cas (HIP 4427) | traditional name; in NEC, no IAU name |
| `Ras Elased Australis` | ε Leo (HIP 47908) | traditional name; in NEC, no IAU name |
| `Udkadua` | λ And (HIP 116584) | non-Western star name |
| `Tusizuo` | 109 Her (HIP 90139) | non-Western star name |
| `Bodu` | 95 Her B (HIP 88267) | non-Western star name, component-specific |
| `Honores` | 7 And (HIP 114570) | obsolete asterism (Bode's *Honores Friderici*) |
| `Ramus` | 102 Her (HIP 88886) | obsolete asterism (*Ramus Pomifer*) |
| `Deltoton` | δ Tri (HD 13974) | ancient name of the **constellation** Triangulum |
| `Red Rectangle` | HD 44179 | the name of the **nebula**, not the star |
| `Onkaria` | no HIP, no HD | AT-HYG row addressable by neither |

So the pattern in AT-HYG's column is not typos: it mixes star names with
constellation, asterism and nebula names, plus non-Western names, all
unattributed. Alias-only disposes of every row without judging any of them.

Any name here that later gains IAU approval must move tiers through a data
refresh, never a code edit — which is why the list is committed, in
`data/naming/name_drops.tsv`, rather than expressed as a code exception.

## 3. The ladder

Display resolution order, first hit wins:

1. **Curated override** ([§ 7](#7-curation-seam)) — the escape hatch.
2. **IAU WGSN approved name** — `NEC` ∪ `wgsnFaints`, keyed HR → HD → HIP.
   HIP is LAST, not first: Hipparcos
   resolved close pairs as one star, so NEC lists both p Eri rows against
   HIP 7751 and separates them only by HR and HD — a HIP-first join
   collapses p Eri A and B onto one record, the very duplicate [§ 8.4](#84-known-duplicate-display-names)
   expects to dissolve.
3. **Bayer, Greek series** — glyph + superscript + designation constellation.
4. **Flamsteed** — `<number> <dc>`.
5. **Bayer, Latin overflow series** — the same rendering, one tier lower.
   Bayer ran out of Greek and carried on into lowercase Latin and then
   uppercase, and the two halves are read differently: nobody writes `50 UMa`
   for α UMa, while atlases and observing lists print `15 UMa` rather than
   `f UMa`. Splitting the tier moves the Latin-letter records off tier 3:
   those with a Flamsteed number take it back, and <!-- count:build-catalog/naming.name.own.bayer-latin -->201<!-- /count --> keep their own
   letter, having none to lose to (`naming.name.own.bayer-latin`; borrowed
   Latin-letter labels count under the borrowed `bayer-latin` codes). The
   Greek records, <!-- count:build-catalog/naming.name.own.bayer -->1,230<!-- /count --> displaying their own letter, are untouched.
   Below Flamsteed rather than out of the ladder, because Flamsteed
   catalogued only what Greenwich could see — which is what leaves the far
   southern `p Eri` / `f Pup` series with nothing above it. Both forms stay
   typeable either way; only the card, chart label and hover line move.
   The 48 UPPERCASE cases are the sharpest: a Latin `A` collides with the
   component-letter namespace this ladder appends in, and `2 Sco B` composed
   as `A Sco B` reads as a component of something. `A² Aqr` is one half of a
   [§ 8](#8-parity--the-gate-on-any-naming-change) duplicate for the same reason.
6. **Gould** — `<number> G. <dc>`. New tier; the authority carries 936.
7. **GCVS variable designation** — `R CrB`, `V645 Cen`.
8. **Catalogue designation** — HIP → HD → HR → GJ, as today. The order
   is the DISPLAY label's, which is not the focus card's identity-line
   order (HR → HD → HIP): this section originally stated the latter for
   both, and taking it literally moved 85,354 records off their HIP label
   onto an HD one and raised the duplicate-label count from 42 to 65,
   since an ambiguous HD reaches two records where a HIP reaches one.
   Reversing it is still open as a deliberate change — measured, not
   accidental.
   Of several HD or HR numbers the lowest displays ([§ 10](#10-the-catalogue-boundary)).
9. **Gaia DR3, then `SID #<n>`** — the runtime's last resort
   (`resolveStarName`), not the composer's: neither is a designation a
   catalogue published, neither reaches the search index, and composing
   them would give every record a base and stop components borrowing
   their system's.

A **component letter** from WDS/CCDM appends to whichever tier won
(`θ¹ Ori C`, `p Eri B`, `HIP 81702 Ab`) — appended by the composer, never
baked into the tier's own string. It appends where a sibling OWNS the same
designation, which is a stronger test than the label needing to be unique:
a sibling that owns the designation and then borrows a higher tier
displays a lettered form of it regardless, so δ Cep A keeps its letter
beside δ Cep C/D/E even though nothing else displays the bare base.
<!-- count:build-catalog/naming.letter.sibling-owns -->62<!-- /count --> own labels carry a letter because a sibling owns the designation,
<!-- count:build-catalog/naming.letter.stated -->43<!-- /count --> because the authority attributes it to that component. Where the authority names a
specific component, that name attaches to that record alone; siblings
resolve down the ladder on their own. WDS assigns the letter, though: where
it gives the authority's letter to another star of the system, the record
keeps the name and gives up the letter (`naming.letter.yielded-to-wds`), so
HR 2937 is `f Pup` beside its companion `f Pup C`.

WDS also letters stars that only line up with an entry's main star. Such a star
displays its own name or identifier first, and the lettered label only where it
has neither (`HIP 61721`, not `χ Vir D`; but `λ Cyg C`).

AT-HYG's `proper` column feeds no tier. Its 442 confirmed names arrive
through tier 2 (the authority asserts them), and the rest through
`data/naming/`, keyed on the record's identifiers rather than on the
string ([String designations](/scripts/catalog/naming/README.md#string-designations)).

## 4. Canonical designation forms

One representation per designation kind, normalised at ingest. The wire
carries **structure**; every spelling is derived ([§ 5](#5-aliases--ship-what-cannot-be-derived-derive-what-can)).

| Kind | Canonical | Wire (`SearchEntry`) |
|---|---|---|
| Bayer letter | the Unicode glyph — `α` for Greek, bare letter for Latin (`p`, `A`) | `b` |
| Bayer superscript | integer 1–10, absent when none (NEC's deepest is ψ¹⁰ Aur) | `bx` |
| Flamsteed | integer | `f` |
| Gould | integer | `gd` |
| designation constellation | IAU 3-letter code | `dc` (`stellata-sp4q.2`), mandatory wherever `b`/`f`/`gd` is set |
| component | WDS/CCDM letter string | `cl` + `cp` (the WDS ROOT's naming anchor), `cu` where the star is not of its system |
| component the authority attributes a Bayer designation to | WDS letter string | `bc` |

The glyph *is* the canonical letter, so rendering is `b + sup(bx) + ' ' + dc`
and no consumer parses a Bayer string. This retires the `"Alp-1"` /
`"alf01"` reconciliation the epic feared: the authority ships the glyph, and
both ASCII conventions become *inputs to a normaliser*, never a stored form.

**NEC normaliser** (`stellata-wgp3.2`, shipped —
`scripts/catalog/naming/wgsn-normalise-pure.ts`; every count here is
pinned in `scripts/catalog/naming/wgsn-expected.json`, which supersedes
the estimates this section carried from the gate's probe):

- Curly Greek variants fold to standard: `ϕ → φ` (41 rows), `ϵ → ε` (74).
- `letter <digit> <Genitive>` → glyph + superscript; genitive → 3-letter
  code (`Andromedae → And`), matched longest-first for the two-word
  genitives.
- SIMBAD-form rows `* kap01 Scl B` (264) carry a component — parse letter,
  index and component, not just the letter.
- The two files carry 5,031 non-empty cells, 5 of which spell null
  (literal `null`). The 5,026 classified: <!-- count:wgsn/cellBayer -->1,724<!-- /count --> Bayer · <!-- count:wgsn/cellFlamsteed -->1,521<!-- /count --> Flamsteed ·
  <!-- count:wgsn/cellGould -->938<!-- /count --> Gould · <!-- count:wgsn/cellVariable -->615<!-- /count --> variable (routed to tier 6, never tier 3) · <!-- count:wgsn/cellNonStellar -->132<!-- /count -->
  non-stellar dropped (`NGC 129`, `M 31`, `NAME SMC`, clusters) · <!-- count:wgsn/cellOtherCatalogue -->95<!-- /count -->
  other-catalogue dropped (BD / CD / Gliese / survey ids) · <!-- count:wgsn/cellCorrupt -->1<!-- /count --> corrupt (a
  Mathematica artifact on ρ² Ara, whose Bayer arrives via the IV/27A
  tail). NEC alone holds 4,971 of the non-empty cells.
- A two-capital head is a GCVS designation and is tested before the Greek
  lookup, which is case-insensitive over the ASCII abbreviations:
  `NU Pav` is the variable HD 189124, and reading it as Greek mints a
  second ν Pav onto it (the Bayer star is HD 169978).
- Dropping an other-catalogue cell normally costs nothing — the row still
  keys via HIP/HR/HD. The exception: <!-- count:wgsn/namesKeyless -->53<!-- /count --> wgsnFaints names whose only
  identifier was that cell (`WASP-32`, `HAT-P-29`), with an empty WDS
  column and, bar one, no spine star within 30″. They name stars the
  catalogue does not carry.
- Gould numbered Serpens' halves separately (`4 G. Ser Cap` ≠
  `4 G. Ser Cau`) — the half rides the designation table.
- Multi-name cells split into name + aliases: `Nganurganity / Unurgunite`,
  `Yunü (Yunu)`, `Bake-eo (or Bake Eo)`.

**IV/27A normaliser** (the V > 6.5 tail, same module): `ksi → ξ`,
trailing-period forms (`mu.`, `nu.`, `pi.`), zero-padded indices
(`alf01`), and **GCVS-style cells rejected** from the Bayer field
(`R And`, `RZ Cas`, `AR Aur`, `V380 Cyg`) — variable designations tier 6
already sources from GCVS. Measured over all <!-- count:wgsn/iv27aBayerCells -->2,183<!-- /count --> Bayer cells (pinned):
<!-- count:wgsn/iv27aVariableRejected -->134<!-- /count --> GCVS contaminants rejected, <!-- count:wgsn/iv27aUnparsed -->0<!-- /count --> unparsed, the rest parse as Bayer. The
union adds <!-- count:wgsn/iv27aBayerAdded -->444<!-- /count --> of them as the tail; <!-- count:wgsn/iv27aBayerCovered -->1,605<!-- /count --> are already covered by a
WGSN designation on the same star.

**V/50 normaliser** (same module): the `name` cell's fixed columns —
Flamsteed, Bayer, superscript, constellation — arrive with their leading
blanks trimmed, so the field is read from the right (`81Pi 1Cnc`,
`Zet1Ant`) and then normalised as an IV/27A cell. A V/50 row reaches through
the HIP IV/27A links its HD to, since V/50 prints none.

**Gliese prefix.** `Gl` (Gliese 1969) and `GJ` (Gliese–Jahreiß supplements)
are both legitimate printed forms. A record carries and displays the prefix
the label merge settled
([What the merge compares values on](/scripts/catalog/classic-ids/label-merge/README.md#what-the-merge-compares-values-on)),
and both forms resolve a search: `normalizeGlKey` strips the prefix.

## 5. Aliases — ship what cannot be derived, derive what can

The dividing line, and the reason the search index does not grow much:

- **Derived at runtime, never shipped.** Every ASCII spelling of a Bayer
  letter (`Alp`, `Alf`, `Alpha`, `α`), constellation-name expansions
  (`Alpha Centaurus`), GCVS zero-padding variants (`V0645`/`V645`), Gliese
  prefix forms, and `<system> <letter>` component forms. All are pure
  functions of [§ 4](#4-canonical-designation-forms)'s structure — `buildBayerLabels` / `buildComponentLabels`
  already work this way and keep doing so.
- **Shipped in `al?: string[]`.** Only strings no structure implies:
  displaced AT-HYG names (`Acrab B`, `Deltoton`), IAU alternates split out
  of a multi-name cell, the full-genitive Latin-Bayer spellings the tier's
  own form does not derive (`p Eridani` against the rendered `p Eri`), and
  a Flamsteed designation displaced when the authority's Bayer names a
  different constellation (16 Lyn is also ψ¹⁰ Aur). <!-- count:build-catalog/namingAliasRecords -->23<!-- /count --> records today.
  Stellarium's 659 folk names are not ingested.

**An alias must have been published outside this repository.** Its purpose
is to keep resolving a string a user could have encountered elsewhere; a
string *our own build composed* has no external existence, so it gets no
alias and disappears with the composition that made it. The distinction is
provenance, not plausibility:

| String | Origin | Alias? |
|---|---|---|
| `Acrab B` | AT-HYG's own `proper` cell, on β² Sco | **yes** — published upstream |
| `Acrab C` | our own collision re-lettering, rewriting the above | **no** |
| `The-1 Ori C`, `3 Gem B`, `HIP 81702 Ab` | our build's composition (536 + 517 + 7,967 records) | **no** |
| `p Eridani B` | our promotion pass; AT-HYG has only `p Eridani` ×2 | **no** |

Worth stating because β² Sco shows both halves at once: AT-HYG ships
`Acrab B` on a star WDS calls component **C**, and our collision resolver
already rewrote that to `Acrab C`, so today's shipped display name is ours
layered on AT-HYG's mistake. The ladder keeps the upstream string
searchable, drops ours, and displays `β² Sco`.

`V/50`'s `name` column (`3Alp Lyr`, 3,157 rows) is read for its **Bayer
field only**, as the last tail of the Bayer union below IV/27A: a
designation an owned primary prints is shipped rather than left out, and V/50
reaches one star nothing above it does (π¹ Cnc). Its Flamsteed and
constellation fields add nothing the label merge and the designation
cascade do not already carry.

Nothing that resolves a search is lost by a demotion. That is the
invariant the parity gate ([§ 8](#8-parity--the-gate-on-any-naming-change)) enforces.

## 6. Rendering — glyphs everywhere, no fallback path

Unicode Greek + superscript digits render on every surface — typeahead
primary lines, chart-mode SVG labels, focus card — so the glyph policy is
**no ASCII fallback and no font-detection machinery**: the glyph the wire
carries is the letter, and nothing derives it from an abbreviation.

Two couplings the composer gets right, both latent bugs before it:

- **Render against `dc`, never the positional constellation.** The old
  runtime path read `entry.c`, and once `stellata-sp4q.2` made `c`
  IAU-positional that renamed ρ Aql to `ρ Del`. The composer takes
  `dc ?? c` explicitly; the positional constellation stays a membership
  attribute (hover line, focus-card Constellation row, `highlightCon`,
  chart centroids).
- **One composer, both sides.** `catalog.bin`'s name table carries the
  authority tiers — <!-- count:build-catalog/nameTableEntries -->722<!-- /count --> records, so first paint has names — and the
  runtime composes every designation below them off `search-index.json`
  through the same pure function, so the two cannot drift.

## 7. Curation seam

A committed override table, `data/naming/name_overrides.tsv`, mirroring
`data/simbad/wds_xids_overrides.tsv`: keyed on **SID** (frozen identity,
survives re-indexing, and a no-Gaia record has no source_id), columns
`sid`, `display_name`, `reason`, `source`. Applied after SID resolution,
before the name table is written; every row is a reviewable diff, and a
`sid` no record carries hard-fails the build rather than counting as an
applied override that displays nothing.

Expected to stay near-empty. It exists for review findings the authority
cannot express — today the three approved names whose authority rows key no
identifier their record holds (Albireo B, Kaewkosin, Maru) — not as a home
for folk names [§ 2](#2-authority--one-source-approves-names-everything-else-compiles-them) routes to aliases. A growing override file is a
signal the ingest is wrong, and its row count is pinned in build-counts so
growth is visible in review.

## 8. Parity — the gate on any naming change

A **naming parity ledger**, same discipline as [§ 6](/docs/catalog-driver.md#6-parity--the-gate-on-any-membership-change),
committed as a test fixture:

1. <a id="81-searchability-never-regresses"></a>**Searchability never regresses.** Every string that resolves a star
   today still resolves the same star. A displaced name becomes an alias or
   the gate fails. This is the hard invariant.
2. <a id="82-display-changes-are-enumerated"></a>**Display changes are enumerated, not counted.** Every record whose
   displayed name changes appears with old name and new name, reviewed once,
   then pinned; the tier that won, and the tiers it refused, are the record's
   [naming lineage](/scripts/catalog/naming/README.md#naming-lineage) rows.
3. <a id="83-tier-routing-counts-pinned"></a>**Tier routing counts pinned** in build-counts: records named per tier,
   IAU names matched / unmatched / unreachable, override rows, alias count,
   and the [§ 2](#2-authority--one-source-approves-names-everything-else-compiles-them) residual classes.
4. <a id="84-known-duplicate-display-names"></a>**`KNOWN_DUPLICATE_DISPLAY_NAMES` → 0**, and the constant retired: all
   three dissolved, `p Eridani` ×2 into `p Eri A` / `p Eri B` per the
   authority and both `The-1 Ori` collisions into correctly-rendered θ¹ Ori
   forms. The measurement it pinned covered the name table alone, so it is
   replaced by one over every COMPOSED label, catalogue-wide:
   `scripts/catalog/naming/naming-duplicates.tsv`, with a within-one-WDS-root
   assertion on top of it. The composer is injective given (naming anchor,
   component letter), so each survivor is two catalogue entries claiming one
   designation — a data finding, never a renderer concession. The cross-root
   Trapezium case is one: WDS root `05353-0524` is an Orion Nebula Cluster
   multiple whose only identified member is θ¹ Ori C, arriving as its
   component I, so the ladder refuses that root a base rather than asserting
   an identity the data does not support.
5. The frozen corpora (known-stars, sky-position, multi-star-regression)
   stay green; `known-stars.test.ts` is where a famous star silently losing
   its name surfaces.

## 9. Where it lives

The ingest, the normalisers, the record-side join, the composer and the
parity ledger are all `scripts/catalog/naming/` — read its README for the
implementation's own account, including the four things about the
record-side join that each cost a wrong name before they were pinned. The
component letter and the anchor a record composes against are
`scripts/catalog/companions/record-index/README.md`; the runtime's half is
`src/client/typeahead/README.md`.

Chart-mode glyph rendering and its system-level designation preference
(`stellata-jel8.6`) fall out of the composer and keep their own smoke.

Sequencing note: the ladder is independent of the driver swap
(`stellata-3bsf.4`) — it reads designations, whichever source produced them
— but its Bayer/Flamsteed tail and every label's spine backstop come from
`data/athyg/inherited-spine.tsv`, which is why the ingest keys HIP/HR/HD and
never `gaia_source_id` alone: **<!-- count:membership-manifest/membership.overlay.bright.no-entry -->114<!-- /count --> stars at V ≤ 3 have no
source_id-keyed overlay row**, against <!-- count:membership-manifest/membership.overlay.bright.entry -->64<!-- /count --> that do ([Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority)), and
those are exactly the stars the authority names.

**Dead patterns — do not rebuild:** composing a display string anywhere but
the composer; storing an ASCII Bayer convention as the canonical form;
parsing a Bayer string at runtime; rendering a designation against the
positional constellation; a curated table of folk names; an "also known as"
UI surface (a displaced string is either a designation, and belongs on the
identity line, or an invention, and belongs only in the alias index); a
guard that strips a component letter a composed base doubled — the base is
the ROOT anchor's designation and the canonical comp encodes the full path
from the root, so nothing doubles.

## 10. The catalogue boundary

How naming divides once the catalogue ends in the store
([architecture](/src/catalogue-interface/architecture/README.md#boundary-stages);
owner, 2026-12-30). Until the composer leaves the generator, the sections above
describe where the code runs.

**The catalogue publishes designations and no preference among them.** Each
is a structured row with its source
([`identifiers`](/src/catalogue-interface/schema/README.md#identifiers)).
Each choice has one owner:

| Choice | Owner | Rule |
|---|---|---|
| which object a designation belongs to, and which one Bayer, Flamsteed and Gould designation is the object's own | the catalogue, with lineage (the authority pass's own rows are stellata-hooj.46.7's) | the evidence rules of [§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it), the label merge, and [the record-side join](/scripts/catalog/naming/README.md#the-record-side-join) |
| which of an object's several approved names, HD numbers or HR numbers is preferred | the composer | approved names: the shortest, ties by code-unit order; HD and HR: the lowest number |
| which namespace displays, and the order a list reads in | the composer | below |

**The viewer has two orders.** The label takes the first hit of
[§ 3](#3-the-ladder). The focus card lists every designation the star carries
(`starDesignations`): name, Bayer, Flamsteed, Gould, GCVS, HR, HD, HIP,
Gliese, Gaia DR3, with several HD or HR numbers in numeric order, less the
label heading the card and a GCVS name in Bayer form (`bet Per`). They differ
in two places: the label takes HIP before HD before HR, and a Flamsteed
number before a Latin Bayer letter. Both are Stellata's convention; no
authority ranks one catalogue's designation over another's.

**Naming lineage keeps the decisions about designations**: the constellation
one is named for (`dc.*`), the component the authority attributes it to
(`letter.stated`, keyed on the attribution rather than on a label showing it)
and a letter yielded to WDS (`letter.yielded-to-wds`). The `name.*` codes,
`letter.sibling-owns` and `letter.borrowed` describe a label, so they leave
with the composer. A label is a pure function of the stored rows, so a viewer
command reruns the composer to say why one star reads as it does: the winning
tier, the tiers it beat, the borrowing rule and anchor, and the letter's
source. It lands before those codes go. The parity ledger, the duplicate list
([§ 8](#8-parity--the-gate-on-any-naming-change)) and the per-tier counts
become the viewer's.

**Each exporter decides how to build what its consumer needs.** The search
index's exporter writes the structured designations, and the browser composes
labels and the search corpus from them. Composing either in the exporter
instead is a change to that artefact alone, open once the switchover no
longer holds it byte-identical.

**The composer leaves the generator between the switchover and the deletion
of the old path, directly before the deletion**: earlier edits code the
deletion removes, and after it the catalogue may import no viewer code. Until
then one copy of the composer serves both paths.
