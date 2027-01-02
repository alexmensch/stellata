# Published schema v1

The columns of every published table, the destination of every pipeline
folder, and the versioning rule; the verdict on every field the viewer's
artefacts carry today is in [wire-verdicts/](wire-verdicts/README.md). The table shape and its rules are the architecture's
([Published schema](../architecture/README.md#published-schema)); this file
says what each column means. **The declarations beside it are the
authority**: a column's name, type, values and nullability are read off them,
and this file describes them.

## Files

- `kinds.ts` — `KINDS`, the one list of kinds; the SID registry imports it.
- `object-tables.ts` — `objects`, `identifiers`, `relations`, `pair_orbit`;
  `PAIR_SOURCES`, the catalogues whose rows found a `multiples.tsv` pair, which
  the binaries pipeline imports.
- `detail-tables.ts` — `DETAIL_TABLES`, one per kind; `star-tables.ts` holds
  the star's and `star_shared_velocity`.
- `published-tables.ts` — `meta`, `PUBLISHED_TABLES` and the store's file
  name.
- `class-basis-pure.ts` — `classBasis` ([Class basis](#star)).
- `version-pure.ts`, `schema-versions.json` — [Versioning](#versioning).
- `published-schema.test.ts` — each table's keys and references resolve;
  `classBasis`; which versions open which.

## Conventions

- **NULL, never a placeholder.** Every column below is `NOT NULL` unless
  marked `NULL`, and a `NULL` column's absent state is NULL alone: no `0`,
  `NaN`, `255`, `0xFFFFFFFF`, default colour or stand-in radius.
- **Every enum is an open union.** `kind`, `state`, every source tag and
  every route read as a tagged union with an unknown variant, so a reader
  built before a value was added still opens the store
  ([Versioning](#versioning)).
- **A source tag sits beside the value it tags**, named `<value>_source`,
  its values the generator's own tier list (`DIST_VIA_VALUES`,
  `V_VIA_VALUES`, …) less the list's own absent member (`none`, `zero`):
  NULL is a tag's only absent state, so a tag that can be absent is marked
  `NULL`. The finalised hand-off the store writer reads carries each one.
- **Frames, vantages and epochs are in the name or the unit.** Positions
  are ICRS equatorial Cartesian parsecs with the origin at Sol, stated at
  `CATALOG_SCENE_EPOCH` (J2016.0); velocities are pc/yr in the same frame.
  Those are a frame, not a vantage: the viewer propagates them from any
  camera. A value **as seen from Sol** ends `_sol`, and `_sol_j2016` when
  it is stated at J2016.0 rather than at its measurement's own epoch.
  Everything else is vantage-free.
- **A column group that exists only on one variant is a union on its
  discriminator**, in the generated row type and in the table's constraint,
  as `objects` is on `state`: on `star`, `light` over the light columns,
  `spectral_class` over `spectral_letter` and `luminosity_class` (`mk`),
  `spectral_subclass` (`mk`, `carbon`, `wolf-rayet`) and
  `wd_temperature_index` (`white-dwarf`),
  `teff_route` over `teff_k`, `radius_route` over
  `radius_rsun` and `radius_clamp`, a source tag over its value
  (`velocity_source` over the `vt_sol_j2016_*` columns, `spectral_source` over
  `spectral_text`); on
  `galaxy`, `emission_family` over the `emission_*` and `bulge_*` columns; on
  `identifiers`, `namespace` over the designation-structure columns; on
  `relations`, `kind` over `parent_relation_id` and `pair_orbit` (`pair`).
  `pair_orbit` is a table of its own, so that half is `crossTableViolations`'s
  ([Store access](../store/README.md#files)).
  In the row type such a group is one property
  ([The vocabulary](../table-model/README.md#the-vocabulary)); one with no
  discriminator column of its own is named in the declaration
  (`tangential_velocity`, `temperature`, `elements`).
- **A detail row exists for a `shipped` object only**
  ([Object states](#object-states)).

## `objects`

| Column | Type | Notes |
| --- | --- | --- |
| `sid` | integer, primary key | the frozen Stellata ID |
| `kind` | `kind` union | the SID registry's kind |
| `state` | `state` union | `shipped`, `parked`, `merged`, `retired` |
| `canonical_key` | text | the registry ledger's key the SID was minted under (`hip:117863`, `sol:sun`, `lg:andromeda-01`), frozen; `identifiers` holds the designations the object carries now, that one among them while it still names the object |
| `first_seen` | date | the ledger's `first_seen` |
| `settled_code` | text `NULL` | the reason code of the decision that took the object out of service; set iff `state` is not `shipped` |
| `successor_sid` | integer `NULL` | set iff `state` is `merged` |

The row type is a union on `state`: `shipped` carries neither
`settled_code` nor `successor_sid`; `merged` carries both; `parked` and
`retired` carry the code alone. The table's own constraint states the same.

### Object states

**A detail row exists for a shipped object, and for no other** (owner, A1,
2026-12-11). A parked, merged or retired object keeps its `objects` row and
its identifiers. Whatever partial values its source row reached — a V
magnitude, a refused parallax — stay in its build-store part's lineage, which
the catalogue's command-line tool reads; the published store says only that
it left and why. So a detail column that every shipped object has is
`NOT NULL` with nothing to except.

Today: <!-- count:build-catalog/recordCount -->980,862<!-- /count --> shipped
star records; the build parks <!-- count:build-catalog/allocation.parked -->2,039<!-- /count --> SIDs; on 2026-12-11 the `event`
column of `data/sid/events.tsv` counts 4,236 merges, 656 retirements and 73
reinstatements.

## Detail tables — one per kind

**One detail table per kind, named after it** (owner, C1, 2026-12-11).
Where an object is, or which pipeline produced it, is never a table: a Sol
planet and an exoplanet are both `planet` rows, each with an `orbits`
relation to its host; the Sun is a `star` row. A new kind — a cluster or
association (stellata-jwh4), say — adds one table at a minor version. Each
declaration names its one kind, so the compiler pairs tables with kinds.

**A `planet` is a planet, a dwarf planet or a moon** (owner, A1,
2026-12-31). A moon is a `planet` whose `orbits` host is itself a `planet`:
the relation alone says so, and a reader listing planets without moons
filters on the host's kind. That needs every shipped Sol-system `planet` to
have exactly one `orbits` host, which `crossTableViolations` checks once
stellata-hhaw.62.48 lands; [`relations`](#relations) says when hosts are
written.

| Kind | Table | Rows in the `data/sid/ledger*.tsv` `kind` column, 2026-12-11 |
| --- | --- | --- |
| `star` | `star` | 987,346 (the Sun among them) |
| `cloud` | `cloud` | 96 |
| `galaxy` | `galaxy` | 123, all Local Group |
| `planet` | `planet` | 27: the 8 planets, Pluto and 18 moons |
| `probe` | `probe` | 5 |
| `shell` | `shell` | 2 |

### `star`

| Column | Type | Notes |
| --- | --- | --- |
| `sid` | integer, primary key | |
| `record_origin` | `walked` \| `promoted` | read off the manifest, or minted by companion promotion |
| `light` | `measured` \| `none` | `none` is a catalogued member with no per-component light evidence. The light columns — `v_mag_sol`, `av_sol_j2016`, `absmag`, `ci`, the `spectral_*` columns, `luminosity_class`, `wd_temperature_index`, `teff_k` and `radius_rsun`, each with its source, route or basis — are all NULL then, and some are NULL on a lit star too |
| `x_pc`, `y_pc`, `z_pc` | float64 | at J2016.0; the Sun is `(0, 0, 0)` |
| `vt_sol_j2016_x_pc_yr`, `vt_sol_j2016_y_pc_yr`, `vt_sol_j2016_z_pc_yr` | float64 `NULL` | tangential space motion: the proper motion at the stored distance, perpendicular to the J2016.0 line of sight from Sol; NULL with no surviving proper motion, and where the assembled speed exceeds `VELOCITY_SANITY_CEILING_KM_S` (that clamp judges the whole vector, so `rv_sol_km_s` is NULL with it) |
| `velocity_source` | tag `NULL` | `VELOCITY_VIA_VALUES` |
| `rv_sol_km_s` | float64 `NULL` | radial velocity as measured, along the line of sight from Sol; NULL where no tier answered, where the term alone exceeds the ceiling (`radialTermExceedsCeiling`), and under the whole-vector clamp; the refused value stays in lineage |
| `rv_source` | tag `NULL` | `RV_VIA_VALUES`; NULL exactly where `rv_sol_km_s` is |
| `distance_source` | tag `NULL` | `DIST_VIA_VALUES`: the parallax tier or override layer; NULL on a promoted companion with no anchor tier to inherit |
| `direction_source` | tag | `DIRECTION_VIA_VALUES` |
| `pm_rescue_source` | tag `NULL` | `PM_RESCUE_VIA_VALUES`; NULL where no rescue answered |
| `v_mag_sol` | float64 `NULL` | apparent Johnson V as measured |
| `v_mag_sol_source` | tag `NULL` | `V_VIA_VALUES` |
| `av_sol_j2016` | float64 `NULL` | the [Edenhofer 2024](/data/papers/index.md#edenhofer2024) A_V de-extinction removed, integrated through the encoded grid the runtime samples ([Build-time de-extinction](/scripts/catalog/distance/dust/README.md)); only the stretch of the line inside the cube contributes, so a line that misses it removed zero; NULL on no light |
| `absmag` | float64 `NULL` | intrinsic, de-extincted — vantage-free; the viewer re-adds extinction per frame |
| `absmag_route` | `v-and-distance` \| `curated` \| `own` \| `dmag-imputed` \| `wds-mag` \| `spectral` `NULL` | where it came from: apparent V at the stored distance (a walked star, and a held record re-curated onto its anchor's distance), the Sun's curated value, or a companion's own `CompanionAbsmag` source ([Companion promotion](/scripts/catalog/companions/README.md)); NULL on no light. A companion whose only magnitude is its anchor's (`anchor_collocated`, none today) is `light: none`, the copy the exporter's wire (owner, I1, 2026-12-13) |
| `absmag_adjustment` | `blend-split` \| `anchor-dimmed` \| `anchor-re-split` `NULL` | the post-pass that last rewrote it ([post-passes](/scripts/catalog/companions/post-passes/README.md)); NULL when none did |
| `ci` | float64 `NULL` | intrinsic B−V |
| `ci_source` | tag `NULL` | `CI_VIA_VALUES` |
| `spectral_class` | `mk` \| `carbon` \| `wolf-rayet` \| `white-dwarf` `NULL` | NULL is unknown |
| `spectral_letter` | text `NULL` | O–M on `mk` |
| `spectral_subclass` | float64 `NULL` | as stated; NULL where the source stated none |
| `luminosity_class` | text `NULL` | MK roman numeral as stated |
| `wd_temperature_index` | float64 `NULL` | [Sion 1983](/data/papers/index.md#sion) index on `white-dwarf` |
| `spectral_text` | text `NULL` | the designation the resolver settled on, as `search-index.json` `s` carries it |
| `spectral_source` | tag `NULL` | `SPECTRAL_VIA_VALUES` |
| `teff_k` | float64 `NULL` | the star's one effective temperature, by `teff_route`; NULL on an unknown class with no Apsis value |
| `teff_route` | `apsis-gspphot` \| `apsis-gspspec` \| `class-table` \| `white-dwarf-sion` \| `wolf-rayet-ramp` `NULL` | |
| `teff_gspphot_k`, `logg_gspphot`, `mh_gspphot`, `azero_gspphot` | float64 `NULL` | Gaia DR3 Apsis gspphot, as published |
| `teff_gspspec_k`, `logg_gspspec`, `mh_gspspec` | float64 `NULL` | Gaia DR3 Apsis gspspec, as published |
| `radius_rsun` | float64 `NULL` | NULL on `non-finite-luminosity`, on `class-teff` with an unknown class, on a clamp, and on no light |
| `radius_route` | `apsis-teff` \| `class-teff` \| `white-dwarf` \| `non-finite-luminosity` `NULL` | |
| `radius_clamp` | `RadiusClamp`: `floor` \| `ceiling` `NULL` | the bound of `[0.08, 2500]` the computed radius fell outside; `radius_rsun` is NULL then (owner, G1, 2026-12-13). `apsis-teff` always has one of the two; `class-teff` has neither on an unknown class |
| `constellation_sol_j2016` | IAU abbreviation `NULL` | positional, from the stored position; NULL on the Sun only |
| `multiplicity` | `single` \| `resolved` \| `unresolved` | |
| `variability_type` | the `VAR_TYPE_*` names but `UNKNOWN`, in lower case (`rr-lyrae`) `NULL` | NULL when GCVS names no variability, or none of its families |
| `variability_period_d`, `variability_amplitude_mag` | float64 `NULL` | NULL where GCVS states none |

**Space motion** (owner, F1, 2026-12-13). The store holds each star's
measured parts and never a velocity with a stand-in inside it: no zero
radial term, no `(0, 0, 0)`. A star that moves with another is a fact in
`star_shared_velocity`, never a rewrite of its own parts.

`star_shared_velocity` holds one row per star the viewer moves by
another's velocity, keyed on its `sid`, with a `rule`:

- **`inherit-anchor`** — a companion placed at or beside its anchor: a
  catalogued member moved to its anchor's position, a minted companion,
  a re-homed inner secondary
  ([Inner-pair re-home](/scripts/catalog/companions/post-passes/README.md#inner-pair-re-home)).
  `from_sid` is the star whose parts it takes. A minted companion with no
  anchor has no row: its parts are NULL.
- **`mass-blend`** — a member of a WDS root with one renderable-orbit
  pair, `pair_relation_id` that pair: v_sys = (1−q)·v_p + q·v_s over the
  two members' parts.
- **`root-anchor`** — a member of a root with two or more renderable-orbit
  pairs: `from_sid` is the root's anchor
  ([Systemic velocity](/scripts/catalog/companions/post-passes/README.md#systemic-velocity)).

`inherit-anchor` resolves first, so a blend or root anchor reads a
companion's inherited parts. On `mass-blend` and `root-anchor` the row also
stores the systemic velocity itself — `vt_sol_j2016_x_pc_yr`,
`vt_sol_j2016_y_pc_yr`, `vt_sol_j2016_z_pc_yr`, NULL when a contributing
member has none, and `rv_sol_km_s`, NULL unless every contributing member
has a measured one. `rule` is a union over `from_sid`, `pair_relation_id`
and those columns.
One function in `src/astro-core/` owns the blend and the copy, taking the
rule, the parts it names and what an absent part becomes: the store writer
passes absence through as NULL to fill these columns, the viewer's
exporter fills it with `0` to build the wire.

**Temperature and class** (owner, B1, 2026-12-11). `teff_k` is the
measured Gaia DR3 Apsis value inside the 2–60 kK window (gspphot, else
gspspec), else the class-table value (`tempKelvin` over `T_TABLES` in
`/src/catalog-format/spectral/physical-radius.ts`) — the same pick the
radius chain makes, whose white-dwarf branch reads no temperature. A
white dwarf takes [Sion 1983](/data/papers/index.md#sion)'s `50400 / index` and a Wolf-Rayet its own ramp,
overriding Apsis. An unknown class has no table row but the neutral
5000 K stand-in, so its `teff_k` is NULL unless Apsis measured one.
The radius follows the same rule (owner, E1, 2026-12-13): on `class-teff`
an unknown class has only the stand-in temperature, so `radius_rsun` is
NULL; on `apsis-teff` it is kept, its bolometric correction the neutral
row's. One
temperature per star, so the focus card, the radius and the colour agree; the card marks every route but the two `apsis-*`
as estimated (stellata-hhaw.62.29). The class is the spectral resolver's
`SpectralInfo` ([`SpectralInfo` is a variant](/src/catalog-format/spectral/README.md#spectralinfo-is-a-variant)),
stored structured: nothing parses `spectral_text` again.

**Class basis** (owner, H1, 2026-12-13) — whether the class tables read a
stated subclass or white-dwarf index, `DEFAULT_SUBCLASS` for one the
source left out, or the neutral row of an unknown class — is an accessor
on the generated row type, derived from `spectral_class`,
`spectral_subclass`, `wd_temperature_index` and the route
(`classIndex` in `physical-radius.ts`): `classBasis(spectral_class, route)`,
`route` being the temperature's or the radius's. It is never a column, so it
cannot disagree with them.

### `cloud`

| Column | Type | Notes |
| --- | --- | --- |
| `sid` | integer, primary key | |
| `center_x_pc`, `center_y_pc`, `center_z_pc` | float64 | |
| `axis_a_pc`, `axis_b_pc`, `axis_c_pc` | float64 | semi-axes; equal for a sphere |
| `quat_x`, `quat_y`, `quat_z`, `quat_w` | float64 | local frame → ICRS |
| `source` | `Z2021T1` \| `Z2020` | |
| `cloud_class` | `dark` \| `sf` \| `hii` | |
| `mass_msun` | float64 `NULL` | [Zucker 2021](/data/papers/index.md#zucker2021) Table 3 `mass_nicest`; Z2021 clouds only |
| `mass_leike_msun`, `ak_peak` | float64 `NULL` | calibration anchors; NULL unless profiled |
| `n0_cal`, `u_env`, `r_flat`, `p` | float64 | the calibrated density model ([§ 4](/docs/science-molecular-clouds.md#4-per-cloud-density-model--the-presence-pass-field)) |

### `galaxy`

| Column | Type | Notes |
| --- | --- | --- |
| `sid` | integer, primary key | |
| `morphology` | text | the morphological type |
| `center_x_pc`, `center_y_pc`, `center_z_pc` | float64 | |
| `shape` | `disc` \| `ellipsoid` | |
| `axis_a_pc`, `axis_b_pc`, `axis_c_pc` | float64 | |
| `quat_x`, `quat_y`, `quat_z`, `quat_w` | float64 | |
| `source` | `LVDB` \| `OVERRIDE` | |
| `emission_family` | `sersic` \| `disc` | |
| `v_mag_sol` | float64 | integrated apparent V |
| `colour` | text `NULL` | |
| `emission_*` | float64 `NULL` | Sérsic (`reff_a/b/c_pc`, `n`, `bn`, `pn`, `u_max`, `density0`) or disc (`rd_pc`, `zd_pc`, `r_env_pc`, `z_env_pc`, `density0`) per family, the other family's NULL; `bulge_*`, a Sérsic set, on `disc` only, NULL on a disc with no bulge (all but M31) |

### `planet`, `probe`, `shell`

`sid` alone. The generators finalise nothing else for them: ephemerides,
probe trajectories, textures and the shell meshes are viewer data or bakes
([Destinations](#destinations)). Each table exists so a shipped object has
its one detail row, and gains columns when a generator finalises a value.

## `identifiers`

| Column | Type | Notes |
| --- | --- | --- |
| `sid` | integer | |
| `namespace` | text | `hip`, `hd`, `hr`, `gl`, `gaia_dr3`, `tyc`, `synth`, `iau_name`, `eponym`, `printed_name`, `bayer`, `flamsteed`, `gould`, `gcvs`, `wds_component`, `alias`, `sol`, `lg`, `cloud`, `shell` |
| `value` | text | the designation in canonical form ([Canonical designation forms](/docs/star-naming.md#4-canonical-designation-forms)): a Bayer letter's glyph, a Flamsteed or Gould number alone, never a composed label. `gcvs` is the name as GCVS prints it, zero padding included (`V0337 Car`); `gl` keeps the prefix the record carries (`Gl 541`, `GJ 1255`) |
| `source` | tag | what stated that the object carries the designation; see below |
| `bayer_sup` | integer `NULL` | on `bayer`: the superscript, NULL when the letter has none |
| `component` | text `NULL` | on `bayer`: the component letter the authority attributes the designation to; NULL where it states none, and where WDS gives that letter to another star of the system |
| `gould_half` | `Cap` \| `Cau` `NULL` | on `gould`: Serpens' halves, numbered separately |
| `designation_constellation` | IAU abbreviation `NULL` | on `bayer`, `flamsteed` and `gould`, never NULL there: the constellation this designation is named for, which need not be the one the star lies in |
| `designation_constellation_source` | tag `NULL` | beside it: `wgsn`, `iv27a`, `simbad`, `gcvs`, or `anchor` for a companion that takes its system anchor's |

The primary key is `(sid, namespace, value)`. Lookup is by
`(namespace, value)`, which is not unique: HD numbered both
members of many close pairs. Every object in every state keeps its rows.

**The table states no preference** (owner, A1 and E1, 2026-12-30): no chosen
display name, and nothing marking one of an object's entries over another. A
consumer composes a label from these rows and the `component-of` relation;
which to show is the viewer's composer's choice
([The catalogue boundary](/docs/star-naming.md#10-the-catalogue-boundary)).
An object can hold several rows in one namespace: both HD numbers of an
unresolved pair
([An alias stops at the blend](/scripts/catalog/classic-ids/label-merge/README.md#an-alias-stops-at-the-blend)),
or two names the authority approved (`Unurgunite` and `Nganurganity`). It
holds at most one `bayer`, one `flamsteed` and one `gould` row, by a unique
index on `(sid, namespace)` over those three: where several of the authority's
rows reach one object, which is the object's own designation is the
catalogue's to settle
([The record-side join](/scripts/catalog/naming/README.md#the-record-side-join)).
`y Cen` belongs to another star than `γ Cen`, and `γ Cen A` names a component. A
spelling the authority prints as an alternate (`Yunu` in `Yunü (Yunu)`) is an
`alias` row under `wgsn`. An approved name ending in a component letter has no
row on an object a bare approved name also reaches: `Albireo A` names a
component of Albireo. Which object a designation belongs to is settled
before the row exists, by the catalogue's evidence rules, and is lineage.

**Each constellation-relative row carries its own constellation**, so a
Flamsteed number named for another constellation than the star's Bayer letter
(16 Lyn, also ψ¹⁰ Aur) is an ordinary `flamsteed` row. One whose
constellation no source states fails the build (stellata-hhaw.62.10), never
taking the one the star lies in. The wire's split of it
between `dc` and `fc` is the exporter's.

**`source` values**: `i239`, `iv25`, `v50`, `cns5`, `v70a`, `iv27a`,
`tycho2`, `gaia-dr3`, `gcvs`, `wds`, `wgsn`, `simbad`; the curated tables
`eponyms`, `name-drops`, `name-overrides` and `tyc2-hd-corrections`; `sid-registry` for a key the
registry mints (`synth`, `sol`, `lg`, `cloud`, `shell`); `curated` for Sol's
name, an `eponym` row. A cloud's or galaxy's `name` and `aliases` are `printed_name` and
`alias` rows under its own `source` value; no star has a `printed_name` row. A curated override
([Curation seam](/docs/star-naming.md#7-curation-seam)) is an `iau_name` row
under `name-overrides`, the source the composer's override tier reads.

## `relations`

| Column | Type | Notes |
| --- | --- | --- |
| `relation_id` | integer, primary key | |
| `kind` | `pair` \| `geometric-neighbour-j2016` \| `component-of` \| `orbits` | open union |
| `a_sid` | integer | primary, root anchor or host |
| `b_sid` | integer | secondary, component or orbiter |
| `parent_relation_id` | integer `NULL` | the outer pair a `pair` sits inside |
| `source` | `wds` \| `orb6` \| `msc` \| `gaia_nss` \| `ccdm` \| `geometric` | the catalogue that first listed the pair or lettered the component; `geometric` for a neighbour |

`pair_orbit`, keyed on `relation_id`, holds a `pair`'s elements and WDS
geometry: `p_days`, `t_jd`, `e`, `a_au`, `i_rad`, `omega_rad`,
`node_rad`, `q`, `sep_arcsec`, `pa_deg`, `sep_pa_epoch_jd` (absolute JD),
`dmag`, each `NULL` where absent, with `orbit_source` over the elements and
`a_source` over `a_au` (`multiples.tsv`'s `orbit_via`, `a_via`).

- **`pair`** — today's `binaries.bin` records and the CCDM pairs of two
  records, each a judgement of the catalogue's pair resolution
  ([Boundary stages](../architecture/README.md#boundary-stages)).
- **`geometric-neighbour-j2016`** — the directed nearest record within
  `BINARY_MAX_SEP_PC`, measured on the J2016.0 positions.
- **`component-of`** — a WDS component to its root's anchor record.
- **`orbits`** — a planet, moon or probe to its host. No generator states a
  host yet; the Sol-objects step (stellata-hhaw.62.21) supplies it, and adds
  its `source` value.

`source` is not `orbit_source`: a pair the MSC first listed can be drawn on a
Gaia orbit. The catalogue of a pair `multiples.tsv` holds is
its `pair_source`, one of `PAIR_SOURCES`; a pair of two records that only CCDM
lists has no row there, and its `source` is `ccdm`.

## `meta`

`interface_version` (`major.minor` text) and `content_hash`
([What the format provides](../architecture/README.md#what-the-format-provides)).

## Verdicts on today's wire fields

Which field of `catalog.bin`, `binaries.bin`, `search-index.json`,
`clouds.json`, `local-group.json` and `system-membership.json` is data, wire
or lineage: [wire-verdicts/](wire-verdicts/README.md).

## Destinations

Modules as the architecture names them
([Modules](../architecture/README.md#modules)). **Repo** is tooling outside
every package, which stays at the root through stellata-hhaw.51.

### `src/catalog-format/`

| Folder | Destination |
| --- | --- |
| `record/` | per export group: the column vocabularies (`CATALOG_SCENE_EPOCH`, `DIST_VIA_VALUES`, the `VAR_TYPE_*` names, `MULTIPLICITY_*`) → interface, each as its column's enum; the curated Sol constants (`SOL_PROPER_NAME`, `SOL_*_V_MAGNITUDE`) → catalogue; the layout, codes, sentinels, chunk plan and `SearchEntry` → viewer |
| `naming/` | viewer — the composer, the designation list and the search corpus; `greek-forms.ts` → astro-core, read by the catalogue's normalisers too |
| `spectral/` | catalogue — the MK parser and radius chain; `spectral-record-bytes.ts` and the shader's `LUM_CLASS_*` byte codes are viewer wire. The focus card's `classifyFromSimbad` / `tempKelvin` imports leave with stellata-hhaw.62.29 and .30 |
| `binaries/`, `boundaries/`, `clouds/`, `local-group/`, `public-artifacts/` | viewer |
| `ephemerides/`, `probes/` | viewer |
| `system-membership/` | viewer — the codec; the table it projects is stellata-hhaw.62.43's |
| `pipeline-outputs/` | build tooling — the step table imports it at load, and every generator may import the tooling |
| `baker-artifacts/` | viewer — the asset headers its loaders check and `CLOUDS_JSON_SCHEMA`; `ZUCKER_PROFILED_SCHEMA` is bakers, the dust bake's projection (stellata-hhaw.62.42). The Python bakers read `/src/astro-core/baker-constants.json` itself |

### `data/`

| Destination | Folders |
| --- | --- |
| catalogue | `bailer-jones`, `binaries`, `classic-ids`, `distance-validation`, `gaia`, `gcvs`, `gliese`, `hipparcos`, `iau-wgsn`, `lineage`, `local-group`, `membership`, `molecular-clouds`, `msc`, `naming`, `sid`, `simbad`, `tycho2`, `wds`, `stellarium` (boundaries; the stick figures are viewer data, read by its exporter, stellata-hhaw.62.17) |
| viewer | `ephemerides`, `probes`, `horizons`, `eclipse-canon` (the last two test references) |
| bakers | `dust` (the catalogue reads the grid as an input file), `local-bubble`, `textures` |
| astro-core | `bc03` |
| build tooling | `stamps` |
| repo | `papers` |

### `scripts/`

| Destination | Folders |
| --- | --- |
| catalogue | `binaries`, `catalog`, `clouds`, `distance-validation`, `local-group`, `refresh`, `sid`, `wds` |
| viewer | `ephemerides`, `probes`, `icons`, `site`, `perf`, `viewer-export` |
| bakers | `cloud-surfaces`, `colour`, `dust`, `local-bubble`, `textures`, `milkyway-calibration` (it reads `catalog.bin` and the dust bake reads `zucker-profiled.json` today; each gains its own projection, stellata-hhaw.62.42) |
| build tooling | `pipeline`, `util` |
| repo | `ci`, `doc-figures`, `hooks`, `og`, `release`, and the root scripts (`heavy.sh`, `build-seed.sh`, `run-queue.sh`) |

`scripts/catalog/` keeps its generators; its wire writers — the record
encoder, the search index, the boundary fade table — are replaced by
exporters at the switchover. `scripts/catalogue-store/` is the
catalogue's.

## Versioning

The interface's version is `major.minor`: the newest entry of
`schema-versions.json`, which records each version with the hash of its
declarations, group names included, since they name a row's properties. A
change to how `table-model/` stores an unchanged declaration does not move
that hash, so it appends a version by hand. `/tests/catalogue-interface-version.test.ts`
fails when the declared hash is not the newest entry's, and when an entry
main already holds was edited rather than a new one appended, so no change to
a declaration lands under a version already given out. No pull
declares the file as an input
([A pull's inputs are declared](/scripts/pipeline/step-table/README.md#a-pulls-inputs-are-declared)),
so a new version asks no archive again.

| Change | Level |
| --- | --- |
| a new table, kind, column, relation kind or enum value | minor |
| a `NULL` column made `NOT NULL` | minor |
| a column, table, kind or enum value removed or renamed | major |
| a type, unit, frame, vantage or epoch changed | major |
| a `NOT NULL` column made `NULL` | major |

A minor change is one a reader built before it still opens and reads
correctly: an unknown table is ignored, an unknown enum value reads as the
unknown variant. A new column is `NULL`, or `NOT NULL` with every existing
row filled. The major is `0` until the switchover, every change moving the
minor, so a minor under `0` promises nothing and the reader opens its own
exact version only.
`1.0` is the schema the switchover ships.
