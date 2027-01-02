# Stage 6 — multiples.tsv records, in TypeScript

The TypeScript Stage 6 of the binaries pipeline: every pair Stage 5 kept
(`../optical/`) becomes two `MultiplesRecord`s (`../multiples-record-pure.ts`), the shape
`../multiples-tsv.ts` encodes, then each SIMBAD-known component no kept pair reached becomes one
standalone record; `../build-binaries.ts` calls it. What each column carries,
the anchor offsets and the backstops, and why:
[What each column carries](#what-each-column-carries).

## Files in this area

```
scripts/binaries/multiples/
  attach-multiples.ts (+ test)      attachStage6 (the pair walk, then the
                                    standalone sweep), Stage6Result,
                                    stage6Counts.
  multiples-rows-pure.ts (+ test)   place (where one component is
                                    drawn), pairRows, standaloneRow,
                                    orbitFields (q and the
                                    estimated-element backstops),
                                    wdsYearToJd.
  anchor-offsets-pure.ts (+ test)   computeAnchorOffsets: each system's
                                    anchor choice (the anchor and every
                                    kept primary it outranked, with the
                                    rank step) and every reached
                                    component's offset from it;
                                    photocentreOffsets.
  anchor-binding-pure.ts (+ test)   anchorBindings: whether each system's
                                    anchor is a letter companion
                                    promotion can anchor on.
  anchors-lineage-pure.ts (+ test)  ANCHORS_CODES, anchorsLineageLines and
                                    ANCHORS_INVARIANTS (#anchors-lineage).
  masses-lineage-pure.ts (+ test)   MASSES_CODES, massesLineageLines and
                                    MASSES_INVARIANTS (#masses-lineage).
  component-photometry-pure.ts      componentPhotometry: M_V, B−V and
    (+ test)                        photometry_via, through the catalogue's
                                    two cascades (#photometry).
  pair-photometry-pure.ts (+ test)  pairMagnitudes (WDS's, else the MSC's)
                                    and wdsDmag.
  pair-source-pure.ts (+ test)      pairSourceOf: the catalogue a pair's
                                    founding row belongs to, its
                                    pair_source.
  stage6-report-pure.ts             The build-log lines, read off the result.
  stage6-fixture.ts                 Test-only: runStage6 over hand-built
                                    pairs.
```

## The shape of a result

`Stage6Result.rows` is the file's row order: two rows per kept, placed pair in
Stage 3's pair order, then the standalone rows in the SIMBAD cross-ID file's
order. A kept pair with neither side placed is not
a row: the pairs the file carries are `placed`, and that one is in
`droppedNoPosition`, which the `pairs` lineage
stage reads ([Pairs lineage](../README.md#pairs-lineage)). `mscMagFills`
names the pairs whose magnitudes came from the MSC. `massReads` carries every
row, in file order, with the spectral-type mass `orbitFields` read for it and
what became of it — or null where it read none. Read for q, `q` is `fed`
when the two types gave it, `unfed` when they were tried and gave none, and
absent when they were not read: a source ranked ahead answered, or the
secondary's type is its system's ([The mass ratio](../masses/README.md#the-mass-ratio)). Read for a
Kepler a that was written, `a` is `fed`, or `default` when nothing gave the
primary a mass and `DEFAULT_PRIMARY_MASS_MSUN` stood in; it is absent when
q's own source gave the primary's mass.

`anchors` holds, per system with a kept pair, its anchor choice beside a
binding. Promotion ranks only primaries a catalogue record holds
([Re-basing a Stage 6 offset](../../catalog/companions/placement/README.md#re-basing-a-stage-6-offset)),
so `anchorBindings` reads, over the pairs Stage 6 placed, whether the anchor
is a primary binding a Gaia source or HIP (`bound`); else the most canonical
primary that is, re-basable when the anchor's chain reached it and
`promotion_anchor_unreached` when it did not; else `no_bound_primary` when
only a secondary binds one, `nothing_bound` when nothing does, and
`unplaced` when Stage 6 placed none of the system's pairs. A bound Gaia
source or HIP stands in for promotion's own test, a record the catalogue
holds.

Each record is built whole, never patched: `pairRows` composes the two
components' own fields, the fields the pair shares (orbit, q, the backstops,
WDS geometry and magnitudes) and each side's anchor offset.

## Where a component is drawn

Every component is drawn at the distance its group is placed at, its own
parallax or not ([System placement](../placement/README.md#one-distance)). One
that measured a parallax is drawn along its own direction; any other along its
group's primary's, tagged `system_inherited`. One with no placement has no
position. Directions are advanced to `CATALOG_SCENE_EPOCH`
(`/src/catalog-format/record/catalog-pure.ts`) first (`sceneDirection`).

A SIMBAD-known component no kept pair emits is drawn at its group's distance; else
at the one its own parallax gives it
([Parallax to distance](../placement/README.md#parallax-to-distance)); else, where
no pair row names it, at its system's primary's (`standalonePlacement`).

## Photometry

`componentPhotometry` ranks nothing itself: V is the catalogue's
`resolveVMagnitude` and B−V its `resolveColourIndex`
([Photometry](/scripts/catalog/photometry/README.md)), fed the component's
Gaia row, HIP, TYC and GJ, the last two from its manifest record. The
absolute magnitude is that V at the component's own distance. `photometry_via`
names the V tier, which is `gaia_riello` whether the transform read Gaia's colour
alone or combined with the component's own Tycho-2 one
([Whose colour it is](/scripts/catalog/photometry/gaia-photometry/README.md#whose-colour-it-is)).

Three steps are binaries-only:

- **An entry that is not the secondary's alone is set aside first.** A Gaia
  source or HIP it copies, from its primary or any other component, or that
  its primary copies from it, holds another star's light too
  ([Whose star an identifier names](../identifier-stars/README.md#who-reads-it)).
  A TYC, a GJ or a HIP its source only cross-matches to carries no mark, and is
  set aside where the primary's is equal. What is left answers; if nothing does, the shared entry
  does, tagged `system_inherited`, and promotion imputes from the WDS Δmag
  instead. The catalogue has one record per entry and no such question.
- **A shared Gaia source no manifest record holds is kept**, on both sides,
  unless the primary's HIP is a record binding no source: the source's whole light has no catalogued owner, so promotion divides it
  ([Blend split](/scripts/catalog/companions/post-passes/README.md#blend-split)).
- **No derived colour is written.** The cascade's Apsis, spectral and solar
  tiers are withheld and `ci` stays blank, because promotion derives an
  intrinsic B−V itself and must not de-redden one.

## Counts

`stage6Counts` returns the `multiples` stage's keys of
`../build-binaries-expected.json`, each folded through the one tally helper
(`/scripts/util/counts/tally-pure.ts`); a populated count is the `populated`
bucket of a two-variant fold. `../build-binaries.test.ts` holds them to the
committed snapshot. The anchors and masses lineage stages add no key: no
`multiples` key counts what their codes record.

## Anchors lineage

`build:binaries` writes each system's anchor as the `anchors` lineage stage,
after `pairs` in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-anchors-stage)), from
`anchors-lineage-pure.ts` over `Stage6Result.anchors`. A system founds no
row, so its rows are keyed on the anchor's own row
(`multiples:<system_id>/<comp>`, the first kept pair naming it primary), where
trace already finds that component's resolve and astrometry rows; `params`
carry each named letter's Gaia source and `hip:`, and each other letter's row
is cited as evidence, so trace reaches the system from any primary it names.

| Code | Written for |
| --- | --- |
| `anchors.chosen.sole` / `.letter` / `.length` / `.alphabetical` | every system, once: its anchor, and the rank step that put it ahead of the next candidate |
| `anchors.ranked-out.<step>` | each other kept primary, with the step that put it below the anchor |
| `anchors.binding.<kind>` | every system, once, one code per `anchorBindings` kind ([The shape of a result](#the-shape-of-a-result)); `re-basable` and `promotion-anchor-unreached` name the bound primary |

`ANCHORS_INVARIANTS` allows a `binding.promotion-anchor-unreached` row only
for the 18 systems it names, where no measured edge links the anchor to the
primary promotion anchors on, or the chain reaches a token it does not descend
to that primary (22042+4633's CD to C, 12383-1131's E to Ea, 20242+1113's and 22117+5743's C
to Ca),
so promotion refuses every member's offset
([Invariants](/scripts/catalog/lineage/invariants/README.md)). Making Stage 6
rank bound primaries first, as promotion does, is `stellata-hooj.43.4`.

`ANCHORS_LINEAGE_BUDGET` pins 600 kB and 1 s: 38,430 rows came to 509,980
bytes gzipped in 163–249 ms across three runs, none diffing against a
baseline (2026-11-16). On CI, undiffed, it takes 285–663 ms, and once 1,896 ms,
1,381 of it producing the lines (2026-12-26). A diff is the one phase unmeasured: the `pairs`
stage's took 58–99 ms over 2.4 MB in the same runs, so about 20–40 ms here.

## Masses lineage

`build:binaries` writes each row's spectral-type mass as the `masses` lineage
stage, after `anchors`
([Record lineage](/scripts/catalog/lineage/README.md#the-masses-stage)), from
`masses-lineage-pure.ts` over `Stage6Result.massReads`. Rows are keyed on the
row (`multiples:<system_id>/<comp>`); `params` carry its Gaia source, `hip:`,
spectral type, and the read's `q` and `a`
([The shape of a result](#the-shape-of-a-result)).

| Code | Written for |
| --- | --- |
| `masses.read.<branch>` | a row whose mass `orbitFields` read, one code per `MASS_BRANCHES` branch (`../masses/`), underscores as dashes |
| `masses.read.untyped` / `.unreadable-type` | a row whose mass it read and found none: no spectral type, or one the parser cannot read |
| `masses.no-mass-read` | a row it read no mass for: no orbit, or one whose q, and any estimated a, took no mass from a type, and every standalone row |

`MASSES_INVARIANTS` allows a `read.unreadable-type` row only for the rows it names,
all L and T dwarfs. Moving to the
catalogue's spectral parser is `stellata-hhaw.45.17.12`, which strikes each
row it fixes off the list.

`MASSES_LINEAGE_BUDGET` pins 800 kB and 5 s: 52,544 rows come to 691,412 bytes
gzipped on CI, 738,176 locally (2026-12-26). The 5 s is CI's, off twelve runs
whose diff was refused: 0.27–0.58 s in ten, 1.01 and 2.45 s in two where one
phase, the invariants or the gzip, took 0.4–1.9 s longer than in the rest, its
cause unverified. CI has not timed this stage's diff: `resolve`'s, 1.14–1.62 s
([Resolve lineage](../resolve/README.md#resolve-lineage)), on top of the slowest
run comes to 4.1 s.

## Choices the outputs rest on

The records encode to the committed `multiples.tsv` byte for byte, which
`../build-binaries.test.ts` holds. Three places use arithmetic other than
JavaScript's default: the photocentre's weighted sums are `pySum`, a
compensated sum (`../python-float-pure.ts`); the anchor position angle wraps
through `pyMod`, the divisor's sign, inside astro-core's `tangentToPolar`
(`src/astro-core/equatorial-basis.ts`); and the photocentre walk visits
neighbours in token order.

## What each column carries

`attach-multiples.ts` projects every Stage 2–5 output
into per-component rows. Canonical column order is
`MULTIPLES_COLUMNS`:

```
system_id, comp, hip, gaia_source_id, hd,
x_pc, y_pc, z_pc, absmag, ci, spect,
regime,
resolve_via, gaia_origin, hip_origin,
astrometry_via, orbit_via, gaia_solution, spect_via,
photometry_via, a_via, q_via,
orbit_role, pair_source,
P_days, T_jd, e, a_AU, i_rad, omega_rad, Omega_rad, q, dist_pc,
sep_arcsec, pa_deg, sep_pa_epoch_jd, dmag,
anchor_sep_arcsec, anchor_pa_deg, anchor_comp, mag_pri, mag_sec
```

`x_pc/y_pc/z_pc` are emitted at the **J2016.0** scene epoch:
`sceneDirection` PM-propagates each component's direction from its native
epoch (`MeasuredAstrometry.position`, [per source](/scripts/catalog/measured-position/README.md#the-epoch-each-source-states))
to `CATALOG_SCENE_EPOCH` through `positionAt`
(`/scripts/catalog/measured-position/`), as the record walk advances its
own, so a pair and its catalogue record cannot disagree on where a
star sits. This keeps a promoted
secondary's baked xyz on the same epoch as its primary so the static
relative sep/PA is the pair's true J2016.0 geometry, not corrupted by
(epoch gap × systemic PM). See [Reference epoch](/data/README.md#reference-epoch-and-proper-motion).

`gaia_solution` is the `nss_solution_type` of the Gaia orbit Stage 4 chose,
blank unless `orbit_via` is `gaia_nss`: the catalogue reads from it which
orbits were fitted to eclipses
([Which companion eclipses](/scripts/catalog/companions/eclipsing-pair/README.md)).

`pair_source` is the catalogue that first listed the pair — `wds`, `orb6`, `msc`
or `gaia_nss`, `PAIR_SOURCES`, which the store's `relations.source` admits
([`relations`](/src/catalogue-interface/schema/README.md#relations)) — on both
its rows, and blank exactly on a standalone row: `RoleFields` carries it with
`orbit_role` as one value, and the codec refuses either other pairing.
`pairSourceOf` reads it off the pair's founding row, its `origin`
([Pairs lineage](../README.md#pairs-lineage)), never off `orbit_via`: a pair the
MSC first listed can take a Gaia orbit. The snapshot's `pair_source_*` keys count
pairs, not rows.

`gaia_origin` / `hip_origin` say where the row's Gaia source and HIP came
from, blank exactly when the identifier is: `own`, or `<kind>:<token>` for one
copied from another component of the system — `blend:Aa`, `letter:Aa`,
`parent:A`, `partner:Ca`. Stage 2 records them as it binds
([Identifier origins](../resolve/README.md#identifier-origins)); a standalone
row's SIMBAD identifiers are `own`. `resolve_via` is `unresolved` exactly
when `gaia_source_id` is blank: `GaiaFields` carries the three columns as
one value, and the codec refuses either other pairing.

`hd` carries the HD of the membership record bound to the component's own
identifiers ([The HD](../components/README.md#the-hd)); counted
`multiples_hd_populated`. The catalog build reads a record's HD from the
manifest itself and amends it from nothing
([The identifier columns are read, never re-derived](/scripts/catalog/membership/README.md#the-identifier-columns-are-read-never-re-derived)),
so a component and its record agree.
Two other Stage-6 accounting
mechanisms guard silent drops: WDS summary rows duplicated on
(wds_id, discoverer, components) are collapsed at the parse boundary
(`dedupWdsPairRows`, most-observed row wins — Pismis 24 CD carried
two contradictory geometries; a `pairs.duplicate-row` lineage row), and
Stage-5-kept pairs neither of whose sides is placed — which never
reach the TSV — are each a `pairs.unplaced` lineage row
([Pairs lineage](../README.md#pairs-lineage)), with a capped
`droppedPairSample` build-log sample, mirroring the Stage-5
separation-limit audit line.

The last four columns carry WDS pair geometry — populated on both
component rows of a decomposing pair (standalone rows leave them
empty). `parseWdsSumm` translates two WDS sentinels to None at the
parse boundary so neither reaches downstream consumers. -1 is the
no-measurement sentinel (spectroscopic / interferometric inner pairs
given only at the orbital-element level, Spica) written in both ρ and
θ, so `sep_arcsec` and `pa_deg` both empty. 999.9 is the field-width
overflow marker (ultra-wide pairs whose ρ can't localise the secondary);
only the ρ field overflows, so `sep_arcsec` empties while `pa_deg` keeps
its real angle. Left unhandled the 999.9 ρ baked Alsephina F at
999.9″ × 24.7 pc ≈ 24,695 AU. They feed
companion promotion's tangent-plane projection (`companions/placement/`) for the Tier-3
(no-orbit) path and the runtime binaries.bin sep+PA fields. `sep_pa_epoch_jd` records the
WDS observation year (`date_last`) converted to JD via
`wdsYearToJd`; the runtime `BinaryOrbitField` baselines orbital
animation at this epoch (ΔR(t) = R(t) − R(sep_pa_epoch_jd)) so the
stored placement is reproduced exactly at its measurement date.
`dmag` is the published apparent Δmag
(`mag_sec - mag_pri`) used to impute the companion's absmag when
the secondary row inherits its parent's photometry.
`mag_pri` / `mag_sec` carry the pair row's WDS apparent magnitudes
themselves (both rows; a row's OWN mag is `mag_pri` when it is the
pair primary) — promotion's `wds_mag` absmag path anchors a minted
member's brightness on its own WDS magnitude at the system distance
when neither Δmag path applies.

`anchor_sep_arcsec` / `anchor_pa_deg` carry each component's best WDS
offset from the SYSTEM ANCHOR letter, which `anchor_comp` names on every
row of the system (blank only where the system has no kept pair). The
letter is the most canonical kept-pair primary token, in the same order
companion promotion ranks its WDS-root anchor — but promotion ranks only
primaries it resolves to a catalogue record, so where the top-ranked
primary has no identifier the two anchors differ, and promotion re-bases
every offset onto its own anchor through `anchor_comp`. The offsets are
composed by `computeAnchorOffsets` over a BFS of the system's pair
geometry. A direct measured anchor→component edge
(kept, then Stage-5-rejected) wins over any composed chain — a
blended member sits within measurement error of the anchor, so a
chain through a distant third star cancels to ~zero (Acrux: AC ∘ CB
≡ 0 vs the honest rejected-AB 3.5″); chains then fill in tier order
kept → +rejected → +compound-photocentre-proxy. Rejected rows
contribute geometry only — the pair itself stays dropped; a sep+PA
measurement is real astrometry regardless of boundness
classification. Every tier also links a sub-letter anchor to each
ancestor letter (Aa1 → Aa → A) at the siblings' **photocentre** — the
flux-weighted mean of the sibling positions, weights composed from
each sibling row's own Δm along rows that measured one, starting at
the most canonical sibling, so walk order never changes the weights — because a row naming the parent was
measured off the blend's light centre. So a root anchored on Aa still
reaches everything hung off A (15 Mon J, 31 Cyg H, Matar H). Only the
anchor's chain links: a sub-letter elsewhere (Ca under C) stays
unreached, since where C is a record carrying the blend, an offset for
Ca would let promotion place it beside its own light. A sibling
whose light no row measured weighs nothing, so a missing Ab magnitude
puts A on Aa; an unmeasured sibling separation (ρ = 0 / none) is zero.
Measured against Gaia DR3 over the inner pairs wider than 1″, WDS
outer rows split between the photocentre and Aa itself, at most 0.97″
apart; the photocentre is the one rule for every separation. Blank
only when no chain reaches the component; one reached solely at zero
offset (an unresolved sibling, or A on Aa when Ab's light is unmeasured)
is written `0.000` / `0.00`, so a reader can tell "same place" from "no
measurement". Consumed
by companion promotion's pair-row-primary escape (see
[Companion promotion](/scripts/catalog/companions/README.md#companion-promotion)).

Three system-level mechanisms run at emit time:

- **Placement.** Tight inner binaries (40 Eri B/C inside
  the BC pair, Castor C/D, σ Ori's trapezium components) blend in Gaia
  DR3 and never get per-component 5p fits, so they take their group's
  distance ([Where a component is drawn](#where-a-component-is-drawn)). At
  parsec scales the offset between inner-binary
  components and the system primary is sub-AU — below any measurable
  effect.
- **Standalone augmentation.** After the pair walk, any
  `(wds_id, component)` SIMBAD has a cross-ID for that isn't already
  emitted, under the letter Stage 2 gives its star
  ([SIMBAD's letters](../resolve/README.md#simbads-letters)), gets a standalone row with `orbit_role = standalone` and
  `system_id` prefixed `-_<comp>`. Captures SIMBAD-known components
  WDS doesn't enumerate as a side of any decomposing pair. Its
  `resolve_via` is `simbad_xid` when SIMBAD gives a Gaia source, else
  `unresolved` (a HIP alone binds no tier, as on a pair row). Its
  astrometry is Stage 3's cascade over SIMBAD's Gaia source and HIP
  (`routeAstrometry`, [What each route decides](../astrometry/README.md#what-each-route-decides)),
  the close-companion gate reading its source's separation on the system's pair
  rows, and it is placed as [Where a component is drawn](#where-a-component-is-drawn) says.
- **Mass ratio.** Every orbit pair's q and `q_via` come from
  `resolveMassRatio`, the best source the pair has
  ([The mass ratio](../masses/README.md#the-mass-ratio)). Where that is the
  spectral types, `spectralMass` in `../masses/mass-estimate-pure.ts` parses each
  component's spectral string ([The spectral-type cascade](../components/README.md#the-spectral-type-cascade)) into class / subclass / lum class and reads its
  mass off per-class tables for MS / III / IV / I
  ([Cox 2000](/data/papers/index.md#cox2000) Sect. 15.2; the
  main-sequence anchors, checked against the online table of
  [Mamajek 2022](/data/papers/index.md#mamajek2022) (v2022.04.16), disagree
  with it — A0V 2.9 against 2.18 M☉, K5V 0.65 against 0.70 — and which
  source to adopt is an open decision, `stellata-uadc.69.28`;
  [Pecaut 2013](/data/papers/index.md#pecaut2013) tabulate no masses).
  White dwarfs default to 0.6 M☉; carbon / S / WR
  default to 3.0 M☉; an unparseable type gives no mass, and q comes from the
  next source.
- **Renderable-element finalization.** Beside q,
  `orbitFields` backstops the quantities the runtime's
  `has_orbit` contract requires, for the NON-VISUAL orbit routes (one
  visual exception below)
  (`ORBIT_VIA_PROPERTIES`' `estimatedElements`: gaia_nss + orb6_spectroscopic + msc —
  an estimate adds motion, and places the companion only where WDS measured no
  separation ([An orbit against a WDS separation](/scripts/catalog/companions/placement/README.md#an-orbit-against-a-wds-separation)); estimating an `a` or ω for
  visual pairs would add rows to [rule 4](/scripts/catalog/validate/invariants/README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor)'s
  `orbit.offset` count): `q` ←
  `UNKNOWN_COMPANION_MASS_RATIO_Q` (⅓ — companion at half the
  primary's mass) when no source gives one, where a visual pair stays
  undrawn: ⅓ is no evidence about any one pair; `ω` ← π/2 (`CIRCULAR_ORBIT_OMEGA_RAD`) when the fit is
  exactly circular and publishes none — degenerate, not missing, and
  π/2 puts conjunction at T₀ per the eclipser minimum-epoch
  convention; `a_AU` ← Kepler `a³ = M_total·P²` with
  `M_total = M₁/(1−q)`, M₁ the primary's mass by q's own source, else by its
  spectral type, else 1 M☉, when the
  orbit source published no relative semi-major axis (every NSS
  solution type; ORB6 non-visual rows whose a″→AU conversion had no
  distance).
  The one visual exception is an a Stage 4 withheld as overweight
  ([The shape of a result](../orbits/README.md#the-shape-of-a-result)): its
  distance was not the pair's, so the converted a was already the
  contradiction, and the Kepler a (at the pair's q, no ⅓ default — no q,
  no estimate) is the pair's only physical size. Its cost on that count:
  the Kepler a disagrees with a bake placed on the same discordant distance.
  The `a_via` column carries the provenance: `catalog` (orbit source
  published it), `kepler_mass_estimate`, or `none`.
  [Multiple-star pipeline](/docs/science-multiple-star-pipeline.md#multiple-star-pipeline)
  carries the error analysis (a ∝ M^⅓).

The `spect` column and its `spect_via` are
[The spectral-type cascade](../components/README.md#the-spectral-type-cascade)'s.
A mass reads the same type, except an ESP-ELS class
letter, which says no luminosity class: such a row has no type to read a mass off.

`mag_pri` / `mag_sec` (and the derived `dmag`) fall back to the MSC's
pair-side V magnitudes when the WDS row carries none — the
sub-resolution pairs WDS publishes without photometry. Filled pairs
are listed in the build log; counted `msc_pair_mags_filled`.

The `absmag` / `ci` columns and `photometry_via` are
[Photometry](#photometry)'s. Both are observed, so they are de-extincted in
the catalogue build. Only a component drawn from a source's own light reaches
promotion's own-brightness path
([Companion promotion](/scripts/catalog/companions/README.md#companion-promotion)).
