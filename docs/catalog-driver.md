# Catalogue driver — Gaia-native membership + classic-ID label overlay

The contract governing how catalogue membership, identifiers, and
per-field values are sourced. Astrometry and distances (direction cascade +
distance stack) are `docs/science-catalog-ingestion.md`'s; this document
covers everything else. The decision record — audit empirics, per-child
traceability, phase sequencing — lives in bd (epic `stellata-3bsf`,
design gate `stellata-3bsf.1`). External tables verified against
VizieR TAP 2026-07-27; [§ 5](#5-per-field-cascades-and-rescue-tiers)'s value sources (I/360 GSPC, I/259, SIMBAD)
verified against VizieR/ESA TAP and SIMBAD 2026-08-14
(`stellata-3bsf.21`). The naming-authority ladder (proper/Bayer
display names, search aliases) is `docs/star-naming.md`.

## 1. The driver model

Three concerns are kept apart:

```
membership(floor) = THE PRIMARIES' STARS ∪ MAGNITUDE PULL(floor)
labels            = the primaries' designation links (seeds) + classic-ID overlay (frozen CDS joins)
fields            = per-field source cascades keyed on gaia_source_id
```

- **The primaries' stars** ([§ 3](#3-the-primaries-term)): every star a frozen
  primary catalogue names by a classical designation,
  [seeded from the primaries' own links](/scripts/catalog/membership/seeding/README.md).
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

Binding a star to Gaia by position alone is forbidden: a position may confirm
or settle what a designation proposes
([The four sources, in precedence order](/scripts/catalog/membership/binding/README.md#the-four-sources-in-precedence-order)),
never found a binding for a designation no source links.

Companion promotion (`multiples.tsv` secondaries) is
driver-independent and unchanged; only its anchor records re-derive
fields.

## 2. Identifier sources — frozen CDS files, not live SIMBAD

Per [Frozen external data](/data/README.md#frozen-external-data), the build never touches
the network; live SIMBAD/VizieR resolution is **rejected** for
identifiers (unreproducible, unauditable, component-level
cross-IDs churn). SIMBAD supplies enrichment values only (sp_type, WDS
cross-IDs, and [§ 5](#5-per-field-cascades-and-rescue-tiers)'s bibcoded bottom-of-cascade value tiers) — never
identity. From a frozen pull it may supply one **label value**, a Flamsteed number, below
every printed source and within the count Flamsteed gave the constellation
([The rule](/scripts/catalog/flamsteed/README.md#the-rule)). A label keys no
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
  positions, attests GJ numbers, and founds the records of stars no Tycho-2 entry or HIP
  is ([The V/70A cohort](/scripts/catalog/membership/seeding/README.md#the-v70a-cohort)). **CNS5 is
  volume-limited to 25 pc**, which bounds it to ~62% of AT-HYG's `gl`
  labels (measured at ingest, 2026-07-28): 91% of the 1,126 misses lie
  beyond 25 pc (median 31 pc, p90 89 pc), in the Gliese-Jahreiß / NLTT
  supplement numbering CNS5 does not enumerate. Those labels come from
  V/70A ([The GJ of a seed](/scripts/catalog/membership/seeding/README.md#the-gj-of-a-seed)). Only the keyed/covered pair
  behind that ~62% is pinned in build-counts — the distance figures are
  derived prose, so recompute before gating on them
  ([Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority)).
- V/50's 14 HD-less HR entries are non-stellar (novae/SNe, four
  clusters, M 31): out of scope by class, pinned as an exact set in
  the parity ledger's gates.

The frozen files landed in `data/classic-ids/` (plus the `I/239` V slice
in `data/hipparcos/`), joined into a source_id-keyed overlay by
`pnpm run build:classic-ids`. **The overlay covers part of each
identifier's labels and has no row at all for <!-- count:membership-manifest/membership.overlay.bright.without-row -->116<!-- /count --> stars at
V ≤ 3**, against <!-- count:membership-manifest/membership.overlay.bright.with-row -->64<!-- /count --> it does carry — Gaia saturates near G ≈ 3, so a source_id-keyed table
structurally cannot carry Vega, Sirius or Betelgeuse. Those records
take their labels from [the seeds](/scripts/catalog/membership/seeding/README.md), so label parity ([§ 6.2](#62-label-parity)) is a
property of overlay ∪ seeds.
Per-identifier figures and the three structural bounds behind them:
[Coverage](/data/classic-ids/README.md#coverage--the-overlay-is-a-union-term-not-the-label-authority).

## 3. The primaries' term

### 3.1 The membership rule

**The rule.** Membership is the set of stars a frozen primary names by a
classical designation — HD (IV/25, V/50, I/239's HD column), HR (V/50),
Bayer / Flamsteed (WGSN, IV/27A), HIP (I/239), GJ (CNS5, V/70A), IAU proper
name (WGSN) — keyed on that designation, with a `gaia_source_id` **derived**
from the TYC and HIP cross-walks, CNS5 and SIMBAD's frozen cross-IDs through
the [§ 4](#4-how-hd-reaches-gaia) gates, or settled by a committed review disposition where the sources
disagree with each other or reach nothing at all
([The four sources, in precedence order](/scripts/catalog/membership/binding/README.md#the-four-sources-in-precedence-order)).
Every star the rule names is
admitted, by one path whichever catalogue names it
([Seeding](/scripts/catalog/membership/seeding/README.md)): a Tycho-2 entry IV/25
numbers and the HIP that sits on it are one record, V/70A's and CNS5's other stars
follow, and an entry whose every HD another record ships is that star's
component — <!-- count:membership-manifest/membership.on-record.every-hd -->336<!-- /count --> of them, on `data/membership/component-ledger.tsv`
([An entry that is a component](/scripts/catalog/membership/seeding/README.md#an-entry-that-is-a-component)).
A record walks the [§ 5](#5-per-field-cascades-and-rescue-tiers) cascades, and one no owned parallax or V reaches
parks on the parked ledger — Tycho-2 publishes no
parallax, so most of the ~4.5k with neither a DR3 neighbour nor a HIP park,
as do CNS5's 514 without a DR3 id, which no V tier reaches. Identity rides
on the manifest's `binding` column
([its classes](/scripts/catalog/membership/README.md#columns)). The review queue is
`data/membership/binding-review.tsv`, with its dispositions beside it; a
disposition settles any record.

**Which designations name one star is the primaries' own statement.** They
publish the links — IV/25 TYC↔HD · Tycho-2's `hip` column TYC↔HIP · I/239's `HD`
column and IV/27A HIP↔HD · V/50 HR↔HD · CNS5's `hip` GJ↔HIP · V/70A's `HD`
column GJ↔HD — and each record is seeded from them
([Seeding](/scripts/catalog/membership/seeding/README.md)):

- a **HIP** sits on the entry Tycho-2 prints it on; where that is two entries, on
  the one the pair rule names (the owner's, 2026-11-14, reordered 2026-12-13):
  **HIP2's position decides, else Gaia, else review**
  ([The pair rule](/scripts/catalog/membership/merge-derivation/pair-rule/README.md#connected-is-not-unique--the-pair-rule));
- an **HD** is IV/25's for the entry, else the HIP's in I/239 or IV/27A, less one
  IV/25 gives another star and SIMBAD does not give this one
  ([The HD of a seed](/scripts/catalog/membership/seeding/README.md#the-hd-of-a-seed)),
  and the **HR** is V/50's for it;
- a **GJ** is CNS5's by Gaia source or HIP, else V/70A's by HD or by position
  ([The GJ of a seed](/scripts/catalog/membership/seeding/README.md#the-gj-of-a-seed)):
  <!-- count:membership-manifest/membership.seed.gl.v70a-hd -->1,333<!-- /count --> by V/70A's HD, <!-- count:membership-manifest/membership.seed.gl.v70a-position -->700<!-- /count --> by its position,
  <!-- count:membership-manifest/membership.seed.gl.cns5-source -->276<!-- /count --> and <!-- count:membership-manifest/membership.seed.gl.cns5-hip -->34<!-- /count --> by CNS5;
- what no link decides is a **reviewed cell disposition**
  ([Disposing a queued cell](/scripts/catalog/membership/merge-derivation/README.md#disposing-a-queued-cell)),
  each resting on a cited measurement.

**The parity gate.** Membership is a pure function of committed inputs, so the
build emits a committed **membership manifest**
(`data/membership/membership-manifest.tsv`, the records seeded from the
primaries, plus the magnitude term) — one
row per admitted record: admitting designations, route, source_id and its
provenance class — regenerated in CI and diffed like
`classic_id_overlay.tsv`. Those counts are sums of the membership stage's
`membership.admit.*` codes in
`scripts/catalog/membership/membership-manifest-expected.json`, which the gate
pins — so read them there rather than from any prose restating them. Columns
and sort order: [Columns](/scripts/catalog/membership/README.md#columns). The gate
asserts three things: (i) the manifest is the last release's plus exactly the
listed differences, records paired by the SID class they resolve to
([The release baseline](/scripts/catalog/membership/release-baseline/README.md)); (ii) every
IV/25 entry and I/239 HIP is on a record or on the component ledger; (iii) the built catalogue's designation multiset
equals the manifest's, over every manifest row less the [§ 6.1](#61-record-parity) parks. A fourth
assertion holds that a designation two records share is one each of them has a HIP
beside, which is what says every mint keys `hip:` / `hd:` /
`gl:` rather than falling through to a Gaia id. Labels and
membership come from one join, and `readStars` reads the manifest's cells as
final, so there is no second designation set to flip against. The label merge
runs in `build:membership`, keyed on the derived binding, and writes `label_flips.tsv` — one producer, and the label-parity ledger
of [§ 6](#6-parity--the-gate-on-any-membership-change).

## 4. How HD reaches Gaia

**Primary route: HD → TYC (IV/25) → source_id (tycho2tdsc merge).**
An HD from IV/25 always arrives with a TYC id,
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

**Precedence:** the mechanical overlay wins over the seeded designations on
disagreement; Izar is the case that settled it (AT-HYG printed HR 5505,
IV/27A and V/50 say 5506, and ε Boo IS HR 5506). Every flip is enumerated in
the parity ledger (`data/classic-ids/label_flips.tsv`). Where the overlay or
the seed puts a close pair's HD on the wrong star of it, four witnesses decide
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
one: the merge may not turn an unambiguous seeded designation into an ambiguous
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
component B where its earlier label was A — the label flips and the SID survives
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
`stellata-3bsf.21`). Every cascade below is sourced first-hand end to end.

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
magnitude-bound**. Membership-wise both are the primaries' rows; the tiers
select per-field sourcing:

| Field | Cascade (first hit wins) |
|---|---|
| direction / xyz | SHIPPED — Gaia DR3 5p → HIP2 → Tycho-2 position, PM-propagated to J2016 from its per-star, per-coordinate mean epochs (record's own TYC) → CNS5 astrometry, from the row's own `pos_epoch` (GJ) → SIMBAD coordinates (bibcoded, J2000) → curated (Sol) |
| space-motion velocity | SHIPPED — PM from whichever tier direction selected (Gaia / HIP2 / Tycho-2 / CNS5 / SIMBAD) + rv; where that tier states a position but no PM, a designation-keyed rescue cascade (Tycho-2 by TYC → CNS5 by GJ → Gliese `V/70A` by GJ → bibcoded SIMBAD, Gaia-bibcode skip rule below) supplies the tangential term, and carries that tier's position to J2016.0 as well so the two read one motion; zero where that too finds nothing |
| distance | SHIPPED — the smallest-error parallax among Gaia DR3, HIP2 (own HIP, above an S/N floor) and Gliese `V/70A` trigonometric ([The smallest error wins](/scripts/catalog/distance/parallax/README.md#the-smallest-error-wins)); where Gaia wins it, the B-J posterior (the geometric one for a star its own dust dims), else LMC kinematic, else the inversion; a [published distance](/data/dust-dimmed/README.md) comes before them all (R CrB) → CNS5 parallax, ahead of `V/70A` where neither Gaia nor HIP2 measures → SIMBAD `plx_value` (bibcoded) → a bound sibling's clean DR3 parallax → `V/70A` photometric estimate → curated (Sol); no owned parallax is a [§ 6](#6-parity--the-gate-on-any-membership-change) ledger drop |
| V magnitude | SHIPPED — [Riello 2021](/data/papers/index.md#riello2021) transform V = G − f(BP−RP) inside validity, BP−RP combined with the star's own Tycho-2 entry's, each weighted by its error, where a close neighbour may be mixed into Gaia's ([Whose colour it is](/scripts/catalog/photometry/gaia-photometry/README.md#whose-colour-it-is)) → printed HIP V (`I/239` Vmag) → Tycho-2 V = VT − 0.090(BT−VT) ([ESA 1997](/data/papers/index.md#esa1997)) → Gliese `V/70A` printed `Vmag` → curated (Sol). **No SIMBAD flux tier**: Gliese reaches every row Tycho-2 misses, and SIMBAD publishes no `V` flux at all for the nine it would have been asked for. A star its own dust dims takes the V a paper says it holds between fades, else the brightest of the first two and GCVS's V at maximum light ([Dust-dimmed stars](/scripts/catalog/photometry/README.md#dust-dimmed-stars)). A star the viewer pulses takes the middle of the V range GCVS prints for it ([Pulsating stars](/scripts/catalog/photometry/README.md#pulsating-stars)) |
| absmag | always derived from (V, distance) + build-time de-extinction — one code path, no tabulated absmag |
| ci (B−V) | Gaia Table-5.9 relation, BP−RP ≤ 1.75, at the same colour V reads → printed `I/239` B−V (HIP) → GSPC synthetic B−V (BP−RP ≤ 3.0, a **measured** bound — see the ci bullet) → intrinsic spectral-class colour → solar. For a star its own dust dims, the catalogue that read it brighter goes first |
| spectral string | SIMBAD sp_type (in-tree; request set keyed source_id → HIP → TYC) → unknown |
| radial velocity | SHIPPED — Gaia DR3 `radial_velocity` on a 5p row → SIMBAD `rvz_radvel` (bibcoded; Gaia-bibcode skip rule below) → zero radial term |
| constellation (position) | IAU-positional assignment, catalogue-wide; no source states one per row |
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
  the printed AT-HYG cell carried was 20,241: BP−RP > 1.75 (red) 18,281 ·
  no source_id 1,324 · G < 4 saturated 566 · photometry gaps 70. It now
  routes `printed_hip_bv` **10,341** · `gspc` **9,169** ·
  `spectral_derived` **279** · `solar_fallback` **1,525** — a 1,804-row
  derived residual against the ≈1.0–1.5k this section projected, and the
  right colour family since it is M-class dominated. **No Tycho BT−VT ci
  tier for these rows**: the [ESA 1997](/data/papers/index.md#esa1997) colour transform's validity ends near BT−VT ≈ 1.8,
  exactly this population — adopting it would rebuild the out-of-validity
  transform the printed cell embeds. Extending the Table-5.9 relation past
  1.75 is equally inadmissible: note (k) publishes that range **for M
  giants only**, a luminosity class we cannot assert here.

  **Two corrections to what this section projected**, both measured at
  implementation and both recorded in
  [Why the GSPC tier does not gate on the flag](/scripts/catalog/photometry/colour-index/README.md#why-the-gspc-tier-does-not-gate-on-the-flag):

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
     up to BP−RP 3.0, breaking to 0.135 above it; the paper's Sect. 3.2 independently
     reports the standardisation holding to <10 mmag on red giants out
     to BP−RP 3.5. The one caveat the paper adds rather than removes is
     on the **bright** side: past `G` ≈ 11.5 a BP/RP spectrometer
     configuration change costs XP's internal calibration its millimag
     accuracy, so this tier knowingly reads XP spectra outside their
     best-calibrated regime, bounded by the |Δ| measurement above.
- **rv** — SHIPPED (`stellata-3bsf.27`, 2026-08-15). The printed cell
  covered 7,126 rows (AT-HYG's `rv_src`: HYG 7,965 · OTHER 871 · G_R2 295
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
     differing, and every `gl` cell of the day resolved in it.
     Retiring the printed cell therefore costs no record and moves no
     value. Detail: `data/gliese/README.md`.

  The Tycho-2 tier applies the [ESA 1997](/data/papers/index.md#esa1997) `V = VT − 0.090(BT−VT)` **ungated**,
  and codes the rows outside `BT−VT` ∈ [−0.25, 2.0] — wider than the paper's
  −0.2 < `BT−VT` < 1.8 — as `brightness-colour.v.tycho2.outside-bt-vt-range`
  (<!-- count:build-catalog/brightness-colour.v.tycho2.outside-bt-vt-range -->3<!-- /count --> today), on both the red and the blue side, where the linear form runs bright. Gating there would not hand those
  rows to a better tier — none carries a `gl`, so nothing sits below them —
  it would cost each its only V and hence its record, a row with no V being
  a [§ 6.1](#61-record-parity) park. That is the opposite call from the ci cascade's refusal to
  extrapolate Table 5.9, and the difference is that the ci cascade HAS
  tiers underneath.
- **direction / PM** — SHIPPED (`stellata-3bsf.26`).
  `directionAthygPrinted` 61 / `velocityAthygPm` 60 retire into the tiers
  below, residual **none 0** on both axes over the rows of the day (the
  primaries then admitted 27 rows no tier states, which [§ 6](#6-parity--the-gate-on-any-membership-change) parks as
  `no_position` rather than dropping):

  | | Tycho-2 | CNS5 | SIMBAD | curated | none |
  |---|---|---|---|---|---|
  | direction | 43 | 4 | **13** | 1 (Sol) | **0** |
  | PM | 40 | 4 | **13** | — | **4** (zero tangential term) |

  **The measured split moved twice before it landed, and neither move was
  a routing change.** The 2026-08-25 measurement read SIMBAD 9 and none 4;
  the four were GJ 3775 / 3981 / 4192 / 4212, outside CNS5's 25 pc volume
  limit and carrying a `gaia_source_id` DR3 does not publish because it is
  a DR2 id ([its disposition](/scripts/catalog/membership/binding/README.md#a-disposition-is-the-authority-wherever-one-keys-a-row)). `stellata-3bsf.30`'s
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
  position is a pair's light-centre rather than one star's place.
  Both are counted rather than gated: no tier sits below this one for a
  TYC-keyed row, so gating either would cost the record. A V from any
  Tycho-2 row counts as a system blend.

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
  of the 273 AT-HYG's `pm_src` read `G_R2`, and the printed cell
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
- **distance** — SHIPPED (`stellata-3bsf.28`). `distVia` over the
  rows of the day: `bailer_jones` **310,070** · `lmc_kinematic`
  **54** · `gaia_dr3_inversion` **175** · `hip2_parallax` **2,502** ·
  `cns5_plx` **16** · `gliese_plx` **40** · `simbad_plx` **93** ·
  `pair_member_parallax` **8** · `curated` **1** · `none` **298**.
  `applyBailerJonesOverride` no longer gates on a printed `dist_src`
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
  were not membership rows, so nothing had ever asked for them — which is a third
  contribution to a union that had two, and the same fault the second one
  was added to fix ([The request is a union](/scripts/catalog/astrometry-request/README.md#the-request-is-a-union-and-why-that-is-not-a-compromise) in
  `scripts/catalog/astrometry-request/README.md`).

  **Validation independence is now real for this field.** A record whose
  distance came from `simbad_plx` is excluded from both SIMBAD-based
  distance validators — the sample harness reads
  `data/membership/simbad_sourced_distances.tsv`, the in-build regression check
  reads `distVia` directly. Until this cascade there was no SIMBAD
  distance tier for the rule to bite on.
- **spect** — SIMBAD's `sp_type`, by the widened request set; a row it
  does not reach displays as unknown.

Rules:

- **Residual policy — strict, first-hand only.** A tier is *owned* iff
  its value traces to a frozen in-tree file we pulled from a named
  catalogue, keyed on `gaia_source_id` / TYC / HIP / HD / GJ /
  designation. A compiled catalogue's printed cells never qualify — not even
  provenance-tagged transcriptions whose `*_src` names a citable
  upstream (considered and rejected: a value we cannot re-pull is a
  value we cannot verify). Rows no owned source reaches fall to derived
  tiers (spectral colour, zero rv, zero tangential term), **enumerated
  and pinned, never implied**. Cells with `*_src = OTHER` are
  unattributable and drop unconditionally. A row left with **no** owned
  distance or direction cannot ship silently: it becomes a membership
  event adjudicated through the [§ 6](#6-parity--the-gate-on-any-membership-change) parity ledger with an explicit
  dropped-list reason code. **Record survival is not a goal in
  itself**.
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
- **No-Gaia tier** = manifest rows with an empty `gaia_source_id`: every cascade
  bottoms out at **designation-keyed first-order tiers** (Tycho-2 by
  TYC, CNS5 and Gliese `V/70A` by GJ, SIMBAD by HIP/GJ ident). Being designation-keyed is also what
  makes the cohort unreachable from the frozen corpora, which address a
  record by HIP / Gaia id / proper name and so can name none of the 43
  Tycho-2-tier records.
- **Binding-gate note.** GSPC and the SIMBAD values pull consume the
  manifest's already-gated `gaia_source_id`/HIP keys (same shape as Apsis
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
  conservative bound costs: [The ci cascade](/scripts/catalog/photometry/colour-index/README.md#the-ci-cascade).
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
- GCVS variability keys on HIP/HD, and only where the star stands at GCVS's position ([The position check](/scripts/catalog/parse/gcvs/README.md#the-position-check)) — the overlay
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
   component ledger of
   [§ 3.1](#31-the-membership-rule), which names the record that holds each primary's row founding none). No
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
   Every cell a record ships otherwise than the last release did is a row of
   `data/membership/release-changes.tsv` or `release-rekeys.tsv`
   ([The two lists](/scripts/catalog/membership/release-baseline/README.md#the-two-lists)),
   the COMPLETE delta: `release-baseline.test.ts` holds every SID key it
   removes to another name of the same star or a retirement, gate (i)
   holds the manifest to the release and (iii) the built catalogue to the
   manifest, and that chain is what keeps "every SID is preserved by
   construction" checkable.
3. <a id="63-field-parity"></a>**Field parity.** |ΔV|, |Δabsmag|, |Δci| distributions pinned
   (p50/p99/max) once reviewed; spectral-string change count pinned.
4. The dropped and merged lists must agree row-for-row with any SID
   ledger writes ([§ 7](#7-identity-and-ordering-rules)).

The frozen regression corpora (known-stars, sky-position,
multi-star-regression) stay green throughout — they pin the
famous-star surface a driver change is most likely to disturb.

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
  designations intact keeps its SID.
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
  re-run through `scripts/refresh/` ([Refreshing data when DR4 lands](/scripts/refresh/README.md#refreshing-data-when-dr4-lands)); the manifest's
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
designation may admit a record ([§ 3.1](#31-the-membership-rule)), it never binds one.

## 9. Settling a disputed fact, and testing a rule before building it

**Read a disputed fact's origin before saying who is right, whatever the
field.** The **origin** is whoever first recorded, measured or granted the
fact: the catalogue that issued a number, the survey that measured a magnitude,
the body that approved a name, the authors or agency that set a table's terms.
Everything else that prints it is a copy. Where the origin is out of reach, a
published study that worked from it and reports what it says can be read in its
place: name the study as what was read, and say the origin was not.

1. **No source is called wrong, misprinted or outranked until the origin has
   been read.** This covers a question to the owner, a correction row, a rule
   and a ticket's stated cause. State what the origin says and where: table and
   column, or paper and page. SIMBAD and IV/27A agree against the IAU list on
   47 Oph, yet [Wagman 1987](/data/papers/index.md#wagman1987), p. 219, a study
   of Flamsteed's own catalogue, which we have not read, shows the IAU list
   right.
2. **Copies that agree are one witness, not several.** A cross-index and SIMBAD
   repeating one listing do not outvote the source they disagree with. Nor does
   SIMBAD alone refute IV/25 on a Tycho-2 star's HD: neither issued the number.
3. **A value means what its origin defines.** Its band, epoch, component and
   units come from the origin's own description, its ReadMe or paper, not from
   the column name or another catalogue's label. Tycho-2's 6.34 and 6.75 for
   π Aql A and B are `VT`, not Johnson V.
4. **Origin not read → say so.** Write "origin not read", name the document that
   would settle it, and ask the owner for it if it is out of reach. Until then
   nothing decides, and no correction is committed. The journal's
   copyright policy does not answer for SB9's tables while the page of SB9's
   own authors is unread: that page names no licence
   ([Provenance](/data/sb9/README.md#provenance)).

Reporting an error to the catalogue that prints it goes through the errata
register, `data/errata/README.md`, which has its own bar.

**Which witness decides an identifier's star.** The same rule worked out for
identifiers. When sources put one identifier or name, of any catalogue, on
different stars, rank the evidence, highest first. A rank is silent when it has
been read and does not say. Ranks 1 and 2 both start from the origin's own
record, so while that is unread rank 3 decides nothing either: where
listings disagree, a shipped row resting on one of them alone is undecided
([the crossed HD pairs](/scripts/catalog/classic-ids/crossed-hd/README.md#crossed-hd-numbers)
list theirs).

1. **The origin, as it recorded the identifier.** A HIP means what Hipparcos
   measured: its own position, and for a double-star entry the component its
   astrometry refers to. An HD means the star the HD catalogue printed, a
   Flamsteed number the star Flamsteed catalogued, a Bayer letter the star first
   given it, a variable-star name the star the GCVS gave it to, a proper name
   the star the IAU approved it for, a component letter the one WDS assigns.
   Any other identifier reads the same way.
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
   decides, and no listing is shown wrong. A Flamsteed number or Bayer letter
   then ships by its own order of sources
   ([Flamsteed](/scripts/catalog/flamsteed/README.md#the-rule),
   [Bayer](/scripts/catalog/naming/README.md#the-union-policy)); any other
   identifiers ship as they are and the pair is an undecided row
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
so key the question on that source, not on a TYC, HIP or HD the row also
carries. SIMBAD's object for the source says which component it is; which number
that component holds is the ranking's to decide. Worked example: IV/25, SIMBAD-by-TYC and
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
[the TAP backend](/scripts/refresh/pull/tap/README.md#the-tap-backend), which falls
back to its mirrors) before acting on IV/25, IV/27A, I/239 or V/50 alone. A
disagreement sends the question to the origin; agreement adds no witness.
`ORDER BY` rejects a qualified column name there.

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
