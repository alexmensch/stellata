# Published schema v1

The columns of every published table, the verdict on every field the viewer's
artefacts carry today, the destination of every pipeline folder, and the
versioning rule. The table shape and its rules are the architecture's
([Published schema](../architecture/README.md#published-schema)); this file
fills them in. The interface's declarations are written from it, and once
they exist they are the authority and this file describes them.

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
  `spectral_class` over `spectral_letter`, `spectral_subclass` and
  `luminosity_class` (`mk`) and `wd_temperature_index` (`white-dwarf`),
  `teff_route` over `teff_k`, `radius_route` over
  `radius_rsun` and `radius_clamp`, a source tag over its value
  (`velocity_source` over the `vt_sol_j2016_*` columns); on
  `galaxy`, `emission_family` over the `emission_*` and `bulge_*` columns; on
  `relations`, `kind` over `parent_relation_id` and `pair_orbit` (`pair`).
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

Today: <!-- count:build-catalog/recordCount -->981,030<!-- /count --> shipped
star records; the build parks <!-- count:build-catalog/allocation.parked -->1,969<!-- /count --> SIDs; on 2026-12-11 the `event`
column of `data/sid/events.tsv` counts 4,236 merges, 656 retirements and 73
reinstatements.

## Detail tables — one per kind

**One detail table per kind, named after it** (owner, C1, 2026-12-11).
Where an object is, or which pipeline produced it, is never a table: a Sol
planet and an exoplanet are both `planet` rows, each with an `orbits`
relation to its host; the Sun is a `star` row. A new kind — a cluster or
association (stellata-jwh4), say — adds one table at a minor version. Each
declaration names its one kind, so the compiler pairs tables with kinds.

| Kind | Table | Rows in the `data/sid/ledger*.tsv` `kind` column, 2026-12-11 |
| --- | --- | --- |
| `star` | `star` | 987,346 (the Sun among them) |
| `cloud` | `cloud` | 96 |
| `galaxy` | `galaxy` | 123, all Local Group |
| `planet` | `planet` | 27, moons among them (stellata-hhaw.62.41 decides whether a moon is a kind) |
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
| `radius_clamp` | `RadiusClamp`: `floor` \| `ceiling` `NULL` | the bound of `[0.08, 2500]` the computed radius fell outside; `radius_rsun` is NULL then (owner, G1, 2026-12-13) |
| `constellation_sol_j2016` | IAU abbreviation `NULL` | positional, from the stored position; NULL on the Sun only |
| `multiplicity` | `single` \| `resolved` \| `unresolved` | |
| `variability_type` | the `VAR_TYPE_*` names but `UNKNOWN` `NULL` | NULL when GCVS names no variability, or none of its families |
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
(`classIndex` in `physical-radius.ts`). It is never a column, so it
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
| `value` | text | |
| `source` | tag | the catalogue the designation comes from; its value list is stellata-hhaw.62.37's |

Lookup is by `(namespace, value)`, which is not unique: HD numbered both
members of many close pairs. Every object in every state keeps its rows.
The authority, tier and rank columns, the structure of a constellation-
relative designation (Bayer glyph, superscript, attributed component,
designation constellation) and whether one chosen name is published are
stellata-hhaw.62.37's.

## `relations`

| Column | Type | Notes |
| --- | --- | --- |
| `relation_id` | integer, primary key | |
| `kind` | `pair` \| `geometric-neighbour-j2016` \| `component-of` \| `orbits` | open union |
| `a_sid` | integer | primary, root anchor or host |
| `b_sid` | integer | secondary, component or orbiter |
| `parent_relation_id` | integer `NULL` | the outer pair a `pair` sits inside |
| `source` | tag | the judgement that made the relation; its value list is stellata-hhaw.62.9's |

`pair_orbit`, keyed on `relation_id`, holds a `pair`'s elements and WDS
geometry: `p_days`, `t_jd`, `e`, `a_au`, `i_rad`, `omega_rad`,
`node_rad`, `q`, `sep_arcsec`, `pa_deg`, `sep_pa_epoch_jd` (absolute JD),
`dmag`, each `NULL` where absent, with `orbit_source` and `a_source`
(`multiples.tsv`'s `orbit_via`, `a_via`).

- **`pair`** — today's `binaries.bin` records and the CCDM and eclipsing
  claims, each a judgement of the catalogue's pair resolution
  ([Boundary stages](../architecture/README.md#boundary-stages)).
- **`geometric-neighbour-j2016`** — the directed nearest record within
  `BINARY_MAX_SEP_PC`, measured on the J2016.0 positions.
- **`component-of`** — a WDS component to its root's anchor record.
- **`orbits`** — a planet, moon or probe to its host. No generator states a
  host yet; the Sol-objects step (stellata-hhaw.62.21) supplies it.

## `meta`

`interface_version` (`major.minor` text) and `content_hash`
([What the format provides](../architecture/README.md#what-the-format-provides)).

## Verdicts on today's wire fields

**Data** is a column (named); **wire** is the exporter's alone;
**lineage** stays in the build-store part.

### `catalog.bin` header, name table and manifest

| Field | Verdict |
| --- | --- |
| magic, version, count, `nameTableOffset`, `nameTableLength`, reserved bytes 20–31 | wire |
| name table | wire — the display names, composed per stellata-hhaw.62.37 |
| manifest `chunkBytes`, `totalBytes` | wire — transport chunking |
| manifest `sidSuccessors` | data — `objects.successor_sid` |
| record order (apparent V from Sol at J2016.0, brightest first) | wire — the exporter computes the key from `absmag`, `av_sol_j2016` and the position (`apparentVFromSol`); no-light records sort last, keyless |

### `catalog.bin` record

| Bytes | Field | Verdict |
| --- | --- | --- |
| 0–11 | x, y, z (float32) | data — `x_pc`… at float64; float32 is the packing |
| 12–15 | absmag | data — `absmag`; NULL on no light |
| 16–19 | ci | data — `ci`; the 0.65 / solar fallback for a missing value is wire |
| 20–23 | physicalRadius | data — `radius_rsun`; the 1 R☉ stand-in, the unknown-class radius the exporter recomputes from the 5000 K row, and the clamp bound, are wire |
| 24–27 | companionIdx | data — a `geometric-neighbour-j2016` relation; `0xFFFFFFFF` is wire |
| 28–31 | nameOffset | wire |
| 32 | spectClass | data — `spectral_class` + `spectral_letter`; the byte code is wire |
| 33 | luminosityClass | data — `luminosity_class`; `255` is wire |
| 34 | constellation index | data — `constellation_sol_j2016`; the index and `255` are wire |
| 35 bit 0 | has_name | wire — derived from the composed name |
| 35 bit 1 | is_sol | data — the `sol:sun` identifier |
| 35 bit 2 | has_bayer | wire — derived from the `bayer` identifier |
| 35 bit 3 | binary_companion_only | data — `record_origin = promoted` |
| 35 bit 4 | is_binary_primary | wire — the union of the `pair` relations' `a_sid` |
| 35 bit 5 | binary_companion_synthetic | wire — derived: a `synth` identifier and no other |
| 35 bit 6 | no_light | data — `light` |
| 36 | variability amplitude (0.05 mag) | data — `variability_amplitude_mag`; quantisation and `0` are wire |
| 37 | variability type | data — `variability_type`; `0` is wire |
| 38–39 | variability period (0.1 d) | data — `variability_period_d`; quantisation and `0` are wire |
| 40–43 | HIP | data — `hip` identifier; `0` is wire |
| 44–51 | Gaia DR3 source_id | data — `gaia_dr3` identifier; `0` is wire |
| 52–79 | seven Apsis parameters | data — the `*_gspphot` / `*_gspspec` columns; `NaN` is wire |
| 80–83 | sid | data — `sid`; `NO_SID` is wire |
| 84–95 | vx, vy, vz | data — `vt_sol_j2016_*` and `rv_sol_km_s`, a star with a `star_shared_velocity` row by its `rule` over the parts it names; the sum along the J2016.0 line of sight, a `0` for an absent part, the blend over those zeros, float32 and `(0, 0, 0)` are wire |
| 96 | multiplicity_status | data — `multiplicity` |
| 97–99 | reserved | wire |

Fields on the record no byte carries: `hdAlt` / `hrAlt`, `tyc`,
`printedName`, `syntheticId`, `gcvsName` and the naming fields are
identifiers; `spectral` is the `spectral_*` columns; `distVia` and `vVia`
are `distance_source` and `v_mag_sol_source`. `plxDistPc`, `plxVia` and
`originKey` are lineage: the pre-override inversion and the key lineage
cites a row by.

### `binaries.bin`

| Field | Verdict |
| --- | --- |
| header: magic, version, count, reserved bytes 12–15 | wire |
| record reserved bytes 68–71 | wire |
| `primaryIdx`, `secondaryIdx` | data — `a_sid`, `b_sid`; record indices are wire |
| `parentRelation` | data — `parent_relation_id`; `NO_PARENT` is wire |
| `pDays` … `sepPaEpochJd` | data — `pair_orbit`; `NaN`, float32 and the `JD − J2000` offset are wire |
| `FLAG_HAS_ORBIT`, `FLAG_HAS_INCLINATION` | wire — `hasRenderableOrbit` over the stored elements |
| `FLAG_IS_INNER_OF_HIERARCHY` | wire — `parent_relation_id` is set |
| record order (outer before inner) | wire |

Which pairs exist, which end is primary and which duplicate is dropped
are the catalogue's, before the exporter reads them (stellata-hhaw.62.9).

### `search-index.json`

| Key | Verdict |
| --- | --- |
| `i` | wire — record index |
| `p` | wire — the composed display name (stellata-hhaw.62.37) |
| `b`, `bx`, `bc`, `f`, `gd`, `gh`, `dc`, `g`, `hip`, `hd`, `hr`, `hda`, `hra`, `gl`, `al`, `cl` | data — identifiers, their structure stellata-hhaw.62.37's |
| `c` | data — `constellation_sol_j2016` (a copy of byte 34) |
| `s` | data — `spectral_text` |
| `cp` | data — a `component-of` relation |
| entry set (records with a typeable identifier) | wire |

### `clouds.json` and `local-group.json`

Data: every column in [`cloud`](#cloud) and [`galaxy`](#galaxy); `name`,
`aliases` and `id` are identifiers (`id` in the `cloud` / `lg` namespace,
the registry's canonical key); `sid` is `objects.sid`; `embedded` is data,
empty today: an embedded O/early-B star is a `star` row, and the
cross-match adds a star-to-cloud relation kind carrying `log_qh` and
`cavity_radius_pc` at a minor version. Wire: `version`, `count`, each row's array
packing, `distance` (the centroid's norm), `sigmaS` (the class's σ_s from
the noise model), `seed` (a hash of the key), `inGrid` (the centroid
against the dust cube), the whole noise model and `envelopeFadeStart`.

### `system-membership.json`

Data: each system's tree, its `sources` (the evidence that linked two or
more of its records, which the tree does not record) and each record's
no-record companions, held in a
table of their own whose columns are stellata-hhaw.62.43's, added at a minor
version (owner, 2026-12-13). `relations` cannot rebuild them:
a record's `wds_component` identifier does not say where the tree places
it, nor under which of several claiming WDS ids, and the gates that shape a
system are the catalogue's judgements
([System membership](/scripts/catalog/system-membership/README.md)). Wire:
`version`, record indices (a leaf is a `sid` in the store), the order of
systems, of a group's children and of each list, and the JSON packing.

## Destinations

Modules as the architecture names them
([Modules](../architecture/README.md#modules)). **Repo** is tooling outside
every package, which stays at the root through stellata-hhaw.51.

### `src/catalog-format/`

| Folder | Destination |
| --- | --- |
| `record/` | per export group: the column vocabularies (`CATALOG_SCENE_EPOCH`, `DIST_VIA_VALUES`, the `VAR_TYPE_*` names, `MULTIPLICITY_*`) → interface, each as its column's enum; the curated Sol constants (`SOL_PROPER_NAME`, `SOL_*_V_MAGNITUDE`) → catalogue; the layout, codes, sentinels, chunk plan and `SearchEntry` → viewer |
| `naming/` | viewer — the composer (stellata-hhaw.62.37) |
| `spectral/` | catalogue — the MK parser and radius chain; `spectral-record-bytes.ts` and the shader's `LUM_CLASS_*` byte codes are viewer wire. The focus card's `classifyFromSimbad` / `tempKelvin` imports leave with stellata-hhaw.62.29 and .30 |
| `binaries/`, `boundaries/`, `clouds/`, `local-group/`, `public-artifacts/` | viewer |
| `ephemerides/`, `probes/` | viewer |
| `system-membership/` | viewer — the codec; the table it projects is stellata-hhaw.62.43's |
| `pipeline-outputs/` | build tooling — the step table imports it at load, and every generator may import the tooling |
| `baker-artifacts/` | viewer — the asset headers its loaders check and `CLOUDS_JSON_SCHEMA`; `ZUCKER_PROFILED_SCHEMA` is bakers, the dust bake's projection (stellata-hhaw.62.42). The Python bakers read `/src/astro-core/baker-constants.json` itself |

### `data/`

| Destination | Folders |
| --- | --- |
| catalogue | `athyg` (leaves with stellata-hooj.17.7), `bailer-jones`, `binaries`, `classic-ids`, `distance-validation`, `gaia`, `gcvs`, `gliese`, `hipparcos`, `iau-wgsn`, `lineage`, `local-group`, `membership`, `molecular-clouds`, `msc`, `naming`, `sid`, `simbad`, `tycho2`, `wds`, `stellarium` (boundaries; the stick figures are viewer data, read by its exporter, stellata-hhaw.62.17) |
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

The interface's version is `major.minor`, forced by the schema-hash test
([Published schema](../architecture/README.md#published-schema)).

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
exact version only; source-tag values naming the inherited spine leave with
stellata-hooj.17.12 and stellata-hooj.17.7 under `0` (owner, 2026-12-11).
`1.0` is the schema the switchover ships.
