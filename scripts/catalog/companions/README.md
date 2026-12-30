# Companion promotion

Promotion of `data/binaries/multiples.tsv` secondaries into first-class
`catalog.bin` records, plus the renderable-companion wings bit that rides
it. This is the seam where bugs in the binary-system pipeline
(`scripts/binaries/README.md`) become user-visible.

**Promotion names nothing.** A minted record carries no printed name but the
`proper` cell of a deferred manifest row it ships as: what it
displays is composed post-sort from its structured designation set and its
WDS component letter, by the one ladder the runtime renders with
(`../naming/README.md`). So "Sirius B" is not a string this folder writes —
it is the anchor's approved name plus the letter, re-derived on both
sides.

The science of *why* each decomposition rule is what it is lives in
`docs/science-multiple-star-pipeline.md`; this file is the engineering
side — the per-row gate cascade, the field-inheritance contract, and the
counted metrics.

## Files in this area

```
scripts/catalog/companions/
  companion-promotion.ts          promoteCompanions: builds the SystemIndex
    (+ test)                      (identity/), runs the cursor walk — each
                                  row's identity, placement and mint or
                                  adoption — then the post-passes/ in
                                  order, turning their outcomes into
                                  lineage rewrites and PromotionStats.
                                  Runs before the absmag
                                  sort so promoted records take the same
                                  final indexing as everything else.
  promotion-outcome.ts            What promotion decides — RowOutcome,
                                  PromotedRow, RecordRewrite — and
                                  PromotionStats: the contract the walk,
                                  identity/ and promotion-lineage/
                                  share.
  multiples-row.ts                MultiplesTsvRow, the row every reader of
                                  multiples.tsv takes. readMultiplesTsv reads through the
                                  `MULTIPLES_TSV` codec (readArtifact,
                                  so a missing file fails the build)
                                  (../../binaries/multiples-tsv.ts) and
                                  hands promotion each row with its anchor
                                  offset already parsed, never the raw
                                  anchor cells. rowIdentifierStars marks each row (`stars`),
                                  as identifier-stars reads
                                  it. companionOwnGaiaSources:
                                  the sources single-component
                                  secondaries carry as their own, which
                                  the record walk defers to
                                  promotion
                                  (../parse/README.md#per-row-pipeline).
                                  closestCompanionBySource: each source's
                                  smallest separation, for the direction
                                  cascade's gate
                                  (../distance/README.md#the-close-companion-gate).
  subfolder-boundary.test.ts      No file under a subfolder imports
                                  companion-promotion.ts: the wiring
                                  imports them, never the reverse.
  identity/                       Which record a pair row names: the
                                  system index and the per-row identity
                                  gates (identity/README.md).
  placement/                      Where a component sits and what measured
                                  it: own fit, orbit, WDS pair or root offset
                                  (placement/README.md).
  post-passes/                    Inner-pair re-home, systemic velocity,
                                  system motion, blend split, anchor flux conservation
                                  (post-passes/README.md).
  promotion-lineage/              Promotion as a lineage stage: its reason
                                  codes, rows and invariants
                                  (promotion-lineage/README.md).
  companion-dust-pure.ts (+ test) Which of a companion's absmag and B−V are
                                  observed, so carry the A_V that
                                  de-extinction subtracts: read by the mint
                                  and by promotion's dust row.
  blend-value-gate.test.ts        The built catalogue's no-light companions,
                                  pinned toBe(N) and ratcheted down as
                                  curation gives them light of their own
                                  (#no-light-companions), and the lit
                                  companions with no magnitude of their own
                                  (`PHOTOMETRY_VIA_IS_OWN`) shipping
                                  brighter than their primary, pinned the
                                  same way; self-skips without a built
                                  catalogue.
  multiples-fixture.ts            Default-valued MultiplesTsvRow factory.
                                  A module, NOT an export from
                                  companion-promotion.test.ts: importing one
                                  test file from another re-executes every
                                  describe in it, so this suite silently ran
                                  a second time inside the multiplicity and
                                  record-index suites.
  /tests/integration/multi-star-regression.test.ts   Frozen corpus pinning promoted-companion
  multi-star-regression.tsv       records against the built catalog and the
                                  real binaries.bin — catches drift on
                                  either side of the wings correspondence.
  record-index/                   Post-sort record addressing: the row-index
                                  sidecar, the wings bit, component
                                  designations. Downstream of promotion,
                                  never read by it.
```

## Companion promotion from `data/binaries/multiples.tsv`

**A record's identifiers are the manifest's, and this folder adds none.**
Promotion mints records; it does not amend one. The manifest states each
record's HIP and Gaia source_id, its `binding` cell says on what basis, and a
cell it leaves empty is the [§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia) gate's decision rather than an omission
([The identifier columns are read, never re-derived](../membership/README.md#the-identifier-columns-are-read-never-re-derived)).
So a pair-primary row's own ids stay on the promoted companion
and never reach the anchor's record.

`companion-promotion.ts` runs BEFORE the record sort. It reads the
binaries pipeline output and adds first-class catalog records for
the secondary of every physical pair whose identifier isn't already
a record the membership manifest admitted: ~<!-- count:build-catalog/promotion.minted.keyed k2 -->4.2k<!-- /count --> companions
via real Gaia/HIP keys and ~<!-- count:build-catalog/promotion.minted.synthetic k3 -->11.7k<!-- /count --> via synthetic identifiers
in the current build (Sirius B, Achird B, Porrima B, Fomalhaut C, Algol Ab, …;
see [Promotion identity](identity/README.md)).

Each pair row's decision is a `RowOutcome`: dropped with its reason, adopted
onto a record already held (its own id or HIP, a same-as bridge, or an
earlier mint this build), or minted;
a pair's primary is `pair-anchor` when it anchors its pair (`ownStar`
when that record carries the row's own Gaia source, HIP or synthetic key) and
`primary-unresolved` when it resolves to no record, and a row in no pair is
`unpaired`. The last two park
([Promotion lineage](promotion-lineage/README.md#promotion-lineage)).
Each outcome is a lineage row, and each flag it carries a facet row of its
own (the list is [Promotion lineage](promotion-lineage/README.md#promotion-lineage)'s), so every per-row
count is a fold of its lineage codes. The [post-passes](post-passes/README.md) act on records,
not rows; each writes rows keyed on the records it changes
([Promotion lineage](promotion-lineage/README.md#promotion-lineage)), and `PromotionStats`, promotion's
derived count block, counts what no row records.

Per-row gates and resolution:

- **Identity** ([Promotion identity](identity/README.md)). A compound comp
  ("BC") drops; a
  held record named by the row's own id, never a copied one, an earlier mint, or a same-as
  bridge is adopted; a row re-serving a refused parallax, or one whose two
  ends are one record, drops; anything else mints, on its surviving ids or
  `synth-<wds_id>-<comp>`. Every held answer goes through
  `adoptExistingMember`: the anchor's designation constellation, the
  re-curation below, and anchor-dim registration.
- <a id="re-curation-of-an-already-in-catalog-member"></a>**Re-curation of an already-in-catalog member.** An existing member's
  position, brightness and velocity all descend from its own 5p solution.
  Where **Gaia rejects that solution** — `isAnchorGrade`
  (`../multiplicity/anchor-grade-pure.ts`) — AND the record's `distVia` says
  that solution is what placed it (`bailer_jones` / `gaia_dr3_inversion`;
  every other tier is an independent measurement, including a clean sibling's
  parallax lent through `pair_member_parallax`) — the curated treatment a minted
  member gets is the better source, so it is applied in place — but only
  where a minted member would have been placed off its primary, since a row
  Stage 3 gave its own per-component fit has no curated geometry to apply
  and its placement is the cascade's answer, not the rejected solution's.
  What it takes: the pair's placement off the anchor (its orbit, else the WDS (ρ, θ)), the
  anchor's `distVia` (as a minted member does — it now sits at the anchor's
  distance, not its own fit's), the anchor's systemic velocity where one was measured,
  and a **curated** brightness with its
  [Ballesteros 2012](/data/papers/index.md#ballesteros2012) colour — A+Δmag,
  the row's WDS magnitude referenced to the distance the member now sits at,
  or class→M_V. Photometry travels with the astrometry here because ONE cause
  rejects both — the brighter star's light inside the detection window — and
  BP/RP see more of it than G does. With no curated source the member keeps
  its measured V and B−V across the move
  ([Brightness invariance](../multiplicity/README.md#brightness-invariance)), never a row's `own`
  magnitude, derived at the rejected fit's distance. The spectral type is measured elsewhere and
  stays the record's own; the physical radius re-derives against it. The record keeps its identifiers and its first-class membership, so
  this adds no star and retires none. Sirius B is the case: 11.1″ from a
  star 9.91 mag brighter, RUWE 2.42 and a blended image on 18% of transits,
  and a V ≤ 11 floor admits it in its own right — its own fit put the pair
  at 19.1 AU against the measured 29.27, took M_V 11.467 against A+Δmag's
  11.360 and B−V −0.224 against the DA1.9
  [Ballesteros 2012](/data/papers/index.md#ballesteros2012) −0.443, and fed the
  systemic blend below a proper motion that dragged **Sirius A** from
  1339.4 mas/yr to 1282.7. Counted `promotion.existing.recurated.<source>`
  (`held` for the fallback), one row per member however many cursors reach
  it ([Promotion lineage](promotion-lineage/README.md#promotion-lineage)).
- <a id="collocated-double-refusal"></a>**Collocated-double refusal.** A
  record named `<its name for the anchor> <letter>` sitting bit-identical on
  the anchor (AT-HYG's convention for both members of a resolved pair at one
  printed blend coordinate) is this component, reached by name because the
  row's identifiers missed it — so minting would draw the pair twice. That is
  a membership defect, fixed by giving the record the component's identifier:
  the build throws, naming the row and the record. ξ UMa B carries its own
  Gaia source and is adopted by id before this probe runs. The probe reads
  AT-HYG's own convention and nothing else — the index it hits holds the
  manifest's `proper` cells alone, so a base composed off a Bayer or catalogue
  designation could never match one and none is tried.
- **Position** ([Promotion placement](placement/README.md#position)). The row's own
  per-component fit, else off its pair's primary by the orbit or the WDS (ρ, θ),
  else off another placed star of the system; a projection past the 1 pc tidal
  limit, a pair stating no geometry, or one nothing measured places, drops.
- **Inner-pair re-homing (post-pass).** An inner pair's secondary baked on a
  sibling through its cursor primary's blended identifier is re-placed off its
  true parent component ([Inner-pair re-home](post-passes/README.md#inner-pair-re-home)).
- **Pair-row primaries.** A cursor primary no record holds (40 Eri B) is
  promoted as a companion of the WDS-root anchor, placed by its own fit or
  its re-based Stage 6 offset, and dropped with neither
  ([Position for pair-row primaries](placement/README.md#position-for-pair-row-primaries)).
- <a id="blended-identifier-escape"></a>**Blended-identifier escape.** The pair-row-primary escape fires not
  only when the cursor primary resolves to nothing, but also when a
  single-letter primary resolves to a record only through a copied
  identifier, or stands with its own on the WDS-root anchor's record under
  another letter — Acrux B copies A's HIP, omicron And B A's Gaia source, and
  neither letter can BE the donor. The letter's true slot is its own record (a
  sibling cursor's mint is reused); with no honest placement the cursor falls
  back to the blended hit. Two primaries keep the donor's record: a
  sub-letter's (Castor Ca), whose re-homing the inner-pair post-pass and the
  writer's parent override own, and one copying its own companion
  (23328-1651 BC), where the pair's one entry is the primary's record and the
  companion mints.
- **Absmag.** Preference order: `primary_absmag + WDS Δmag` when the
  row inherited its parent's photometry (Sirius B's row
  carried Sirius A's 1.45 absmag, not the WD's 11.36); the row's own
  (non-inherited) absmag, any other `photometry_via` tier
  ([Photometry](/scripts/binaries/multiples/README.md#photometry));
  primary + Δmag fallback; the row's own WDS
  apparent magnitude at the system distance (`wds_mag`, M = m −
  5·log₁₀(d/10) — fires when both Δmag paths are unavailable and
  rescues rows that previously dropped for want of a brightness);
  class→M_V from a per-component spectral type (`absmagFromSpectral`,
  `BRIGHTNESS_SPECT_VIA`: curated / simbad / simbad_source — Algol Aa2's curated K0IV lands at 3.30 vs
  the primary's −0.11). A row with none of those has NO honest
  brightness source: returning the inherited value minted
  full-luminosity twins (Betelgeuse Ab). Those rows drop — unless the
  pair carries a renderable orbit binaries.bin must keep addressing; then
  the row mints a [no-light companion](#no-light-companions). For a **pair-row-primary
  escape** the row's Δmag describes the sub-pair it heads, not the
  anchor→row separation (40 Eri B's Δmag is the B→C delta), so both
  `primary + Δmag` paths are suppressed; and when the escape row carries
  an id inherited from the anchor its "own" photometry is the
  anchor's BLEND magnitude, so the own path is skipped too (Acrux B takes
  its WDS V=1.55, not the −4.2 blend). **An id of the row's own does not
  buy the cell back.** A printed V is keyed on the HIP, so a
  row sharing the anchor's HIP reads the system's magnitude however Gaia
  resolved the component afterwards — VV Crv B kept its own DR3 source and
  claimed HIP 61910's blended V 5.17, which its A branch was claiming too. Absent any
  honest brightness the record inherits the anchor's collocated
  brightness (`promotion.brightness.anchor-collocated`) rather than a
  corrupted A+Δmag; no row may take it
  ([Promotion's invariants](promotion-lineage/README.md#promotions-invariants)).
- <a id="no-light-companions"></a>**No-light companions.** A row with no
  brightness of its own (`photometry_via` is `system_inherited` or `none`, or
  an escape row's is its anchor's blend), no usable
  Δmag (none, or its anchor is itself [no-light](#no-light-anchors)), no
  WDS magnitude of its own and no per-component type, but a renderable
  orbit around a primary that is a record, or whose parent component is
  (`PromoteRowContext.orbitPrimary`), mints a [no-light record](/src/catalog-format/record/README.md#no-light-records):
  `FLAG_NO_LIGHT`, and `absmag`, `ci` and `physicalRadius` NaN with
  `SPECTRAL_UNKNOWN` — no measurement, never the system's value. It keeps
  its position, velocity and identifiers, so its orbit and its primary's
  stay addressable; the viewer draws neither it nor its loop, and its
  primary keeps the whole system's light. It writes
  `promotion.brightness.unlit` and no colour, dust or size row
  ([Promotion lineage](promotion-lineage/README.md#promotion-lineage)), and
  joins no post-pass. 53 Aqr Ab and Rasalgethi Bb are the cases.
- <a id="a-primary-on-another-stars-light"></a>**A primary on another star's light.** A pair primary whose
  identifiers are all copies carries its donor's magnitude, not its own, so no
  Δmag is added to it: 16492+4559 B's row holds A's light, and B + 0.1 drew C at
  V 4.96 against a measured 9.6. The companion falls through to its own WDS
  magnitude (`carriesOthersIdsAlone`).
- <a id="no-light-anchors"></a>**No-light anchors.** A pair can be
  anchored on a [no-light record](/src/catalog-format/record/README.md#no-light-records)
  — a mint reused as a later cursor's anchor, or an escape row's — and then
  nothing is read off the anchor's magnitude: neither `primary + Δmag` path
  nor the collocated fallback (`ImputeContext.anchor`), and anchor
  flux conservation skips it (`anchorMagIsCatalogued`). Counted
  `companionAnchorNoLight`, one per such cursor, pinned in the snapshot.
- **Anchor flux conservation and blend split (post-passes).** A member whose
  light is inside its anchor's catalogued magnitude dims the anchor, decided
  per anchor by a joint subset solve; records sharing one unresolved Gaia
  source divide its light equally. The walk registers the candidates of both
  ([Anchor flux conservation](post-passes/README.md#anchor-flux-conservation),
  [Blend split](post-passes/README.md#blend-split)).
- **B-V (ci).** When Stage 6 tags the row's photometry as inherited
  (`photometry_via = system_inherited`), recompute from the
  spectral info via `tempKelvin → ballesterosBvFromTeff`. Sirius B's
  DA1.9 stores ci = -0.443 (deep blue at the LUT) rather than the
  inherited 0.009 white.
- **Spectral / lum class.** From `classifyFromSimbad(row.spect)` when
  the row's `spect_via` is per-component (`PER_COMPONENT_SPECT_VIA`: the
  brightness set plus Gaia's `gspspec` letter — DA1.9 for
  Sirius B, K7Ve for Achird B). When the string is the system
  system's (any other `spect_via`) or blank AND the
  member's absmag came from an own-brightness source (dmag-imputed /
  own / wds_mag), the type is instead a main-sequence estimate from
  the member's own de-extincted M_V (`spectralFromAbsmag`, the inverse
  of the class→M_V calibration; lumClass V). Wearing the primary's
  type made a fainter companion hot-but-tiny — Stefan-Boltzmann turns
  a hot inherited Teff on a faint absmag into a spuriously small
  radius AND a blue colour (Algol Ab rendered as a tiny B8V; Acrab B
  inherited B0.5V at 7.98 mag fainter). The MS estimate is wrong for
  evolved companions but strictly less wrong than the primary's type;
  curated overrides / SIMBAD per-component types take precedence, and
  no `spectDisplay` is claimed for the estimate. Counted
  `promotion.spectral.ms-from-own-absmag` (~<!-- count:build-catalog/promotion.spectral.ms-from-own-absmag k3 -->12.5k<!-- /count --> minted records). Rows
  with neither, and every no-light companion, take `SPECTRAL_UNKNOWN`.
Promoted records carry `FLAG_BINARY_COMPANION_ONLY = 0x08`, and
additionally `FLAG_BINARY_COMPANION_SYNTHETIC = 0x20` when the
record lacks own gaia/hip and is addressed exclusively through a
`synth-<wds_id>-<comp>` key. They're pushed onto `stars` before
the record sort so they receive the same final record indexing as
everything else. Addressing those records afterwards — the
`byGaia` / `byHip` / `bySynth` sidecar, the chart-mode wings bit, and the
component-letter search designations — is `record-index/README.md`;
nothing in this file reads back from it.

The Tier A regression corpus in `known-stars.tsv` pins Sirius B's
record specifically (addressed by gaia_source_id, no HIP) as a
stand-in for the broader category.

#### Promoted-companion field inheritance

Every field of a minted companion record is one of: **inherited**
from the anchor primary (system-level property), **system-derived**
(computed from the anchor plus the WDS geometry), **per-component**
(the measurement that justified promoting the row), or **post-pass /
unset** (filled later or never). The derivation prose above is
per-field detail; this is the whole-record contract.

"Anchor" here means the local anchor primary, its parent component's record
where it has none of its own, or the WDS-root system
primary when the local anchor never made it into the catalog (δ Vel CD
class). Both inherited fields below resolve that same anchor, so a
companion never gets one without the other.

Which cursor primary is the ROOT's is `isMoreCanonicalAnchor`: top-level
letter first, then token length, then alphabetical order — so a root whose only
A-branch cursor is Aa,Ab still takes its position and velocity from the A
branch. [Component-letter search designations](record-index/README.md#component-letter-search-designations)
carries the worked case and imports the same predicate for naming.

Every read of a Stage 6 offset is re-based onto that anchor
([Re-basing a Stage 6 offset](placement/README.md#re-basing-a-stage-6-offset)).

| Field(s) | Origin | Source |
| --- | --- | --- |
| `conIndex` | per-component | the IAU boundary region the minted position falls in ([Positional constellation membership](../parse/constellations/README.md#positional-constellation-membership)) — so a pair wide enough to straddle a boundary lands its members on the correct sides, and an anchor-less row still resolves. Counted `promotion.constellation.split-from-anchor` where it differs from the anchor's. |
| `printedName` | unset | no manifest cell backs a minted record; its display name is composed post-sort ([Where the display name comes from](#where-the-display-name-comes-from)). |
| `desigCon` | inherited | anchor's designation constellation, sourced `anchor` — a composed name ("Xi Boo B") is named for whatever the primary's designation is. Sourced from IV/27A keyed on the anchor's HD/HIP, so a boundary-straddling companion composes against the primary's designation (Fomalhaut C is "α PsA C" though it sits in Aquarius) rather than its own positional index ([The designation constellation](../classic-ids/designation-constellation/README.md#the-designation-constellation)). |
| `motion` | inherited | anchor's systemic velocity — a static companion shears off the primary under the epoch-advance otherwise ([Space-motion velocity](../distance/README.md#space-motion-velocity), Pair coherence). With no anchor, or one with no measured motion, the star's own catalogued motion at the distance it is drawn at (`ownMotionFrom`), else its nearest moving system member's ([System motion](post-passes/README.md#system-motion)). |
| `distVia` | inherited | the anchor's tier, since the record sits at the anchor's distance — the optical-double suppression must weigh both members the same way. Null with no anchor, never `none`: that is a membership event, and this record ships. |
| `x/y/z` | per-component or system-derived | the row's own fit, else its pair's primary + the orbit's R or the WDS (ρ, θ) projection ([Position](placement/README.md#position)). |
| `hip`, `gaiaSourceId` | per-component | the row's own id — `null` (→ `synth-<wds_id>-<comp>`) where it is a marked copy or the anchor's record carries it, per the [inheritance gates](identity/README.md#gaia-and-hip-inheritance-gates). |
| `absmag` | per-component | Stage-5 decomposition / dmag / blend split; NaN on a [no-light companion](#no-light-companions). |
| `ci` | per-component | own observed B–V, else [Ballesteros 2012](/data/papers/index.md#ballesteros2012) from the resolved spectral type; NaN on a no-light companion. |
| `spectral`, `spectDisplay` | per-component | SIMBAD/curated type, else a main-sequence estimate from the own M_V; `SPECTRAL_UNKNOWN` on a no-light companion. |
| `physicalRadius` | per-component | Stefan-Boltzmann from the per-component absmag + Teff; NaN on a no-light companion. |
| `flags` | per-component | `FLAG_BINARY_COMPANION_ONLY` (+ `_SYNTHETIC`, + `FLAG_NO_LIGHT`). |
| `syntheticId` | per-component | `synth-<wds_id>-<comp>` when no own id survives the gates. |
| `originKey` | per-component | the row's own `multiples.tsv` key, `multiples:<system_id>/<comp>` ([Identity](../lineage/identity/README.md)). Build-time only. |
| `companionIdx` | post-pass | set by geometric binary inference ([Geometric binary inference](../multiplicity/README.md#geometric-binary-inference)). |
| `periodDays`, `amplitudeMag`, `varType`, `gcvsName` | post-pass | the GCVS cross-match attaches them after the sort, as on every record ([Field groups](../record/README.md#field-groups)). |
| `hd`, `hr`, `flam`, `bayer`, `gl`, `tyc` | unset | not carried on multiples.tsv rows. A keyed mint of the Gaia source a deferred manifest row holds is that row's record, so it carries the row's `hip`, `hd`, `hr`, `hdAlt`, `hrAlt`, `flam`, `gl`, `tyc` and printed `proper` ([Per-row pipeline](../parse/README.md#per-row-pipeline)); `bayer` stays unset. The row and its `multiples.tsv` row naming different HIPs for the source stops the build. A HIP a deferred row binds to another source stays with that source's record, so no two records ship it. `hdAlt`/`hrAlt` are empty for a different reason — deliberately not inherited: an anchor's alternative HD is often the pair's OTHER component number, which makes handing it to this record tempting and wrong. The overlay asserts both numbers against one Gaia source and names no component, so attributing one here would invent evidence (`../classic-ids/label-merge/README.md`). |

### Where the display name comes from

The `<system> <letter>` label a promoted record shows is composed
post-sort from the WDS root anchor's designation plus the record's own
canonical component letter, and the same pure function composes it again
at runtime off `search-index.json` (`../naming/README.md`). Three defects
that used to need guarding here dissolve in that ladder: the base is
always the ROOT anchor's designation rather than an intermediate lettered
record, so nothing doubles the letter it is about to append, nothing
inherits a sibling's composed name, and one root cannot letter one star
twice.

The letter and the anchor a record composes against are
[Component-letter search designations](record-index/README.md#component-letter-search-designations); the
duplicate labels that survive the ladder are data findings, enumerated in
`../naming/naming-duplicates.tsv` and ratcheted by
`/tests/integration/multi-star-regression.test.ts`.
