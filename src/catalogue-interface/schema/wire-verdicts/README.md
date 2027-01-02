# Verdicts on today's wire fields

What each field of the viewer's artefacts is, once the catalogue store
exists: a stored value, or the exporter's own packing. The columns named
here are the published schema's
([Published schema v1](../README.md)).

**Data** is a column (named); **wire** is the exporter's alone;
**lineage** stays in the build-store part.

## `catalog.bin` header, name table and manifest

| Field | Verdict |
| --- | --- |
| magic, version, count, `nameTableOffset`, `nameTableLength`, reserved bytes 20–31 | wire |
| name table | wire — the display names at the approved-name tiers, composed by the exporter |
| manifest `chunkBytes`, `totalBytes` | wire — transport chunking |
| manifest `sidSuccessors` | data — `objects.successor_sid` |
| [record order](/src/catalog-format/record/README.md#record-order) (Sol, the constellation figures' stars, then the rest, each by apparent V from Sol at J2016.0) | wire — the exporter takes the figures' stars from Stellarium's figures (`figureHips`) and computes the key from `absmag`, `av_sol_j2016` and the position (`apparentVFromSol`); no-light records sort last, keyless |

## `catalog.bin` record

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
| 35 bit 4 | is_binary_primary | no column yet: the `pair` relations' `a_sid` do not give it, since a claim can name one star alone and a system takes one bit; stellata-hhaw.62.10 settles it |
| 35 bit 5 | binary_companion_synthetic | wire — derived: a `synth` identifier and no other |
| 35 bit 6 | no_light | data — `light` |
| 36 | multiplicity_status | data — `multiplicity` |
| 37 | variability type | data — `variability_type`; `0` is wire |
| 38–39 | variability amplitude (0.001 mag) | data — `variability_amplitude_mag`; quantisation and `0` are wire |
| 40–43 | HIP | data — `hip` identifier; `0` is wire |
| 44–51 | Gaia DR3 source_id | data — `gaia_dr3` identifier; `0` is wire |
| 52–79 | seven Apsis parameters | data — the `*_gspphot` / `*_gspspec` columns; `NaN` is wire |
| 80–83 | sid | data — `sid`; `NO_SID` is wire |
| 84–95 | vx, vy, vz | data — `vt_sol_j2016_*` and `rv_sol_km_s`, a star with a `star_shared_velocity` row by its `rule` over the parts it names; the sum along the J2016.0 line of sight, a `0` for an absent part, the blend over those zeros, float32 and `(0, 0, 0)` are wire |
| 96–99 | variability period (float32 d) | data — `variability_period_d`; float32 and `0` are wire |

Fields on the record no byte carries: `hdAlt` / `hrAlt`, `tyc`,
`syntheticId`, `gcvsName` and the naming fields are identifiers;
`spectral` is the `spectral_*` columns; `distVia` and `vVia`
are `distance_source` and `v_mag_sol_source`. `plxDistPc`, `plxVia` and
`originKey` are lineage: the pre-override inversion and the key lineage
cites a row by.

## `binaries.bin`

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

## `search-index.json`

| Key | Verdict |
| --- | --- |
| `i` | wire — record index |
| `p` | wire — the composed display name, approved-name tiers only |
| `b`, `bx`, `bc` | data — the `bayer` row's `value`, `bayer_sup`, `component` |
| `f`; `gd`, `gh` | data — the `flamsteed` row; the `gould` row's `value`, `gould_half` |
| `dc` | data — `designation_constellation`; its absence where it equals `c` is wire |
| `fc` | data — the `flamsteed` row's own constellation; its absence where it equals `dc`, else `c`, is wire |
| `g`, `hip`, `hd`, `hr`, `gl` | data — the `gcvs`, `hip`, `hd`, `hr`, `gl` rows; which of several HD or HR numbers is this one, the lowest, is wire |
| `hda`, `hra` | data — the object's other `hd` / `hr` rows |
| `al` | data — the `alias` rows and the `iau_name` rows the composer passes over |
| `cl` | data — the `wds_component` row |
| `c` | data — `constellation_sol_j2016` (a copy of byte 34) |
| `s` | data — `spectral_text` |
| `cp` | data — a `component-of` relation |
| `cu` | data — whether the star is of its anchor's system, a column on that relation added at a minor version |
| entry set (records with a typeable identifier) | wire |

## `clouds.json` and `local-group.json`

Data: every column in [`cloud`](../README.md#cloud) and [`galaxy`](../README.md#galaxy); `name`,
`aliases` and `id` are identifiers (`id` in the `cloud` / `lg` namespace,
the registry's canonical key); `sid` is `objects.sid`; `embedded` is data,
empty today: an embedded O/early-B star is a `star` row, and the
cross-match adds a star-to-cloud relation kind carrying `log_qh` and
`cavity_radius_pc` at a minor version. Wire: `version`, `count`, each row's array
packing, `distance` (the centroid's norm), `sigmaS` (the class's σ_s from
the noise model), `seed` (a hash of the key), `inGrid` (the centroid
against the dust cube), the whole noise model and `envelopeFadeStart`.

## `system-membership.json`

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
