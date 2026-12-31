# Catalogue driver — Gaia-native membership + classic-ID label overlay

The contract governing how catalogue membership, identifiers, and
per-field values are sourced once AT-HYG is retired as the driver.
Astrometry and distances left AT-HYG earlier (direction cascade +
distance stack, `docs/science-catalog-ingestion.md`); this document
covers everything else. The decision record — audit empirics, per-child
traceability, phase sequencing — lives in bd (epic `stellata-3bsf`,
design gate `stellata-3bsf.1`). External tables verified against
VizieR TAP 2026-07-27; [§ 5](#5-per-field-cascades-and-rescue-tiers)'s value sources (I/360 GSPC, I/259, SIMBAD)
verified against VizieR/ESA TAP and SIMBAD 2026-08-14
(`stellata-3bsf.21`). The naming-authority ladder (proper/Bayer
display names, search aliases) is `docs/star-naming.md`.

## 1. The driver model

Three concerns AT-HYG conflated are separated:

```
membership(floor) = INHERITED SPINE ∪ MAGNITUDE PULL(floor)
labels            = classic-ID overlay (frozen CDS joins) + spine backstop
fields            = per-field source cascades keyed on gaia_source_id
```

- **Inherited spine** ([§ 3](#3-the-inherited-spine)): a frozen, committed enumeration of every
  AT-HYG-derived record in the final AT-HYG-driven build. After the
  swap the spine file is data; AT-HYG the catalogue is not consulted.
  Its retirement has since replaced this term with the primaries-derived
  membership of [§ 3.1](#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries): the record build walks the manifest, and the spine
  is the parity baseline plus the generator's merge-decision input.
- **Magnitude pull**: the Gaia-native `V ≤ floor` union term, built by
  `scripts/catalog/membership/magnitude-term/`. It ships **on, at `V ≤ 11`**
  — one constant, `MAGNITUDE_FLOOR_V`; `null` would make membership exactly
  the primaries. Changing it re-cuts the catalogue with no other edit;
  deepening past `V ≤ 11` is a re-pull, not a redesign. The manifest's `term`
  column says which side admitted each row, `sol` marking the Sun's, which
  neither lists.
- Classic stars fainter than any floor (Proxima V = 11.1, the faint
  Gliese tail) ship forever because the membership term never drops on
  magnitude — the "classic rescue tier" IS that term.

Membership is **not** derived by re-binding the classic catalogues to
Gaia: the frozen cross-walks cannot reproduce a `gaia_source_id` for
11,731 rows AT-HYG matched by routes we cannot replay, and re-deriving
them positionally is forbidden (source-ID anchoring, never position).
The spine enumerates them for now. [§ 3.1](#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries) measured what those rows are —
zero records that exist on AT-HYG's authority alone, and bindings
SIMBAD's frozen cross-IDs corroborate on 11,697 — and settles the
primaries-derived membership term that retires the spine.

Companion promotion (`multiples.tsv` secondaries) is
driver-independent and unchanged; only its anchor records re-derive
fields.

## 2. Identifier sources — frozen CDS files, not live SIMBAD

Per [Frozen external data](/data/README.md#frozen-external-data), the build never touches
the network; live SIMBAD/VizieR resolution is **rejected** for the
identifier spine (unreproducible, unauditable, component-level
cross-IDs churn). SIMBAD supplies enrichment values only (sp_type, WDS
cross-IDs, and [§ 5](#5-per-field-cascades-and-rescue-tiers)'s bibcoded bottom-of-cascade value tiers) — never
identity. From a frozen pull it may attest a **label value** a record already
carries, never supply one: a Flamsteed number, under the rule IV/27A bounds
([Which SIMBAD numbers are Flamsteed numbers](/scripts/catalog/simbad/README.md#which-simbad-numbers-are-flamsteed-numbers)). A label keys no
record, so this hands SIMBAD no identity. The authoritative source per identifier:

| Source | CDS/ESA id | Rows (TAP) | Supplies | Citation |
|---|---|---|---|---|
| Tycho-2→DR3 cross-walk | `gaiadr3.tycho2tdsc_merge_best_neighbour` | 2,518,330 (in-tree) | TYC → `gaia_source_id` | already `data/gaia/gaia_dr3_tyc_xmatch.tsv` |
| HIP→DR3 cross-walk | `gaiadr3.hipparcos2_best_neighbour` | <!-- count:classic-id-overlay/hipXmatchEntries -->99,525<!-- /count --> (in-tree) | HIP → `gaia_source_id` | already `data/gaia/gaia_dr3_hip_xmatch.tsv` |
| Tycho-2 HD identifications | `IV/25/tyc2_hd` | <!-- count:classic-id-overlay/tyc2HdRows -->353,527<!-- /count --> | HD ↔ TYC (with `n_HD`/`n_TYC` ambiguity flags) | [Fabricius 2002a](/data/papers/index.md#fabricius2002a) |
| Cross index | `IV/27A/catalog` | 3,690 | Bayer + Flamsteed ↔ HD/HIP | [Kostjuk 2002](/data/papers/index.md#kostjuk2002) |
| Bright Star Catalogue 5th rev. | `V/50/catalog` | <!-- count:classic-id-overlay/bsc5Rows -->9,110<!-- /count --> (9,096 with HD) | HR ↔ HD | [Hoffleit 1991](/data/papers/index.md#hoffleit1991) |
| CNS5 | `J/A+A/670/A19/cns5` | <!-- count:classic-id-overlay/cns5Rows -->5,909<!-- /count --> (VizieR table as corrected 2023-12-13; the paper counts 5,931 objects) | GJ ↔ Gaia EDR3 source_id ↔ HIP, component letters | [Golovin 2023](/data/papers/index.md#golovin2023) |
| Hipparcos main (V slice) | `I/239/hip_main` | 118,218 | printed Johnson V (`Vmag`) for the bright/printed tier | [ESA 1997](/data/papers/index.md#esa1997) |

Caveats verified at the gate:

- **IV/27A as served by TAP is the Bayer/Flamsteed-bearing subset**
  (3,690 rows; HR 8832 absent). Used for nothing else — HR routes via
  V/50, HD via IV/25, HIP natively. It is the Bayer/Flamsteed source
  for the **V > 6.5 tail only**: the naming gate adopted the IAU
  WGSN naked-eye catalogue as the primary designation source, since it
  ships the Greek glyph natively
  ([§ 2](/docs/star-naming.md#2-authority--one-source-approves-names-everything-else-compiles-them)). IV/27A's own ASCII conventions
  and its 111 GCVS-style contaminants are normaliser inputs there,
  never a stored form.
- **CNS5 beats hand-rolling Gliese**: modern, curated, carries
  GJ ↔ Gaia EDR3 (same source_id space as DR3) ↔ HIP directly, plus
  component structure. V/70A (CNS3, `data/gliese/`) supplies values and
  positions and attests GJ numbers; no star is admitted on it alone. **CNS5 is
  volume-limited to 25 pc**, which bounds it to ~62% of AT-HYG's `gl`
  labels (measured at ingest, 2026-07-28): 91% of the 1,126 misses lie
  beyond 25 pc (median 31 pc, p90 89 pc), in the Gliese-Jahreiß / NLTT
  supplement numbering CNS5 does not enumerate. Those labels come from the
  spine backstop, not a second Gliese source. Only the keyed/covered pair
  behind that ~62% is pinned in build-counts — the distance figures are
  derived prose, so recompute before gating on them
  ([Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority)).
- V/50's 14 HD-less HR entries are non-stellar (novae/SNe, four
  clusters, M 31): out of scope by class, pinned as an exact set in
  the parity ledger's gates.

The frozen files landed in `data/classic-ids/` (plus the `I/239` V slice
in `data/hipparcos/`), joined into a source_id-keyed overlay by
`pnpm run build:classic-ids`. **The overlay covers 62–96% of AT-HYG's
labels per identifier and has no row at all for <!-- count:membership-manifest/membership.overlay.bright.no-entry -->114<!-- /count --> stars at
V ≤ 3**, against <!-- count:membership-manifest/membership.overlay.bright.entry -->64<!-- /count --> it does carry — Gaia saturates near G ≈ 3, so a source_id-keyed table
structurally cannot carry Vega, Sirius or Betelgeuse. The spine backstop
in [§ 1](#1-the-driver-model) is therefore load-bearing for a double-digit fraction of every
identifier, not a rare fallback: label parity ([§ 6.2](#62-label-parity)) is a property of
overlay ∪ spine and can only be gated once the spine ships.
Per-identifier figures and the three structural bounds behind them:
[Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority).

## 3. The inherited spine

One committed TSV (`data/athyg/inherited-spine.tsv`, LFS), generated
**once** by a one-shot script from the final AT-HYG-driven build plus
the AT-HYG CSV, then frozen. **<!-- count:inherited-spine/rows -->313,257<!-- /count --> rows**, one per AT-HYG-derived
record (shipped 2026-07-28; `scripts/catalog/spine/`):

```
tyc  hip  hd  hr  gl  flam  bayer  proper  gaia_source_id
ra  dec  dist  mag  ci  spect  rv  pm_ra  pm_dec
pos_src  dist_src  mag_src  rv_src  pm_src  spect_src
```

- The identifier columns carry the values the **build resolved**, not the
  raw cells: `gaia_source_id` has been through the native → HIP-cross-walk
  precedence and both binding gates; the three `multiples.tsv` HD-only
  primaries carry their backfilled HIP + source_id; and ξ UMa B carries its
  own Gaia source_id, resolved by the build the file was frozen from. That is what makes each record's designation
  set — and so its SID — identical by construction. Every other column is
  the AT-HYG cell verbatim.
- `gaia_source_id` is empty on 1,371 rows (the no-Gaia residual). Ids are
  DR3-namespace; under DR4 they remain valid designations and bridge
  via SID DR-reconciliation ([§ 6](/docs/sid.md#6-gaia-data-release-reconciliation)) — the spine never
  rewrites.
- **No printed column reaches a shipped value.** The record build walks
  the manifest, so no [§ 5](#5-per-field-cascades-and-rescue-tiers) cascade bottoms out here. `pm_ra` / `pm_dec`
  shipped against a need that never arose — the LMC override's bulk-PM gate
  is fed from the direction cascade and the PM rescue, never from this
  file — and stay because a frozen artifact cannot lose a column either.
  [Where each column comes from](/scripts/catalog/spine/README.md#where-each-column-comes-from)
  owns the column list.
- There is no separate keep-list file: no-Gaia rows are ordinary
  spine rows with an empty `gaia_source_id`.
- Per-column counts are pinned in build-counts, and asserted against the
  **committed** file rather than a regeneration: the spine is a snapshot of
  a build that no longer exists after the swap, so a rebuild-and-diff gate
  would demand rewriting the one file whose purpose is to stop moving. The
  file's byte length + sha256 are pinned in test source instead, and two
  parity gate holds it to the build it stands in for: every spine row resolves
  to one manifest row, whose designation multiset is then held against the
  built artifacts
  ([Parity is the manifest's gate now](/scripts/catalog/spine/README.md#parity-is-the-manifests-gate-now)).
  `data/athyg/README.md` documents it as *generated provenance
  data* (source: AT-HYG v3.3 final build, dated), distinct from the
  upstream CSV, which stays committed but leaves the build's input
  set.

Sol is an AT-HYG row (`id` 1, addressable only by `proper = "Sol"`), so it
is a spine row like any other — no hand-emitted special case.

### 3.1 Retiring the spine — the membership rule, measured against the primaries

Measured 2026-09-04 by `pnpm run audit:spine-primaries`
(`scripts/catalog/spine/primaries-audit.ts`). **Every figure in this section
comes from that one command**, and `--out=<dir>` writes the rows behind each
of them — including the per-row `attestation.tsv` backing each "attested by"
count. The exceptions are the post-admission counts and the binding classes
under *The rule* below, which `pnpm run build:membership` prints and
`scripts/catalog/membership/membership-manifest-expected.json` pins. The
retirement turns on whether a record can exist without AT-HYG's say-so, so the
measurement is per spine row against the frozen tables of [§ 2](#2-identifier-sources--frozen-cds-files-not-live-simbad)
plus Tycho-2 `I/259`, Gliese `V/70A`, HIP2, the WGSN tables and the two DR3
best-neighbour walks — never against the overlay's post-join columns, which
under-state it: a designation can attest a record that has no source_id to
key an overlay row on. The audit is also the one thing outside CI that still
reads `data/athyg/athyg_33_classic_ids.csv`, for the HD-provenance split
below and nothing else: characterising AT-HYG's own defect needs AT-HYG's own
file, and the instrument is off the `build:catalog` path, so this does not
put the CSV back in the input set [§ 3](#3-the-inherited-spine) removed it from.

**Record residual: zero.** Every one of the <!-- count:inherited-spine/rows -->313,257<!-- /count --> rows carries at least
one classical designation a primary publishes — hd 293,326 in IV/25 + 1 in
I/239's own HD column · hip 117,652 in I/239 · hr 9,013 in V/50 · gl 1,994 in
CNS5 + 1,153 in V/70A · Bayer 1,522 via IV/27A · Flamsteed 2,596 via IV/27A +
8 via WGSN ·
proper 445 WGSN + Sol. No record exists on AT-HYG's authority alone, so the
retirement is a re-keying, not a rescue. That also settles the Gliese
question the retirement raised: **no** `gl` cell is unsourced,
CNS5 and V/70A between them carrying all <!-- count:inherited-spine/nonEmpty.gl -->3,147<!-- /count -->, including the 1,396 in the
`GJ 3xxx` / `4xxx` / `9xxx` supplement bands.

Two **label** residuals remain, 166 rows in all, one unsourced cell each:
**120** Flamsteed cells; and 46 proper names, now `data/naming/eponyms.tsv` and `name_drops.tsv`
less the 3 component-letter names that compose. The HDE pair the first audit
reported was 2: re-slicing `data/hipparcos/hip_main_vmag.tsv` with I/239's
own `HD` column attests HD 330122 for HIP 78091 (`hd:i239`), and the HD
extension's own position attests HD 336196 for HIP 90265
([Crossed HD numbers](/scripts/catalog/classic-ids/crossed-hd/README.md#crossed-hd-numbers)). An
unsourced cell leaves the record onto the [§ 6.2](#62-label-parity) label
ledger (`data/membership/label-drops.tsv`). Of the 120 Flamsteed cells — 119 once the label merge
corrected HD 85762's 8 to IV/27A's 9 Sex — IV/27A, the whole 3,690-row VizieR
table, publishes none, and SIMBAD's frozen identifier pull
(`data/simbad/simbad_idents.tsv`) attests 116 under the Flamsteed rule
([Which SIMBAD numbers are Flamsteed numbers](/scripts/catalog/simbad/README.md#which-simbad-numbers-are-flamsteed-numbers)). The
<!-- count:membership-manifest/membership.label-drop.flamsteed-unattested -->3<!-- /count --> the rule refuses — `1 Ara`, `11 Sgr`, `18 UMi` — drop as
`flamsteed_unattested`, each on `data/membership/flamsteed-refusals.tsv`
with IV/27A's evidence (measured 2026-11-16).

**A Flamsteed cell is checked by value; a Bayer cell only by star.** The
number in the cell has to be the number IV/27A or WGSN publishes for that
HD/HIP — which is why the count is 120 and not the 116 a star-level check
gives. The four it separates are stars those tables do list, under something
else: HD 85762 carries Flamsteed 8 where IV/27A publishes **9 Sex**, and
HD 91369 / HD 141652 / HD 159217 carry a Flamsteed number against an IV/27A
row that gives only a Bayer letter. Re-derive by joining
`data/membership/label-drops.tsv`'s `flamsteed_unattested` rows to
`data/classic-ids/cross_index.tsv` and `data/iau-wgsn/wgsn_designations.tsv`
on `hd` / `hip`: three survive there, and HD 85762 is the fourth, already
corrected by the label merge and so absent from the ledger. Bayer cells are
not compared that way — HYG's `Alp-1` and IV/27A's `alf01` meet only through
the naming ladder's
normalisers (`docs/star-naming.md`), so 1,522 means "IV/27A publishes a
Bayer designation for this star", not "for this letter". Every Bayer-bearing
row clears that bar; whether it clears the stricter one is wgp3's to
measure, not this gate's.

**Identity: 11,731 bindings only AT-HYG asserts, 11,697 of them
corroborated by SIMBAD and the other 34 by review.** Against the raw
pre-gate walks the spine's `gaia_source_id` agrees on 300,155 rows
(tyc 200,422 · tyc+hip 97,148 · cns5 842 · hip 786 · other combinations
957) — the CNS5 walk reading the five `gl:` bridges of
`data/sid/sameas-overrides.tsv`, so its `GJ 9140` row answers for
`Gl 157.1`; no walk reaches 11,721 and a walk contradicts 10.
Those 11,731 are the source_ids AT-HYG obtained through routes we cannot
replay, and dropping them was the proposed route. Measured, they need no
dropping: the frozen sp_type pull asked SIMBAD under each spine id, and on
**11,697** the object SIMBAD holds under that id carries the record's own
TYC, HIP or bare GJ number — the across-release cross-ID adjudication [§ 5](#5-per-field-cascades-and-rescue-tiers)'s
widening ladder already relies on, here applied as corroboration of a
binding rather than as its source. SIMBAD is still no identity source: it
confirms a binding AT-HYG made, it never makes one. The remainder is **34**
rows: 16 where SIMBAD's object carries a different designation — 15
fractional `Gl nnn.n` supplement numbers whose SIMBAD entry reads a
`GJ 9xxx` renumbering CNS5 does not carry, and HD 151054, where SIMBAD's
object carries TYC 8725-299-**2** against the spine's `-1` — 12 where SIMBAD
holds no object under the id (six are the DR2 ids of
`data/athyg/stale_gaia_source_ids.tsv`), 6 where the object carries no
cross-id to compare. **Disposed 2026-09-06, all 34 kept**
(`data/membership/binding-review-dispositions.tsv`, one row each with its
basis and the measured evidence): 11 on the record's own Tycho-2 position
against the Gaia source, every one within 0.65″ at matching brightness —
HD 151054 among them, at 0.03″, IV/25 giving the HD to component `-1`; 17
on V/70A's B1950 position and proper motion, re-sliced into
`data/gliese/gliese_v70a.tsv` for the purpose, the proper motions agreeing
to a few per cent in size and direction where the 1991 trigonometric
parallaxes do not; 6 on SIMBAD holding the id as `Gaia DR2` with the
record's own TYC / GJ on that object. Zero drops. Every one of the 11,731
carries a HIP, HD, HR or GJ, so none is SID-keyed on its Gaia id and no
outcome here moves a canonical key. The remaining 1,370 rows carry no
`gaia_source_id` at all, and split on whether a raw walk would supply one:
**233** where one would and **1,137** no walk reaches. With Sol that accounts
for all <!-- count:inherited-spine/rows -->313,257<!-- /count -->. **233 is the walk-only figure**: the manifest no longer copies
the column but derives it, and the derivation's fourth source — SIMBAD's
frozen cross-IDs — takes the fills to 940 ungated and 791 through both gates,
leaving 576 derived refusals that ship designation-keyed on the [§ 5](#5-per-field-cascades-and-rescue-tiers) tiers. The
binding's authority is the membership stage's own `binding.*` codes
([The spine side](/scripts/catalog/membership/README.md#the-spine-side)), not this audit's
identity bullet, which measures the frozen column.

**Additions: the primaries admit ~64k records the spine lacks, and 55,008 of
them are one upstream defect.** Every figure in this paragraph is counted per
primary, before the grouping and admission *The rule* below applies; what ships
is the admitted records below, and that paragraph reconciles the two. IV/25 numbers
**60,344** Tycho-2 stars no
spine row carries (a further 394 HD numbers, on 393 TYCs, land on existing
records). AT-HYG's version notes take HD "from HYG if known, otherwise
Tycho-2" through the [Fabricius 2002a](/data/papers/index.md#fabricius2002a) link table — IV/25 itself — yet of its
Tycho-2-sourced HD rows 198,130 carry a six-digit number and **74** a shorter
one, against 53,956 / 44,899 for its HYG-sourced rows. AT-HYG publishes no
per-row HD provenance, so that split reads "descends from HYG" off the `hyg`
id its own CSV carries; a row whose HYG entry simply had no HD therefore
counts as HYG-sourced, which blunts the split rather than manufacturing it.
AT-HYG's link dropped every HD below 100,000 that HYG had not already
supplied: the spine's IV/25 coverage reads 45.0% below HD 100,000
(44,880 of 99,788) against 97.9% at or above it (248,389 of 253,731), and
55,008 of the 60,344 sit below it. The cohort is ordinary Tycho-2 — 60,324
have a Tycho-2 row, 55,873 a DR3 best-neighbour, 20 an ambiguity flag, and
56,955 of them read VT 8–10. The other 5,336 (HD ≥ 100,000, largely HDE) are
stragglers of AT-HYG's merge. Three smaller cohorts: **566 I/239 HIPs** (312
with a HIP2 solution, 252 with a DR3 best-neighbour, 123 named by a Tycho-2
row); **3,362 CNS5 rows** — its own
`GJ 10001`–`13459` census numbering, 2,848 with a DR3 id, none with a HIP:
the 25 pc volume AT-HYG has no Tycho-2 row for (a further 320 CNS5 rows land
on records the spine already carries); and **89 V/50 + 90 IV/27A
rows** (overlapping) that are the secondary components of bright doubles
AT-HYG v3.3 omitted by its own policy — Castor B (HR 2890), Acrux B
(HR 4731), 14 Lyn B (HD 49619), Alnitak's HR 1949. The audit reports the
V/50 side as 103, which is those 89 plus the catalogue's 14 non-stellar
entries (novae/SNe, four clusters, M 31) it prints as `HD-less`; those 14
are out of scope by class and are never records. Most of those components
already ship as promoted
`multiples.tsv` records; theirs is `stellata-3bsf.39`'s attribution problem,
not a membership one. Bright stars genuinely absent are few: β Phe
(HIP 5165), ξ Tuc (HIP 1902).

**The rule.** Membership is the set of stars a frozen primary names by a
classical designation — HD (IV/25, V/50, I/239's HD column), HR (V/50),
Bayer / Flamsteed (WGSN, IV/27A), HIP (I/239), GJ (CNS5, V/70A), IAU proper
name (WGSN) — keyed on that designation, with a `gaia_source_id` **derived**
from the TYC and HIP cross-walks, CNS5 and SIMBAD's frozen cross-IDs through
the [§ 4](#4-how-hd-reaches-gaia) gates, or settled by a committed review disposition where the sources
disagree with each other or reach nothing at all
([The four sources, in precedence order](/scripts/catalog/membership/binding/README.md#the-four-sources-in-precedence-order)).
That
is AT-HYG's *stated* selection rule reproduced from the primaries. AT-HYG's
*realised* membership is that rule minus its link defect and merge drops, and
reproducing the realised set
would freeze a defect into a second spine — so the additions ship, each on
a [§ 6.1](#61-record-parity) ledger row under a closed reason enum: `admitted:hd_link_gap` ·
`admitted:hd_omitted` · `admitted:hip_omitted` · `admitted:cns5_census` ·
`component:<anchor>`. The audit's cohorts above (55,008 / 5,336 / 566 /
3,362) are counted per primary, before grouping and admission.
`pnpm run build:membership` (measured 2026-09-29) groups one star's items
across primaries and **admits a group only on designations no record already
answers to** — a designation on two records keys no SID ([§ 4.1](/docs/sid.md#41-same-as-equivalence-graph)),
so attaching one another record holds would cost that record its key. The claim
set is the spine's after the label merge and grows as each group is admitted,
so an earlier addition blocks a later one exactly as a spine row does. That
lands its records under four reasons — `hd_link_gap` · `hd_omitted` ·
`hip_omitted` · `cns5_census` — and ledgers **<!-- count:membership-manifest/membership.component -->337<!-- /count -->** groups as
`component:<anchor>`, not as records. They are not the ~90 bright-double
secondaries above, which reach the manifest as HD-addition records or as second
HD numbers on spine TYCs: five are the second of such a pair with neither
component on the spine — HD 23068, 37703, 45900, 63846, 86269, which IV/25
flags `n_tyc > 1` and which would otherwise have minted `gaia_dr3:`-keyed
SIDs, one of them keyless — and the rest are the second Tycho-2 entry of a
pair Tycho-2 resolved whose HD (and, through Tycho-2's `hip` column, HIP) a
spine record already carries. The per-outcome table, the two
source-left-empty outcomes (105 + 13), the order that decides which of two
groups takes a contested designation, and the admission rule in full:
[The additions](/scripts/catalog/membership/additions/README.md#grouping-and-admission). An addition then
walks the [§ 5](#5-per-field-cascades-and-rescue-tiers) cascades like any row, and one no owned parallax or V reaches
parks on the existing ledger under the existing codes — Tycho-2 publishes no
parallax, so most of the ~4.5k with neither a DR3 neighbour nor a HIP park,
as do CNS5's 514 without a DR3 id, which no V tier reaches. Identity rides
on the manifest's `binding` column
([its classes](/scripts/catalog/membership/README.md#columns)); at the swap it
held `crosswalk_gated` 358,472 (a TYC, HIP or CNS5 candidate through the gates) ·
`simbad_corroborated` 16,616 (SIMBAD's source for the record's own
designation, through the gates) · `reviewed` 53 (a disposition row's value) ·
`none` 1,779 (derived refusals, Sol, and additions the derivation cannot
bind) — spine rows and additions through the one derivation. The review queue is
`data/membership/binding-review.tsv`, with its dispositions beside it. The swap itself was 63,672 mints,
zero retirements, zero reinstatements; deriving the binding then retired
**8** Gaia-keyed ledger rows with a successor each — AT-HYG had carried the
Gaia source as a row of its own beside the HIP record it belongs to, and the
derived binding joins the two classes, which is a merge under [§ 7](#7-identity-and-ordering-rules)
(`merge` events in `data/sid/events.tsv`).

**The replacement parity gate.** The spine could not be regenerated ([§ 3](#3-the-inherited-spine))
because it snapshots a build that no longer exists; the primaries-derived
membership is a pure function of committed inputs, so it can be, and that
is what replaces the byte guard with a regenerate-and-diff. The swap emits a
committed **membership manifest** (`data/membership/membership-manifest.tsv`,
the spine's <!-- count:inherited-spine/rows -->313,257<!-- /count --> rows less the one folded, plus the admitted additions) — one
row per admitted record: admitting designations, route, source_id and its
provenance class — regenerated in CI and diffed like
`classic_id_overlay.tsv`. Those counts are sums of the membership stage's
`membership.admit.*` and `membership.fold` codes in
`scripts/catalog/membership/membership-manifest-expected.json`, which the gate
pins — so read them there rather than from any prose restating them. Columns
and sort order: [Columns](/scripts/catalog/membership/README.md#columns). The gate
asserts three things: (i) every row of the 2026-07-28 spine maps through its
designation class to exactly one manifest row — the same SID — or to a [§ 6.1](#61-record-parity)
drop row; (ii) every manifest row absent from the spine is on the additions
ledger under a reason above; (iii) the built catalogue's designation multiset
equals the manifest's, over every manifest row less the [§ 6.1](#61-record-parity) parks. A fourth
assertion holds the admission rule itself: no designation an addition carries
sits on a second manifest row, which is what says every mint keys `hd:` /
`hip:` / `gl:` rather than falling through to a Gaia id. The frozen spine stays
committed as the baseline (i)
and (ii) read **and as the generator's input**: it is the one record of
AT-HYG's merge decisions — which designations name one star — that no primary
supplies, so `build:membership` reads it for those, applies the corrections
review found (`data/membership/spine-corrections.tsv`, the only curated file
that can reach a merge decision) and re-keys every row on
the designations the primaries publish; its `gaia_source_id` column is read
only to diff the derived binding against, and `build:classic-ids` does not read
it at all. The record build's own label merge retires with the swap: labels and
membership come from one join, and `readStars` reads the manifest's cells as
final, so there is no second designation set to flip against. The merge itself
runs in `build:membership`, keyed on the DERIVED binding rather than the frozen
cell, and writes `label_flips.tsv` — one producer, and the label-parity ledger
of [§ 6](#6-parity--the-gate-on-any-membership-change). After the swap release the baseline becomes the previous manifest, and
the gate is the ordinary regenerate-and-diff every other derived artifact
already has.

### 3.2 Retiring the spine's consumers — per column, per consumer, in order

The retirement of the file itself: which consumer reads which column, what
owned source replaces each, and the order they leave in. Measured 2026-09-20
by `pnpm run audit:spine-primaries` and `pnpm run audit:spine-associations`
([The association audit](/scripts/catalog/spine/README.md#the-association-audit)); the consumer
list is every importer of the spine codec in the tree, not the prose's.

**The one thing to replace is the association, not the values.** [§ 3.1](#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries)
attests every identifier value to a primary. What the spine adds is that
*these* values name *one* star — and the primaries publish most of those
links too: IV/25 TYC↔HD · Tycho-2's `hip` column TYC↔HIP · I/239's `HD`
column and IV/27A HIP↔HD · V/50 HR↔HD · CNS5's `hip` GJ↔HIP · V/70A's `HD`
column GJ↔HD. Over the 312,280 rows carrying two or more of
`tyc`/`hip`/`hd`/`hr`/`gl`, those columns connect every identifier on all
but **315**; adding the two witnesses the binding derivation already trusts —
the Gaia best-neighbour walks naming one source, and SIMBAD's frozen
cross-IDs under that source — leaves **134** rows whose association only
AT-HYG makes. Both witnesses key on `tyc`, `hip` and `gl` alone, so the `hd`
and `hr` rows below carry the `published` verdict unchanged rather than one
the witnesses reached; `simbad_idents.tsv` carries each object's HD beside
its HIP, so a witness reading it would reach them. Those 134 are the **connectivity**
residual — rows whose cells nothing but AT-HYG joins — not the whole
merge-decision surface, which the next paragraph widens. Over the corrected
rows each carries one unlinked cell, and
`build:membership` settles each on the rule that decides that cell elsewhere
or on a reviewed disposition
([Settling an unlinked cell](/scripts/catalog/membership/merge-derivation/README.md#settling-an-unlinked-cell)):

| Pattern | Settled by a rule | Settled by a disposition |
|---|---|---|
| `gl` off a TYC+HIP row (no HD) | <!-- count:membership-manifest/membership.merge.unlinked.gl.not-shipped -->32<!-- /count --> an earlier rule already relabelled (the label merge's CNS5 renumberings and A/B swaps of Gl 150.1, 421 and 563.2; the derived-only moves of GJ 1150, 854, 369 and 4231); <!-- count:membership-manifest/membership.merge.unlinked.gl.cns5-source -->2<!-- /count --> by CNS5's row for the record's source; <!-- count:membership-manifest/membership.merge.unlinked.gl.v70a-position -->77<!-- /count --> by the [positional witness](/scripts/catalog/membership/positional-witness/README.md) against the record's own Tycho-2 entry; <!-- count:membership-manifest/membership.merge.unlinked.gl.leaves.cns5-other-star -->8<!-- /count --> leave the record, CNS5 giving the number to another star | <!-- count:membership-manifest/membership.merge.unlinked.gl.disposed -->4<!-- /count --> stand, V/70A's position being the slip; <!-- count:membership-manifest/membership.merge.unlinked.gl.leaves.disposed -->8<!-- /count --> leave the record, V/70A's motion and brightness being another star's |
| `hip` with a GJ only | — | Gl 863.1A / HIP 111293: the pair's number, which Hipparcos measured as one star and Gaia DR3 resolves into two 2-parameter sources 0.44″ apart; it ships on the primary |
| `hd` off TYC+HIP | <!-- count:membership-manifest/membership.merge.unlinked.hd.not-shipped -->1<!-- /count --> already off the record: HD 96600 on HIP 54335 as another HIP's ([The unattested labels leave the row](/scripts/catalog/membership/label-attestation/README.md#the-unattested-labels-leave-the-row)) | — |
| `hr` off TYC+HIP+HD | <!-- count:membership-manifest/membership.merge.unlinked.hr.v50-pair -->1<!-- /count -->: HR 4401, which V/50 pairs with the HD 99104 the record ships | — |
| `hip` off TYC+HD+HR+GJ | — | HIP 55203 on ξ UMa A: the pair's number, Hipparcos's V 3.79 being A and B together; I/239 and IV/27A give its HD to B, SIMBAD the HIP to the system ([The identifier columns are read, never re-derived](/scripts/catalog/spine/README.md#the-identifier-columns-are-read-never-re-derived)) |

The two `hip` rows are the <!-- count:membership-manifest/membership.merge.unlinked.hip.blend -->2<!-- /count --> of `membership.merge.unlinked.hip.blend`.

**Connected is not unique, so the 134 is not the whole surface.** Tycho-2's
own `hip` column gives 5,961 spine HIPs (the sum of the `membership.merge.pair.*`
codes; the pull keeps every entry a manifest HIP names, [The request set](/scripts/refresh/tycho2/README.md#the-request-set)) to two entries of a resolved pair, so a row carrying either entry
connects, and only the spine says which entry is the HIP's record. The
primaries disagree with it there: IV/25 gives the HD to the other entry on 451
(a one-off measurement over the uncorrected spine, 2026-11-14, not
regenerated), while over the
corrected rows HIP2's carried position falls on the spine's entry alone for
<!-- count:membership-manifest/membership.merge.pair.hip2.confirmed -->5,634<!-- /count --> and on the other entry alone for the
<!-- count:membership-manifest/membership.merge.pair.hip2.moves -->300<!-- /count --> the rule moves (plus the one move onto another record).
Where the position names no single entry, Gaia's two cross-matches put the
HIP's source on the spine's entry for <!-- count:membership-manifest/membership.merge.pair.confirmed -->1<!-- /count -->, on the other entry for the
<!-- count:membership-manifest/membership.merge.pair.moves -->1<!-- /count --> the rule moves (and the <!-- count:membership-manifest/membership.merge.pair.review.gate-refused -->0<!-- /count --> the binding gates and <!-- count:membership-manifest/membership.merge.pair.review.simbad-refused-move -->0<!-- /count --> SIMBAD contradict that no
disposition settles yet, below), and on no single entry for the rest. The
rule (the owner's, 2026-11-14, reordered 2026-12-13): **HIP2's position
decides, else Gaia, else review** — the one entry HIP2's position falls on
takes the HIP and its HD, or where it names none, the entry the HIP's own
Gaia source sits on; with no such entry, or where the binding gates or
SIMBAD's TYC→HD cross-identification contradict the move, the row is queued and the spine's choice ships meanwhile
([The pair rule](/scripts/catalog/membership/merge-derivation/pair-rule/README.md#connected-is-not-unique--the-pair-rule)).
The cells a primary fills where the spine row leaves them empty, and the filled
cells a primary's link fills with other values, are on the same surface. `build:membership` applies the pair rule
([Applying the pair rule](/scripts/catalog/membership/merge-derivation/pair-rule/README.md#applying-the-pair-rule)),
the derived-only fills and moves, the GJ renumberings and the unlinked
departures ([Merge derivation](/scripts/catalog/membership/merge-derivation/README.md)), and writes
the moves and whatever is undecided to
`data/membership/merge-divergence.tsv`, counts pinned under
`membership.merge.*` ([The divergence ledger](/scripts/catalog/membership/merge-derivation/README.md#the-divergence-ledger)).

**Per column.**

| Column | Readers today | Owned replacement | Child |
|---|---|---|---|
| `tyc` `hip` `hd` `hr` `gl` | `build:membership` — the merge decision, the correction key (`spine-corrections.tsv`), and the label merge's backstop where the overlay asserts nothing (hip <!-- count:membership-manifest/labelSpineOnly.hip -->18,456<!-- /count --> · hd <!-- count:membership-manifest/labelSpineOnly.hd -->12,767<!-- /count --> · hr <!-- count:membership-manifest/labelSpineOnly.hr -->1,696<!-- /count --> · gl <!-- count:membership-manifest/labelSpineOnly.gl -->1,223<!-- /count --> rows, `labelSpineOnly`); gate (i) through `spineDesignations`; `parity-ledger.test.ts` (the <!-- count:classic-id-overlay/classic-ids.route.disagree -->18<!-- /count --> HD/HIP route-disagreement pairs, the HD-less HRs); `build:astrometry-request` (spine TYCs narrow the cross-walk; the derivation's candidates) | the link graph above, seeded one row per Tycho-2 star / I/239 HIP / CNS5 entry the way the additions already are ([The additions](/scripts/catalog/membership/additions/README.md#grouping-and-admission)), the pair rule above, and every row of `merge-divergence.tsv` settled by a coded rule in lineage, queued for review, or a ledgered manifest change | `stellata-hooj.17.2` (the shadow and its ledger) → `stellata-hooj.17.11` (the switch) |
| `flam` | merge backstop (<!-- count:membership-manifest/labelSpineOnly.flam -->692<!-- /count --> rows); 2,604 attested by IV/27A + WGSN, 116 by SIMBAD's frozen identifier pull, <!-- count:membership-manifest/membership.label-drop.flamsteed-unattested -->3<!-- /count --> dropped to `label-drops.tsv` | IV/27A + WGSN by HD/HIP, then SIMBAD's accepted numbers ([Which SIMBAD numbers are Flamsteed numbers](/scripts/catalog/simbad/README.md#which-simbad-numbers-are-flamsteed-numbers)); the <!-- count:membership-manifest/membership.label-drop.flamsteed-unattested -->3<!-- /count --> refused are ledgered in `data/membership/flamsteed-refusals.tsv`, which `build:membership` derives from SIMBAD and IV/27A without the spine | `stellata-hooj.17.4` (done) |
| `bayer` | **none — `17.3.1` landed.** The manifest carries no Bayer column; naming takes every Bayer designation from WGSN, then IV/27A, then V/50, by HR/HD/HIP ([The union policy](/scripts/catalog/naming/README.md#the-union-policy)) | the AT-HYG Bayer cells the union reaches no record with are frozen in `data/naming/bayer_drops.tsv` — ξ UMa B alone, whose designation the authority keys on the A record | `stellata-hooj.17.3.1` ✓ |
| `proper` | the `Sol` sentinel (`isSolRow`), which `build:membership` turns into the Sun's `term` of `sol`; the label merge's review labels. **The manifest carries no `proper` column, and naming and companion promotion read none of it — `17.3.2` and `17.14` landed** | Sol → the generator emits its one row. Naming: the 445 matched at retirement (2026-11-18) → WGSN by identifier; Albireo B, Kaewkosin and Maru → `data/naming/name_overrides.tsv`, SID-keyed; 24 string designations displayed from `data/naming/eponyms.tsv`, each citing a SIMBAD ident or the authority's Gould row; 19 names no source composes or attests on `data/naming/name_drops.tsv`, shipped as search-only aliases; 3 component-letter names compose by borrowing, the other 5 being among those 19 ([String designations](/scripts/catalog/naming/README.md#string-designations)) | `stellata-hooj.17.11.4` (Sol), `stellata-hooj.17.14` ✓ |
| `gaia_source_id` | **none — `17.6` landed.** `derivationOutcome` replaced `derivedVsFrozen`; `differs` / `unreached` collapsed into `bound` / `refused`; the disposition file dropped its `frozen_source_id` column and became a standing overlay keyed on the record, authoritative wherever it keys; the collision keeper rule withholds from both rows | the membership stage's `binding.*`, `admit.*.<class>` and `disposition.*` codes, plus `disposition.asserted` — the <!-- count:membership-manifest/membership.disposition.asserted -->30<!-- /count --> ids no committed source proposes, shipping on a cited basis | `stellata-hooj.17.6` ✓ |
| `mag` | **none — `17.6` landed.** `spineBrightRows` / `spineBrightRowsWithoutOverlayEntry` re-keyed onto the printed-V cascade the binding gate already weighs each row against, reproducing 178 / 114 exactly (Sol named directly, having no gate evidence) | — | `stellata-hooj.17.6` ✓ |
| `ra` `dec` `dist` `ci` `spect` `rv` `pm_ra` `pm_dec`, six `*_src` | none | none | `stellata-hooj.17.7` |

**Per consumer.**

| Consumer | What it needs | Replacement | Child |
|---|---|---|---|
| `build:membership`, spine side | one row per star with the designations the primaries publish for it; Sol | the link graph; the coded settlements and review queues; a hand-emitted Sol | 17.2 → 17.11 |
| `build:membership`, binding | a reference to diff the derivation against | none — see `gaia_source_id` above | 17.6 |
| manifest gate (i) + the disposition join | a baseline every manifest row accounts for | the previous release's manifest, pinned by sha in a head file so the gate cannot compare against a stale or self-generated copy; departures = the parked, additions and retirement ledgers | 17.5 |
| `parity-ledger.test.ts` | the shipped record set | the manifest — closer to what ships than the spine was | 17.5 |
| `build:astrometry-request` | the derivation's candidate set, over the spine rows as they stand and with every pair move applied | manifest TYCs; candidates over every manifest row once one derivation runs for all rows | 17.11 |
| `audit:spine-primaries`, `audit:spine-associations` | the retirement's measurement | retire with the file: attestation already ships as the manifest's `routes`, and admission is the generator's own. The association audit's link tables and `partitionRow` do not retire: `build:membership`'s merge derivation joins on them, so they move under `scripts/catalog/membership/` when the instrument goes | 17.7 |
| `inherited-spine-guard.test.ts`, `stale_gaia_source_ids.tsv` | the frozen artifact's integrity; the DR2 queue | retire. The queue's live facts already read out of the six dispositions (four `simbad_dr2_object`, two `pair_component`), whose evidence names each DR2 id outright rather than pointing at the file (`17.6`); the guard and the file go with the artifact | 17.6 ✓ / 17.7 |
| manifest `proper` → `readStars` → naming, companion promotion | **none — `17.3.2` and `17.14` landed** | see the `proper` row | 17.3.2 ✓ / 17.14 ✓ |
| prose: [§ 3](#3-the-inherited-spine), `data/athyg/`, `data/membership/`, `data/classic-ids/` [Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority), `SCIENCE.md`, `README.md`, `docs/star-naming.md`, `docs/science-catalog-ingestion.md`, the doc-figure catalogue-size scan's lower bound (`inherited-spine/rows`) | | the sweep | 17.7 |

**The order.** Each step leaves the spine with strictly fewer readers and
is held by the gates that remain:

1. `17.8` — the stale [§ 3](#3-the-inherited-spine) claim (landed with this section).
2. `17.6` — the binding diff surface. **Landed**: no shipped id changed —
   `rows`, `bindingByClass` and `derivedVia` all held byte for byte — and the
   spine is now a merge-decision and label input only, its `gaia_source_id`
   and `mag` columns read by nothing.
3. `17.3` ∥ `17.4` — the name and label cells, independent of each other
   and of the merge decisions. `17.4` must settle before `17.7`, since the
   drop ledger regenerates from spine cells.
4. `17.2` — the merge decisions measured: the shadow derivation and its
   divergence ledger, moving no row.
5. `17.11` — the switch onto it, held against the spine by gate (i) **as it
   stands**: the spine's last job is to prove its own re-derivation moved
   nothing the ledger does not enumerate.
6. `17.5` — the baseline swap, after `17.11` so the previous manifest the gate
   adopts is the re-derived one.
7. `17.9` — move `build:binaries` off the AT-HYG CSV (below); independent of
   the spine children, so it runs alongside them.
8. `17.7` — drop the file, retire the instruments and the byte guard, sweep
   the prose, restate the licence once.

**Expected movement, stated in advance.** Records: **zero** drops at every
step — [§ 3.1](#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries)'s residual is zero, so every row keeps an attested key; the primaries rows
and their binding classes hold across the epic except as this
paragraph enumerates. `17.6` moved none of them, as predicted. Merge
decisions: `17.2` moves nothing; `17.11` moves exactly what it settles — the
unlinked cells each settled by a
coded rule or a disposition (the table above), the empty cells a primary fills
and the values it moves between records
([Settling a derived-only cell](/scripts/catalog/membership/merge-derivation/README.md#settling-a-derived-only-cell)),
the GJs CNS5 renumbers
([The GJ of a HIP](/scripts/catalog/membership/merge-derivation/README.md#the-gj-of-a-hip)), and the
records the pair rule moves onto the other entry of their Tycho-2 pair, each
keeping its SID (they key on HIP or HD) while its TYC, position, V, proper
motion and binding move; `17.3.2` changed the displayed labels
`scripts/catalog/naming/naming-parity.tsv` enumerates — 268 G. Cet with
its companions, and 96 G. Psc, now search-only aliases; `17.4` restored 116 Flamsteed labels,
moving no record and no key. Identity: the CNS5 stars a freed GJ admits, and the one `pair_moves` row whose owner
is itself a spine record — HIP 7751, which the spine puts on HD 10360 /
GJ 66A (TYC 8478-1394-2) and Gaia on TYC 8478-1394-1, the HD 10361 / GJ 66B
record. The HIP alone moves between the two records, and allocation follows
[§ 4.3](/docs/sid.md#43-ledger--datasidledgertsv) unchanged: GJ 66B now carries
SID 317282's key `hip:7751`, so its own SID 317472 merges into 317282, and
GJ 66A, left with no ledger key, mints. `17.11.5.1`'s position moves keep
every moved record's SID; where the moved record binds the source a
magnitude-term row already drew as a star of its own, that row's Gaia-keyed
SID merges into it (27 merges, `allocation.merged.same-class`). HD 83232's SID 343235 keeps
its key `hd:83232` while the curated IV/25 correction moves it off
TYC 7167-1508-1, where HIP 47108 (HD 83231) now sits, onto 7167-716-1, the star
SIMBAD calls HD 83232, whose Gaia-keyed SID 119522 merges into it
([Crossed HD numbers](/scripts/catalog/classic-ids/crossed-hd/README.md#crossed-hd-numbers)).
None from `17.6`, `17.5`, `17.7`.
Bindings: none — `17.6` restated the verdicts and moved no id, confirmed on a
build. Pins that retired with `17.6`: `derivedVsFrozen`, `derivedContestedMatch`
and the frozen-relative verdict names. Pins still to retire with the file:
the spine admission and fold codes (`membership.admit.spine.*`,
`membership.fold`), the byte pin, both audits' counts.

**The residual curation file — one or three.** Neither: no new file of the
167-row shape. The 1 HD is disposed. The Flamsteed numbers and the 26
displayed proper strings are a source question, answered once by the frozen
SIMBAD identifier pull, `data/simbad/simbad_idents.tsv` — `* NN Con`,
`NAME …`, double-star, Groombridge and the discovery-catalogue idents, each
object beside its HIP, HD, GJ and Gaia DR3 keys. 23 of the 26 cite it and
82 G. Eri cites the authority; 3 of the 8 component-letter names compose;
the other 5, the 12 alias-only names and the 2 Gould numbers no source
carries drop to `data/naming/name_drops.tsv`.
Whatever the pull does not reach goes through the two seams that exist:
`data/naming/name_overrides.tsv` for a hand-cited name, and
`spine-corrections.tsv` for a merge decision review finds wrong, beside the
coded settlements and review queues of `data/membership/merge-divergence.tsv`.

**The licence does not leave with the spine.** `scripts/binaries/build-binaries.ts`
Stage 1 parses `data/athyg/athyg_33_classic_ids.csv` on the `build:binaries`
path, for its magnitude gate; the later stages read the membership manifest and
owned astrometry — so `multiples.tsv` and every companion built from it inherit
CC-BY-SA-4.0 through the CSV whatever `17.7` deletes. Severing that read is
`17.9`, and `17.7` depends on it: the licence is restated once, after the
last AT-HYG read is gone, never as an interim statement naming the binaries
build as the path still open.

## 4. How HD reaches Gaia

**Primary route: HD → TYC (IV/25) → source_id (tycho2tdsc merge).**
Every HD-bearing AT-HYG row also carries a TYC id (audit 2026-07-27),
so this route covers the HD overlay wherever the cross-walk resolves.
The HIP route (IV/27A → `hipparcos2_best_neighbour`) is the
**cross-check**, not a second authority: where both routes resolve,
disagreement goes to the parity ledger's review queue.

The cross-check is measurably small and coherent: over IV/27A's
HD+HIP-bearing rows, 2,637 agree, **21 disagree**, 74 are HIP-only
(measured 2026-07-28). Every disagreeing pair differs only in its low
source_id digits — resolved close pairs where the two walks pick
different components. They are enumerated in
`data/classic-ids/hd_hip_route_disagreements.tsv`.

**Route agreement is not binding correctness.** Both walks are unvetted
best-neighbour tables and routinely land on the *same* wrong source for a
saturated star, so a mis-binding shows up as an agreement: the G = 20.95
background source beside α Cen B agreed on both routes while carrying
HD 128621 · HR 5460 · HIP 71681 · `alf Cen`. The assembled overlay is
therefore gated through `weighBinding`, the membership derivation's own
gates (G − V > 1.0, sibling-letter attribution), before any count is taken,
and the rows it refuses are dropped to `data/classic-ids/rejected_bindings.tsv`. **A
consumer keying labels off the overlay inherits this gate for free; one that
derives bindings from the raw cross-walks must apply it** — the membership
generator does, through the same call
([Both gates weigh every candidate](/scripts/catalog/membership/binding/README.md#both-gates-weigh-every-candidate));
[The binding gate](/data/classic-ids/README.md#the-binding-gate) carries the reach bound.

**Ambiguity policy** (IV/25 `n_HD`/`n_TYC` > 1, and any designation
covering two records): mirrors [§ 4.1](/docs/sid.md#41-same-as-equivalence-graph) — such a
designation names a catalogue granularity, not one object. The overlay
attaches the label to every matching record; search dispatch resolves
to the brightest; such designations key no SID ledger row. Counts
pinned in build-counts (394 IV/25 rows flag `n_HD` > 1, 16 `n_TYC` > 1;
after the join <!-- count:classic-id-overlay/sourcesWithMultipleHd -->136<!-- /count --> sources carry >1 HD and <!-- count:classic-id-overlay/hdOnMultipleSources -->7<!-- /count --> HDs land on >1 source).

**Precedence:** mechanical overlay wins over spine designations on
disagreement — surfacing AT-HYG's cross-ID errors is the accuracy
point of the swap; Izar is the case that settles it (AT-HYG says HR 5505,
IV/27A and V/50 say 5506, and ε Boo IS HR 5506). Every flip is enumerated in
the parity ledger (`data/classic-ids/label_flips.tsv`). Where the overlay or
the spine puts a close pair's HD on the wrong star of it, four witnesses decide
([The close-pair rule](/scripts/catalog/classic-ids/label-merge/README.md#the-close-pair-rule)),
and a curated override file covers the cases where review finds the CDS join
wrong (same pattern as `wds_xids_overrides.tsv`).

A `gl` disagreement is scored on the component the two sides name rather than
on the bare number: two spellings of one component agree, two different
components of one system disagree, and a candidate naming the SYSTEM — CNS5's
`gj_comp` states a multi-component entry's letters combined, `ABCD` — makes no
claim a component cell can contradict, so precedence must not fire on it
([The gl comparison is specificity-aware](/scripts/catalog/classic-ids/label-merge/README.md#the-gl-comparison-is-specificity-aware)).

**One mechanical exception, and it is an identity rule rather than a label
one: the merge may not turn an unambiguous spine designation into an ambiguous
one.** By the ambiguity policy above such a designation keys no ledger row, so
attaching an identifier a DIFFERENT record already holds deletes a working SID
key from both records and buys nothing — the star stays findable through the
record that holds it. Withheld and counted, 29 cells (p Eridani's HIP 7751). Ownership is weighed on
the designation itself, component letter included: two components of one
Gliese system share a number but not a designation, so scoring `gl` on the
bare number both withheld five labels that collided with nothing and would
have passed a letter flip landing on a sibling's own spelling.
Where a flip RENAMES a record's canonical key rather than colliding — CNS5
renumbering `Gl 157.1` to `GJ 9140`, or lettering `GJ 3196` as its pair's
component B where AT-HYG letters it A — the label flips and the SID survives
the rename on a stored same-as edge in `data/sid/sameas-overrides.tsv`
([Same-as equivalence graph](/docs/sid.md#41-same-as-equivalence-graph)).

Record fields are single-valued and overlay cells are not, so the extra values
of an ambiguous designation are enumerated as dropped labels rather than
carried. Multi-valued identifiers are a wire + ledger change, not a merge
rule.

## 5. Per-field cascades and rescue tiers

**AT-HYG is not a source.** It is an opinionated amalgamation of
first-order catalogues (Tycho-2, Hipparcos, Gaia, Gliese), so no shipped
value may be attributed to it: every value traces to a first-order
catalogue pulled first-hand into `data/`. A value we cannot re-pull
ourselves cannot be defended or refreshed — traceability beats a
marginally better but unattributable number (decision 2026-08-15,
`stellata-3bsf.21`). The spine's printed columns are therefore **not a
tier**: every cascade below is sourced first-hand end to end, and no build
step reads one — the spine is read for its identifier cells alone ([The spine side](/scripts/catalog/membership/README.md#the-spine-side)).

**One order per measured quantity, for both pipelines.** Position, parallax,
proper motion, V, B−V and spectral type each have one ranking function, and
`build:catalog` and `build:binaries` both call it: `resolveDirection`,
`resolveParallax`, `resolvePmRescue`, `resolveVMagnitude`,
`resolveColourIndex`, `resolveSpectralInfo`. Radial velocity is read by the
catalogue alone. A step only binaries takes is declared with its reason beside
the call that takes it: [Stage 3](/scripts/binaries/astrometry/README.md#the-binaries-only-steps)
for astrometry, [Photometry](/scripts/binaries/multiples/README.md#photometry),
[The spectral-type cascade](/scripts/binaries/components/README.md#the-spectral-type-cascade).
`tests/source-ranking.test.ts` fails when a module of either pipeline reads
one quantity from two sources and is not on its list of reasons.

The bright and no-Gaia rescue tiers are **condition-driven, not
magnitude-bound**. Membership-wise both are spine rows; the tiers
select per-field sourcing. Struck-through tiers are the printed cells
being retired; the tier after each is its replacement:

| Field | Cascade (first hit wins) |
|---|---|
| direction / xyz | SHIPPED — Gaia DR3 5p → HIP2 → Tycho-2 position, PM-propagated to J2016 from its per-star, per-coordinate mean epochs (record's own TYC) → CNS5 astrometry, from the row's own `pos_epoch` (GJ) → SIMBAD coordinates (bibcoded, J2000) → curated (Sol) |
| space-motion velocity | SHIPPED — PM from whichever tier direction selected (Gaia / HIP2 / Tycho-2 / CNS5 / SIMBAD) + rv; where that tier states a position but no PM, a designation-keyed rescue cascade (Tycho-2 by TYC → CNS5 by GJ → Gliese `V/70A` by GJ → bibcoded SIMBAD, Gaia-bibcode skip rule below) supplies the tangential term, and carries that tier's position to J2016.0 as well so the two read one motion; zero where that too finds nothing |
| distance | SHIPPED — the smallest-error parallax among Gaia DR3, HIP2 (own HIP, above an S/N floor) and Gliese `V/70A` trigonometric ([The smallest error wins](/scripts/catalog/distance/parallax/README.md#the-smallest-error-wins)); where Gaia wins it, the B-J posterior, else LMC kinematic, else the inversion → CNS5 parallax, ahead of `V/70A` where neither Gaia nor HIP2 measures → SIMBAD `plx_value` (bibcoded) → a bound sibling's clean DR3 parallax → `V/70A` photometric estimate → curated (Sol); no owned parallax is a [§ 6](#6-parity--the-gate-on-any-membership-change) ledger drop — ~~spine printed~~ |
| V magnitude | SHIPPED — [Riello 2021](/data/papers/index.md#riello2021) transform V = G − f(BP−RP) inside validity → printed HIP V (`I/239` Vmag) → Tycho-2 V = VT − 0.090(BT−VT) ([ESA 1997](/data/papers/index.md#esa1997)) → Gliese `V/70A` printed `Vmag` → curated (Sol). **No SIMBAD flux tier**: Gliese reaches every row Tycho-2 misses, and SIMBAD publishes no `V` flux at all for the nine it would have been asked for |
| absmag | always derived from (V, distance) + build-time de-extinction — one code path, no tabulated absmag |
| ci (B−V) | Gaia Table-5.9 relation, BP−RP ≤ 1.75 → printed `I/239` B−V (HIP) → GSPC synthetic B−V (BP−RP ≤ 3.0, a **measured** bound — see the ci bullet) → intrinsic spectral-class colour → solar — ~~spine `ci`~~ |
| spectral string | SIMBAD sp_type (in-tree; request set keyed source_id → HIP → TYC) → unknown — ~~spine `spect` display fallback~~ |
| radial velocity | SHIPPED — Gaia DR3 `radial_velocity` on a 5p row → SIMBAD `rvz_radvel` (bibcoded; Gaia-bibcode skip rule below) → zero radial term — ~~spine `rv`~~ |
| constellation (position) | IAU-positional assignment, catalogue-wide — an AT-HYG-free pipeline has no editorial `con` for any row |
| constellation (designation) | IV/27A `cst` by HD → by HIP → GCVS trailing abbreviation → positional |
| proper / Bayer display | naming-authority ladder (`docs/star-naming.md`) |

Value sources this contract adds (verified against VizieR/ESA TAP and
SIMBAD 2026-08-14; coverage sampled over the exact exposure buckets,
which were reproduced from the pinned counts before probing):

| Source | Id | Supplies | Citation |
|---|---|---|---|
| Gaia DR3 synthetic photometry (GSPC) | `gaiadr3.synthetic_photometry_gspc` / `I/360` | Johnson-Kron-Cousins B, V per `source_id` (+ fluxes, flux errors, per-band validated-range flags) — SHIPPED `data/gaia/gaia_dr3_gspc.tsv` | [Montegriffo 2023](/data/papers/index.md#montegriffo2023) |
| Tycho-2 main + supplement 1 | `I/259` `tyc2`+`suppl_1`, filtered to mentioned TYCs | mean positions at J2000.0 (fits centred on per-star mean epochs), PM, BT/VT — keyed on the record's own TYC | [Høg 2000](/data/papers/index.md#hog2000) |
| Hipparcos main, B−V re-slice | `I/239/hip_main` | printed Johnson B−V (widens the existing V slice; 98.9% fill) | [ESA 1997](/data/papers/index.md#esa1997) |
| CNS5 astrometry re-slice | `J/A+A/670/A19/cns5` | ra/dec/parallax/PM for the GJ-keyed cohort (widens the existing id slice) | [Golovin 2023](/data/papers/index.md#golovin2023) |
| SIMBAD values pull | `basic` + `flux` | rv / parallax / PM / coordinates with per-value bibcodes, V/B fluxes; keyed source_id → HIP → TYC → GJ, with a corroborated widening ladder over the source_ids that namespace misses | [Wenger 2000](/data/papers/index.md#wenger2000) |
| Gliese third catalogue of nearby stars | `V/70A/catalog` (whole table) | printed Johnson V (+ B−V, spectral type, parallax, rv) — SHIPPED `data/gliese/gliese_v70a.tsv`; the first-order source behind every `mag_src=GJ` cell | [Gliese 1991](/data/papers/index.md#gliese1991), CDS `V/70A` |

Measured exposure and expected coverage (2026-08-14; pins in
`build-catalog-expected.json` unless noted):

- **ci** — SHIPPED (`stellata-3bsf.22`/`.25`, 2026-08-15). The exposure
  the spine's printed cell carried was 20,241: BP−RP > 1.75 (red) 18,281 ·
  no source_id 1,324 · G < 4 saturated 566 · photometry gaps 70. It now
  routes `printed_hip_bv` **10,341** · `gspc` **9,169** ·
  `spectral_derived` **279** · `solar_fallback` **1,525** — a 1,804-row
  derived residual against the ≈1.0–1.5k this section projected, and the
  right colour family since it is M-class dominated. **No Tycho BT−VT ci
  tier**: the [ESA 1997](/data/papers/index.md#esa1997) colour transform's validity ends near BT−VT ≈ 1.8,
  exactly this population — adopting it would rebuild the out-of-validity
  transform the printed cell embeds. Extending the Table-5.9 relation past
  1.75 is equally inadmissible: note (k) publishes that range **for M
  giants only**, a luminosity class we cannot assert here.

  **Two corrections to what this section projected**, both measured at
  implementation and both recorded in
  [Why the GSPC tier does not gate on the flag](/scripts/catalog/photometry/README.md#why-the-gspc-tier-does-not-gate-on-the-flag):

  1. *"GSPC reaches ≈90% of the red rows"* measured GSPC **row presence**
     (91.0% of the request set), not validity. The per-band flag reads
     `1` for in-range, not `0` — the archive publishes no polarity;
     [Montegriffo 2023](/data/papers/index.md#montegriffo2023) Sect. 6.2 does, and the numeric region was measured.
     It does not intersect the red rows on a single row of this
     catalogue, which is bright enough that 96% of it sits below the
     flag's bright bound. A flag-valid gate would have shipped the tier
     serving zero rows.
  2. GSPC therefore runs **outside** its standardisation, so it sits
     BELOW printed `I/239` B−V rather than above it, and carries a
     measured red bound of BP−RP 3.0. This is not the extrapolation the
     paragraph above rejects twice: GSPC integrates each star's own
     BP/RP spectrum through the passband, and [Montegriffo 2023](/data/papers/index.md#montegriffo2023) Sect. 6.2 calls a flag-0
     magnitude an extrapolation of the *standardisation* — the
     ground-tying correction — not of the integration. Out-of-flag
     values agree with the Table-5.9 relation as closely as in-flag ones
     (p50 0.023 vs 0.020) and with printed `I/239` B−V to p50 0.031–0.043
     up to BP−RP 3.0, breaking to 0.135 above it; [§ 3.2](#32-retiring-the-spines-consumers--per-column-per-consumer-in-order) independently
     reports the standardisation holding to <10 mmag on red giants out
     to BP−RP 3.5. The one caveat the paper adds rather than removes is
     on the **bright** side: past `G` ≈ 11.5 a BP/RP spectrometer
     configuration change costs XP's internal calibration its millimag
     accuracy, so this tier knowingly reads XP spectra outside their
     best-calibrated regime, bounded by the |Δ| measurement above.
- **rv** — SHIPPED (`stellata-3bsf.27`, 2026-08-15). The printed cell
  covered 7,126 rows (spine-wide `rv_src`: HYG 7,965 · OTHER 871 · G_R2 295
  non-first-order); the bibcoded SIMBAD tier covers **7,171**, dropping 689
  of the old set and adding 734 rows that never had a printed velocity.
  Residual `rvNone` **39,958**, pinned. The **skip rule fires on 307** rows,
  and the measurement justifying it is sharper than this section projected:
  over the 354 gate-withheld rows |Δrv| against the withheld Gaia value is
  p50 **0.0026 km/s** for a DR3 bibcode (the same value returning) against
  0.98 for DR2 and 3.01 for literature. The rule turns on the 2p blend, not
  on holding the competing value — 205 of the 307 are rows Gaia published an
  rv for, the other 102 rows it did not, and both are the same unseparated
  spectrum. A Gaia bibcode with no 2p solution behind it is an ordinary
  citation and is kept — 363 rows, 278 DR2 and 85 DR3, every DR3 one on a
  record carrying no `gaia_source_id` at all. Two corrections at implementation: `rvz_radvel`
  is a velocity only where `rvz_type` reads `v` (EGGR 252's `z` row reads
  243,879 km/s), and the tier ships one published-but-nonphysical value
  (EZ Aqr, 6,824.7 km/s). No quality or magnitude gate was added; the
  1500 km/s ceiling the velocity assembly already enforces now rejects a
  radial term breaching it **on its own**, so a bad rv costs a row its
  radial term rather than its tangential motion — pinned as
  `rvRadialRejected` 1, `velocityClamped` unmoved at 8.
  Full detail: `scripts/catalog/distance/radial-velocity/README.md`.
- **V** — SHIPPED (`stellata-3bsf.26`). `vCatalogued` 140 retires into
  `vTycho2` **123** · `vGliese` **16** · `vCurated` **1** (Sol), residual
  `vNone` **0**. Two corrections to what this section projected, both
  measured at implementation:

  1. *"the GJ cohort (~16) routes CNS5/SIMBAD"* was wrong on both halves.
     **CNS5 publishes no Johnson V at all** — its photometry is Gaia
     `G`/`BP`/`RP`, 2MASS `J`/`H`/`Ks` and WISE `W1`–`W4` — so there was
     never a CNS5 V tier to route to. And **SIMBAD holds no `V` flux** for
     the nine rows Tycho-2 misses: they carry `B`, `J`, `H`, `K`, `R`, `g`,
     `r`, `i` and `G` and no `V`, so this is not the bibcode policy biting
     and no re-pull would fix it. The V cascade therefore has no SIMBAD
     tier at all — the [§ 5](#5-per-field-cascades-and-rescue-tiers) rule that a SIMBAD tier serves only cohorts no
     first-order catalogue reaches leaves it nothing to serve.
  2. The tier that does reach them is **Gliese `V/70A`**, the first-order
     catalogue `mag_src=GJ` was transcribing all along: over all 16 rows
     its `Vmag` reproduces the printed cell **exactly**, zero rows
     differing, and all <!-- count:inherited-spine/nonEmpty.gl -->3,147<!-- /count --> `gl`-bearing spine cells resolve in it.
     Retiring the printed cell therefore costs no record and moves no
     value. Detail: `data/gliese/README.md`.

  The Tycho-2 tier applies the [ESA 1997](/data/papers/index.md#esa1997) `V = VT − 0.090(BT−VT)` **ungated**,
  and codes the rows outside `BT−VT` ∈ [−0.25, 2.0] — wider than the paper's
  −0.2 < `BT−VT` < 1.8 — as `brightness-colour.v.tycho2.outside-bt-vt-range`
  (<!-- count:build-catalog/brightness-colour.v.tycho2.outside-bt-vt-range -->6<!-- /count --> today), on both the red and the blue side, where the linear form runs bright. Gating there would not hand those
  rows to a better tier — none carries a `gl`, so nothing sits below them —
  it would cost each its only V and hence its record, a row with no V being
  a [§ 6.1](#61-record-parity) park. That is the opposite call from the ci cascade's refusal to
  extrapolate Table 5.9, and the difference is that the ci cascade HAS
  tiers underneath.
- **direction / PM** — SHIPPED (`stellata-3bsf.26`).
  `directionAthygPrinted` 61 / `velocityAthygPm` 60 retire into the tiers
  below, residual **none 0** on both axes over the spine's rows (the
  primaries then admit 27 rows no tier states, which [§ 6](#6-parity--the-gate-on-any-membership-change) parks as
  `no_position` rather than dropping):

  | | Tycho-2 | CNS5 | SIMBAD | curated | none |
  |---|---|---|---|---|---|
  | direction | 43 | 4 | **13** | 1 (Sol) | **0** |
  | PM | 40 | 4 | **13** | — | **4** (zero tangential term) |

  **The measured split moved twice before it landed, and neither move was
  a routing change.** The 2026-08-25 measurement read SIMBAD 9 and none 4;
  the four were GJ 3775 / 3981 / 4192 / 4212, outside CNS5's 25 pc volume
  limit and carrying a `gaia_source_id` DR3 does not publish because it is
  a DR2 id (`data/athyg/stale_gaia_source_ids.tsv`). `stellata-3bsf.30`'s
  widening ladder reaches all four on their own GJ, so the SIMBAD tier
  takes them and the none bucket empties — no [§ 6](#6-parity--the-gate-on-any-membership-change) adjudication.

  The **PM none of 4 was a different set** from the direction none of 0 —
  three Tycho-2 rows with no mean solution and so no proper motion of their
  own, plus Sol, curated at zero by construction. It was called a gap the
  cascade could not close, and that was wrong on the three: `stellata-13dx`'s
  rescue cascade reaches all of them on a bibcoded SIMBAD PM, leaving Sol
  alone. It also mis-stated the shape — one of the three is a supplement
  `flag='T'` row, not a `pflag='X'` one. Their J2000 positions now advance on
  that rescued PM like any other tier's, the largest by 1.511″; what is left is
  a positional disagreement between Tycho-2's J2000 cell and SIMBAD's, not an
  epoch error ([The rescued motion advances the position too](/scripts/catalog/distance/pm-rescue/README.md#the-rescued-motion-advances-the-position-too)).

  Those three are pinned as `directionTycho2FromIcrs`, and a further **2** of
  the 43 are `directionTycho2Photocentre` — a `pflag='P'` mean solution, so the
  position is an unresolved double's light-centre rather than one star's place.
  Both are counted rather than gated: no tier sits below this one for a
  TYC-keyed row, so gating either would cost the record. The V side of a `P`
  row is marked a system blend for the same reason.

- **the tangential term on rows no direction tier states a PM for** — SHIPPED
  (`stellata-13dx`). A separate defect from the retirement above, and a
  smaller one than it was filed as: of the **1,537** rows on a Gaia 2p
  (position-only) solution, 1,264 route `hip2_saturated` and already took
  HIP2's motion, so the cohort shipping static was **273**, not 1,537 — 23 of
  them inside 25 pc. With the 3 Tycho-2 rows above that is **276**, routed
  `pmRescueTycho2` **242** · `pmRescueCns5` **2** · `pmRescueSimbad` **17**,
  residual `pmRescueGaiaBibcodeSkipped` **13** · `pmRescueNone` **2**.
  `velocityZero` 285 → **24** (Sol + 8 clamped + those 15).

  **The DR2 question this section left open is answered the same way the rv
  cascade answered it, and the measurement is what settles it.** For **241**
  of the 273 the spine's retired `pm_src` reads `G_R2`, and the printed cell
  matches the SIMBAD value to the digit on **253** — reading the printed cell
  back in and taking a DR2-bibcoded tier are the same number under different
  labels. CNS5 is no escape: 87% of its proper motions cite a Gaia release
  too. The Gliese `V/70A` tier moves the rows whose GJ it holds, Gl 1245A
  (4.69 pc) and Gl 791.2 (7.47 pc) among them, on a ground-based motion no
  Gaia release stands behind. Tycho-2 carries the cohort
  instead, and its ~90-yr baseline on an unresolved pair measures the light
  centre's mean motion, which is nearer the systemic motion than a converged
  short-baseline fit would be. Full detail:
  `scripts/catalog/distance/pm-rescue/README.md`.

  The per-tier epochs also fix the printed cells' unpropagated staleness.
  Worst case in the cohort is **Gl 863.1A at 49.2″** — and that number
  decomposes, which matters because the ~27″ this section used to quote was
  only half of it: AT-HYG's printed cell sat 27.3″ from SIMBAD's J2000
  place (about 20 yr of the star's 1372 mas/yr motion, so the cell was never
  really J2000), and the further 22.0″ is the J2000 → J2016 propagation the
  tier now performs. The Tycho-2 tier's own worst mover is HD 14039 at
  10.2″, off mean epochs of 1991.07 (RA) and 1991.00 (Dec) — **the two
  differ per star and per coordinate**, on every one of the 40
  mean-solution rows, so each coordinate advances over its own baseline.
- **distance** — SHIPPED (`stellata-3bsf.28`). `distVia` is pinned over
  all <!-- count:inherited-spine/rows -->313,257<!-- /count --> spine rows: `bailer_jones` **310,070** · `lmc_kinematic`
  **54** · `gaia_dr3_inversion` **175** · `hip2_parallax` **2,502** ·
  `cns5_plx` **16** · `gliese_plx` **40** · `simbad_plx` **93** ·
  `pair_member_parallax` **8** · `curated` **1** · `none` **298**.
  `applyBailerJonesOverride` no longer gates on the spine's `dist_src`
  cell — an AT-HYG editorial value steering an owned cascade — but on the
  record's own resolved tier.

  **Four corrections to what this section projected**, all measured at
  implementation and recorded in
  `scripts/catalog/distance/parallax/README.md`:

  1. *Order.* The smallest stated error wins among Gaia DR3, HIP2 and
     `V/70A`. No catalogue leads by name: a Gaia fit of an unmodelled binary
     states a large error, and Hipparcos then measures the star better.
  2. *HIP2 needs a quality gate.* Ungated it puts 19 rows past 1,000 pc
     and one at 25,000 pc off a parallax of S/N 0.11 — the catastrophic
     inversion `stellata-uadc.28` reports. The floor sits at S/N 1, where
     a parallax stops being distinguishable from zero; the ~20%
     fractional-error bound above it is *counted*, not gated, because
     those rows have no second source.
  3. *Gliese `V/70A` is a distance tier and this section does not list
     it.* It arrived unplanned in the V cascade, and it is the
     ground-based trigonometric authority no Gaia release stands behind —
     which is what keeps 44 Boötis after CNS5's Gaia-cited value is
     refused.
  4. *Two more curated exits.* Sol carries no identifier any tier keys on
     (the third instance in this epic), and a bound pair's clean sibling
     is an owned route this section did not anticipate — see
     `pair_member_parallax` below.

  **The residual is a park, and the first non-empty [§ 6.1](#61-record-parity) dropped list.**
  298 rows reach no owned parallax: 283 had a value a skip rule refused,
  15 had none published. Refusing costs each its record — distance has no
  defensible null the way rv and PM do — and it was taken strict anyway
  because the values measure as *wrong* rather than merely uncertain
  (median 2.19 σ from Hipparcos on the 270 rows where both exist). By
  `dist_src`: G_R2 244 · G_R3 22 · HIP 32. Records the pipeline stops
  producing are presence events, so every one keeps its SID and Gaia DR4
  reinstates it.

  **`pair_member_parallax` is the tier that answers the promotion seam.**
  A parked primary's components were being re-minted by companion
  promotion off the multiples.tsv distance — which is the refused value
  returning through a courier (σ Ori Aa's 328.947368 pc is 3.0400000 mas,
  the refused HIP2 number to eight significant figures). Promotion now
  refuses a parked record, and the tier supplies an owned distance where
  a bound sibling carries a clean DR3 fit: the tier lends σ Ori HIP 26551 D's
  zero-point-corrected 399.1 ± 9.9 pc, against an orbital parallax of 387.5 ± 1.3 pc
  ([Schaefer 2016](/data/papers/index.md#schaefer2016)) agreeing at 1.16 σ. Of the 44 parked rows multiples.tsv
  covers, 15 have a sibling carrying its own source_id and 8 rescue; the
  other 7 have a sibling the anchor gate refuses on RUWE or a blended
  image. The astrometry request was widened to cover those siblings — they
  are not spine rows, so nothing had ever asked for them — which is a third
  contribution to a union that had two, and the same fault the second one
  was added to fix ([The request is a union](/scripts/catalog/astrometry-request/README.md#the-request-is-a-union-and-why-that-is-not-a-compromise) in
  `scripts/catalog/astrometry-request/README.md`).

  **Validation independence is now real for this field.** A record whose
  distance came from `simbad_plx` is excluded from both SIMBAD-based
  distance validators — the sample harness reads
  `data/membership/simbad_sourced_distances.tsv`, the in-build regression check
  reads `distVia` directly. Until this cascade there was no SIMBAD
  distance tier for the rule to bite on.
- **spect** — the spine cell is already display-only
  (`resolveSpectralInfo` never classifies from it); it fills the
  hover/search string on the 1,394 `spectralFallback` rows (~672
  non-empty). The widened SIMBAD request set absorbs what it can;
  whatever remains displays as unknown.

Rules:

- **Residual policy — strict, first-hand only.** A tier is *owned* iff
  its value traces to a frozen in-tree file we pulled from a named
  catalogue, keyed on `gaia_source_id` / TYC / HIP / HD / GJ /
  designation. Spine printed cells never qualify — not even
  provenance-tagged transcriptions whose `*_src` names a citable
  upstream (considered and rejected: a value we cannot re-pull is a
  value we cannot verify). Rows no owned source reaches fall to derived
  tiers (spectral colour, zero rv, zero tangential term), **enumerated
  and pinned, never implied**. Cells with `*_src = OTHER` are
  unattributable and drop unconditionally. A row left with **no** owned
  distance or direction cannot ship silently: it becomes a membership
  event adjudicated through the [§ 6](#6-parity--the-gate-on-any-membership-change) parity ledger with an explicit
  dropped-list reason code. **Record survival is not a goal in
  itself** — the spine is not a relic whose every row must be rescued.
  The walk's `dropped*` zero-pins are tripwires against *accidental*
  drops; a record whose provenance cannot justify its existence is
  parked deliberately, on the ledger, with a reason.
- **SIMBAD's role — second-order by design.** SIMBAD aggregates
  first-order catalogues; it measures nothing, its "best value"
  selection is editorial, and it is a living database with no citable
  release. It is therefore never an authority: its tiers sit at the
  bottom of a cascade, for enumerated cohorts no first-order catalogue
  reaches, and every SIMBAD-sourced value ships with its `bibcode` —
  the bibcode is the source, SIMBAD the index that found it — frozen at
  retrieval like every pull. **Validation independence:** a row whose
  shipped value came from a SIMBAD tier is excluded from SIMBAD-based
  validation of that field (`validate:simbad`, the sample suites) — a
  value cannot verify itself, and including it would bias the accuracy
  metric toward artificial agreement.
- **Gaia-bibcode skip rule, both terms of the velocity.** The 5p gate
  withholds Gaia rv for a physical reason (blended-RVS distrust), and a
  second-order index frequently serves the same Gaia value back under a Gaia
  DR bibcode. On a row whose own solution is 2p, the SIMBAD rv tier skips
  values whose `rvz_bibcode` names a Gaia release, and the PM rescue skips a
  CNS5 or SIMBAD `pm_bibcode` that does — falling to older literature or to
  zero, so the pull cannot launder back the value Gaia withheld or the motion
  it declined to fit. Tycho-2 needs no check: no Gaia reduction hides behind
  a 1997 publication. Where no Gaia solution stands behind the row there is no
  blend to distrust and the citation is ordinary, so the rule gates on the 2p
  solution rather than on the tier. |Δrv| by bibcode class is measured at
  implementation.
- **Bright tier** = rows the direction cascade already routes to
  HIP2/printed, plus rows whose Gaia photometry is missing or outside
  the [Riello 2021](/data/papers/index.md#riello2021) validity range: printed `I/239` V applies. The validity
  bound is a build-time calibration pinned in build-counts with
  per-tier routing counts (same discipline as the direction cascade).
- **No-Gaia tier** = empty-`gaia_source_id` spine rows: every cascade
  bottoms out at **designation-keyed first-order tiers** (Tycho-2 by
  TYC, CNS5 and Gliese `V/70A` by GJ, SIMBAD by HIP/GJ ident), no longer
  at the spine's printed columns. Being designation-keyed is also what
  makes the cohort unreachable from the frozen corpora, which address a
  record by HIP / Gaia id / proper name and so can name none of the 43
  Tycho-2-tier records.
- **Binding-gate note.** GSPC and the SIMBAD values pull consume the
  spine's already-gated `gaia_source_id`/HIP keys (same shape as Apsis
  and the astrometry pull), so the [§ 4](#4-how-hd-reaches-gaia) gate does not re-run. Tycho-2
  and CNS5 value columns join on the record's own TYC/GJ designation —
  value joins, not identity joins, and never positional. The SIMBAD
  pulls' **widening ladder** is the one place a value join carries binding
  risk: a source_id SIMBAD's `ident` table lacks is retried on the
  record's own HIP, TYC then GJ, and a HIP or TYC names the catalogue
  entry, which for a close pair is the system rather than the component.
  Each widened binding is therefore adjudicated against SIMBAD's Gaia
  cross-IDs **across releases** — kept where SIMBAD holds the asking id
  under any release, vetoed where it holds a differing DR3 id, and the
  uncorroborated remainder counted per pull
  ([The widening](/scripts/refresh/simbad/README.md#the-widening-falls-through-on-resolution-not-on-cell-presence) carries its own
  corroboration rule). Only DR3 can contradict: releases number the same
  star differently, which is why a DR2 id in the DR3 column reads as a
  release mismatch rather than a mis-binding. Fluxes come from the
  long-format `flux` table, never
  `allfluxes` — the wider view publishes no bibcode. **An unbibcoded
  value is dropped at write time**, whole quantity at a time, so the
  frozen file cannot hand a cascade a cell this policy forbids and
  admitting one is a re-pull rather than a filter change. Pull-wide it
  drops 2,045 B and 1,494 V fluxes as unattributable, which is what holds
  the `mag_src=GJ` cohort's V flux to 361 of 981
  ([The values pull](/data/simbad/README.md#the-values-pull)) — a cost the V cascade no
  longer pays either way, since Gliese `V/70A` reaches that whole cohort
  first-hand and the cascade has no SIMBAD flux tier.
- Photometric transforms cite **[Riello 2021](/data/papers/index.md#riello2021)**
  (Gaia EDR3 photometry; Table C.2 relations). The ci relation chain
  was left to implementation, against the parity distribution; the
  contract here is the fallback ladder and the acceptance mechanism (a
  measured |Δci| distribution), not the coefficients.
  **Settled:** `B−V = (G−V) − (G−B)`, both polynomials from DR3
  documentation Table 5.9 so `G` cancels and the difference is published
  rather than composed, gated at BP−RP ≤ 1.75 by Table 5.10 note (k).
  Coefficients, the measured |Δci| per colour bin, and what the
  conservative bound costs: [The ci cascade](/scripts/catalog/photometry/README.md#the-ci-cascade).
  GSPC and `I/239` B−V are observed-convention like
  the relation (they de-redden at build time); the spectral and solar
  tiers stay intrinsic.
- **The designation constellation is keyed on the DESIGNATION, not on
  `gaia_source_id`.** A Bayer or Flamsteed name is fixed by nomenclature — it
  predates the 1930 [Delporte 1930](/data/papers/index.md#delporte1930) boundaries and does not migrate when proper motion
  carries the star across one — so no positional or per-record editorial cell
  may supply it. IV/27A keyed on the record's own HD/HIP is the source: a
  designation → designation cross index asserts no binding to a Gaia source, so
  it needs no binding gate and, unlike the label overlay, reaches the bright
  tier Gaia saturation excludes (Fomalhaut). It covers 3,180 of the 3,303
  Bayer/Flamsteed-bearing records against the source_id route's 2,474, with
  zero disagreements. GCVS fills only what IV/27A leaves empty.
- GCVS variability keys on HIP/HD exactly as today — the overlay
  supplies both.

No binary-format change: the v9 layout, stride, and field set are
untouched by the driver swap. Record **order** still changes (absmag
re-derivation reshuffles the brightest-first sort) — see [§ 7](#7-identity-and-ordering-rules).

## 6. Parity — the gate on any membership change

Any change to catalogue membership or field sourcing (the driver swap,
a floor move, a Gaia DR transition) is gated by a **parity ledger**
comparing the before and after builds, committed as a build artifact /
test fixture:

1. <a id="61-record-parity"></a>**Record parity.** Every prior record either produces a record
   resolving to the **same SID**, or appears on a dropped list with a
   reason code from a closed enum (`merge:<survivor>`,
   `split:<siblings>`, `out-of-scope`, and the four **park** codes
   `refused_no_defensible_parallax`, `no_parallax_published`,
   `no_v_magnitude`, `no_position`, plus the
   spine retirement's `admitted:*` / `component:*` / `binding:*` codes of
   [§ 3.1](#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries), which ledger additions and identity outcomes the same way). No
   silent drops: a count that moves without a ledger entry fails the gate. The
   four park codes are **not** dissolutions: the record reaches no owned
   parallax, no V or no direction and so cannot be built, but it stops being
   produced while its SID and identity survive ([§ 7](#7-identity-and-ordering-rules), `docs/sid.md`) and Gaia
   DR4 reinstates it. A record needs a place AND a brightness, which is why
   the V and direction residuals park on the same ledger as the parallax
   ones rather than dropping through a gate.
   `data/membership/parked-ledger.tsv` is that ledger, gated
   by `scripts/catalog/membership/membership-manifest-gate.test.ts`, which
   subtracts it from the manifest by key before comparing designation
   multisets.
2. <a id="62-label-parity"></a>**Label parity.** Per-identifier coverage must not regress; every
   previously-named record keeps a name or is listed with a reason.
   Overlay-vs-spine designation flips are enumerated with disposition
   ([§ 4](#4-how-hd-reaches-gaia) precedence) — `data/classic-ids/label_flips.tsv` is that ledger, and with
   the derived-only fills, moves and GJ renumberings applied after the merge
   ([Settling a derived-only cell](/scripts/catalog/membership/merge-derivation/README.md#settling-a-derived-only-cell))
   it is the COMPLETE delta: `scripts/catalog/classic-ids/parity-ledger.test.ts`
   holds every SID canonical key either removes to a same-as bridge, gate (i)
   holds the manifest to the spine and (iii) the built catalogue to the
   manifest, and that chain is what keeps "every SID is preserved by
   construction" checkable now that labels are no longer the spine's verbatim.
3. <a id="63-field-parity"></a>**Field parity.** |ΔV|, |Δabsmag|, |Δci| distributions pinned
   (p50/p99/max) once reviewed; spectral-string change count pinned.
4. The dropped and merged lists must agree row-for-row with any SID
   ledger writes ([§ 7](#7-identity-and-ordering-rules)).

The frozen regression corpora (known-stars, sky-position,
multi-star-regression) stay green throughout — they pin the
famous-star surface a driver change is most likely to disturb.

The driver swap's instantiated ledger — all four axes, the disposed
review queues, and the identity-event enumeration (five Gliese
bridges, zero ledger writes) — is
[The swap parity ledger](/scripts/catalog/spine/README.md#the-swap-parity-ledger).

## 7. Identity and ordering rules

Applications of `docs/sid.md` (which remains the authority):

- **Presence ≠ identity.** A record a membership change stops
  producing is a presence event: its ledger row goes unreferenced —
  no retirement ([§ 4.4](/docs/sid.md#44-allocation)). `retire`, `merge` and
  `reinstate` events (`data/sid/events.tsv`) are written only for identity events (a duplicate pair collapsing onto
  one Gaia source is a merge; a class split follows the split rule),
  enumerated off the parity ledger.
- **SID stability through membership changes.** Allocation resolves by
  designation class, so a record that survives with any of its
  designations intact keeps its SID. The spine preserves designation
  sets by construction.
- **URL refs must be SID-encoded before any membership or ordering
  change.** Index-encoded star refs break under re-sorting alone —
  field re-derivation reshuffles record order even when membership is
  unchanged. CI's diff gate on the SID registry the build writes then
  ties ledger ⟷ artifact consistency into the same PR as the change.

## 8. Gaia DR transitions — what re-pulls and what never does

- The classic-side joins and slices (IV/25, IV/27A, V/50, CNS5, I/239,
  I/259) are DR-independent and never re-pull. The SIMBAD pulls are
  DR-independent too; they refresh on their own cadence.
- The DR-scoped hops swap tables: TYC→source_id and HIP→source_id move
  to the new release's best-neighbour analogues; per-source_id pulls
  (astrometry, Apsis, NSS, synthetic photometry, distance posteriors)
  re-run through `scripts/refresh/` ([Refreshing data when DR4 lands](/scripts/refresh/README.md#refreshing-data-when-dr4--new-at-hyg-lands)); spine
  `gaia_dr3:` ids bridge through [§ 6](/docs/sid.md#6-gaia-data-release-reconciliation) reconciliation.
- The photometric transform ([§ 5](#5-per-field-cascades-and-rescue-tiers)) gets the new release's successor
  calibration.
- A deeper magnitude pull re-runs [§ 6](#6-parity--the-gate-on-any-membership-change) in additive mode **on identity**:
  every existing SID survives, a component the deeper catalogue resolves
  retires only through a `retire` or `merge` event in `data/sid/events.tsv`, and no object
  is drawn twice. **Field values on existing records may move**: companion
  promotion, anchor-flux conservation and system distance coherence read
  the record set rather than the manifest, so a deeper catalogue
  re-anchors systems that were already there — onto the better-measured
  source, never merely the newer one. `pnpm run validate:record-parity`
  gates the identity half and reports the moved fields
  ([Additive-mode record parity](/scripts/catalog/validate/README.md#additive-mode-record-parity));
  what the V ≤ 11 floor moves and why is
  [What the floor moves that was already there](/scripts/catalog/membership/magnitude-term/README.md#what-the-floor-moves-that-was-already-there).

**Dead patterns — do not rebuild:** a bright/fill two-tier hybrid
membership; positional joins at any stage; live SIMBAD in the build; a
keep-list file separate from the membership term; re-deriving a Gaia
*binding* from a raw cross-walk without the [§ 4](#4-how-hd-reaches-gaia) gate — a frozen
designation may admit a record ([§ 3.1](#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries)), it never binds one.

## 9. Testing a proposed identifier rule before building it

**Which witness decides an identifier's star.** When sources put one HIP, HD,
HR or GJ on different stars of a system, rank the evidence, highest first:

1. **The catalogue that issued the identifier, as it recorded it.** A HIP
   means what Hipparcos measured: its own position, and for a double-star
   entry the component its astrometry refers to. An HD means the star the HD
   catalogue printed. A component letter is the one WDS assigns.
2. **A position measurement.** The issuing catalogue's position, carried to
   the other catalogue's epoch with the star's proper motion, landing on one
   source well inside the separation of the system's stars. For a HIP that is
   its HIP2 position against every pulled Gaia source near it
   ([The star a HIP names](/scripts/catalog/membership/positional-witness/README.md#the-star-a-hip-names)):
   HIP 84405 lands 0.015″ from 36 Oph B. Gaia's own HIP cross-match often names
   the companion of a close pair, so its distance decides only where the
   position names none. Where positions cannot separate the stars, measured brightness
   against each component breaks the tie
   ([Crossed HD numbers](/scripts/catalog/classic-ids/crossed-hd/README.md#crossed-hd-numbers)).
3. **Curated cross-identifications** — SIMBAD, IV/25, IV/27A, I/239's HD
   column, ORB6's HIP. They record what someone concluded, not what was
   measured. They decide only where ranks 1 and 2 are silent. A disagreement
   between two of them is settled at rank 1 or 2, never by preferring one.
   Where ranks 1 and 2 are silent and the curated listings disagree, nothing
   decides: the identifiers ship as they are and the pair is an undecided row
   in the catalogue invariants' identifier rule
   ([rule 3](/scripts/catalog/validate/invariants/README.md#3-each-identifier-names-one-component-or-is-marked-a-blend))
   until a measurement settles it.
4. **A blend keeps its number as the system's.** Where the issuing catalogue
   measured several stars as one entry (a match farther off than its stars'
   separation, or stars closer than it resolved), the identifier names the
   system. It ships on the primary, and no curated listing moves it to a
   secondary.

Measure a rule's **premise**, not just its acceptance afterwards. A stated rule
in this space routinely rests on a claim a second witness refutes, and the
measurement is cheaper than the implementation plus the revert.

**A limit comes from measurement errors or odds, never from a number fitted to
today's data.** This holds for every limit that decides anything in the
catalogue, not only identifier rules. A cut-off chosen because it fits — 2″,
50 mas/yr, 3 or 10 times the error read off the current distribution — is a
fudge factor: it is picked at one point in time and stops being right when the
distribution changes, which a scientific product cannot accept. Use instead,
in this order:

1. **No limit.** The measurements decide between the candidates: the nearer of
   two, each distance weighed by its own errors.
2. **The odds of the match against chance**, with the scatter recomputed from
   the data by a test. Such odds may carry an accepted error rate, which states
   how often being wrong is accepted. Measure how often the match is wrong at
   each candidate rate, and every other input the odds assume, then propose a
   rate to the owner with that evidence; never assume one. A test of whether
   two measurements agree belongs here too: a multiple of their combined error
   is allowed only as a stated rate of wrongly calling a true match different,
   measured on real data and proposed the same way.
3. **A limit derived from a physical or instrumental fact**, citing the fact.

A question to the owner never offers a fitted cut-off as an option. Where none
of the three is known to work, say so and propose a design session.

**Ask what the RECORD is, not what one of its designations names.** A record is
its Gaia binding — the id the manifest justified and `readStars` builds from —
so SIMBAD's object for that source outranks any printed cross-index keyed on a
TYC, HIP or HD the row also carries. Worked example: IV/25, SIMBAD-by-TYC and
I/239 all call eps Boo's own TYC HD 129988 (eps Boo B), so a rule keyed on any
of them ships Izar under its companion's number, because the record's source is
SIMBAD's eps Boo. Applying that test to 23 contested rows split them
9 move / 12 refuse / 2 silent, where every TYC-keyed reading said 23.

**Discriminators that look like evidence and are not.** A catalogue's presence
or absence column is not a component attribution:

- *"Of two HD numbers sharing a designation, the one carrying a HIP is the
  star"* — picks eps Boo B over Izar.
- *"The number carrying no HR and no HIP is the secondary"* — on half the rows
  it fires, SIMBAD holds ONE object, so it splits a star.
- I/239's HD for a HIP is the same trap: Hipparcos resolved a close pair as one
  star, so its HD is whichever component the blended entry printed.

**Query SIMBAD live** (ADQL over `basic JOIN ident`, through
[the TAP backend](/scripts/refresh/pull/README.md#the-tap-backend), which falls
back to its mirrors) before acting on IV/25, IV/27A, I/239 or V/50 alone — one
printed catalogue is not a witness for an identifier attribution. `ORDER BY`
rejects a qualified column name there.

**Measure the change's own side effects, not only its target**, and check past
the field: HR rides HD through V/50, freeing a designation lets the primaries
admit the sibling, and both mint records and SIDs. Hold any new count against
the sibling count on the other side of the same rule — widening the classic-ID
binding gate passed 0 where the record side passes null for a missing HIP,
silently applying the sibling-letter gate on one side only, and read 692
rejections against the derivation's 119. The count is what caught it.

**Ask whether the fix needs building at all.** Of 34 numbers withheld by one
proposal, 6 already had a manifest row of their own carrying the number, all
parked for want of a parallax — so the label rule was never the blocker.

**Prefer replacing a prose figure with a build count.** A figure measured over
the parked set or the manifest goes stale with every membership change.

**A refutation is a result, and it has to be recorded where the next session
meets it** — in the bead's close reason and here — or the refuted rule gets
re-proposed by whoever reads only the original reasoning.
