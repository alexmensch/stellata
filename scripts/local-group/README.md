# Local Group build

`build-local-group.ts` — LVDB `dwarf_all` snapshot + hand-curated
overrides → `public/local-group.json`. `build-local-group-pure.ts`
holds the pure helpers (RA/Dec→ICRS, orient → quaternion, override
merge, standalone-row builder, display-name + catalog-designation
rules, distance filter, emission assembly, and `localGroupPayload`, the
rounded output with each object's SID);
`emission-geometry-pure.ts` holds the Sérsic deprojection and each
family's truncated-volume integral. `local-group-source.ts` and
`lg-overrides-source.ts` declare the three inputs (`../util/sources/`), `local-group-parse.ts` holds their
parsers, `local-group-json.ts` declares the output it serializes through
(`local-group:<slug>` to lineage), and `local-group-inputs.test.ts` pins the step's derived
input set, `stepInputPaths('build:local-group')` (`../util/step-inputs.ts`). The quadrature and the ρ₀ solve
itself are shared with the Milky Way band and live in
`src/astro-core/emission/density0-solver-pure.ts`. The distance envelope
and the emission block's types are what the viewer reads, so they live in
[`/src/catalog-format/local-group/`](/src/catalog-format/local-group/README.md)
(the `MAX_DISTANCE_PC` filter is documented there). All vitest-pinned in
`*.test.ts`.

The TSV parser handles both LVDB-merge and standalone-position
override rows; optional emission columns are resolved by header name.

## Inputs and output

Reads three committed source files under `data/local-group/`, each
required:

- `lvdb-snapshot.csv` — [Pace 2025](/data/papers/index.md#pace2025)
  LVDB dwarf_all table (CC0). Its declaration (`LVDB`) reads it as a
  comma-delimited `columnTable` (`../util/tsv/`), and `parseLvdb` and the
  surface-brightness test each take their own columns from it. `ra`, `dec` and `distance` are required in every row, and
  `confirmed_real` / `confirmed_galaxy` must each be `0` or `1`; an empty structure or
  photometry cell is null, and a malformed cell anywhere fails the build
  naming file, line and column.
- `overrides.tsv` — hand-curated structural detail for LMC, SMC,
  Sagittarius dSph, M 32, NGC 205; plus standalone-position rows for
  M31 and M33 which LVDB's dwarf_all table excludes.
- `aliases.tsv` — search crosswalk (type + alias designations + the
  optional `canonical` name promotion) merged into each object's `name` /
  `type` / `aliases` output fields; unmatched rows fail the build.

Emits `public/local-group.json`, the `allocation-local-group` lineage stage
(`build/lineage/`, [SID events](/scripts/sid/README.md#sid-events)) and the
`lg` SID registry partition through one `emitArtifacts` call (`../util/README.md`; the declaration is
`local-group-outputs.ts`), with one entry per renderable object
within `MAX_DISTANCE_PC` of Sol. Its check includes the step's count
snapshot, `build-local-group-expected.json` (declared in
`build-local-group-expected-json.ts`, `../util/sources/README.md#a-snapshot`):
the allocation stage's count block, keyed on its reason codes ([The staged snapshot](../util/counts/README.md#the-staged-snapshot));
`pnpm run build:local-group --update-snapshots` refreshes it. The output schema is
`/src/catalog-format/local-group/local-group-schema.ts` (`LgObjectRow`,
`LocalGroupFile`), which the client loader at
`src/client/local-group/local-group-loader.ts` reads too.

Each object also carries a `sid` (frozen Stellata ID, [§ 7](/docs/sid.md#7-storage--sid-in-every-artifact)),
allocated in-process before the emit (`allocateSibling`,
`../sid/sibling-allocation.ts`): each `lg:<id>` slug resolves against the
registry, and this step is the sole writer of the `lg` partition
(`data/sid/ledger-lg.tsv`, `events-lg.tsv`, `ledger-head-lg.json`), which it
rewrites only on a run that appends. A new slug mints under
`allocation.mint.local-group`; a vanished slug fails the build, and a rename
needs a `data/sid/sameas-overrides.tsv` bridge. See [Sibling-artifact stamping](/scripts/sid/README.md#sibling-artifact-stamping).

A `build` step on the runner
([The runner](../pipeline/README.md#the-runner--runts)): `pnpm run build:local-group`
skips it while its stamp holds `public/local-group.json` and every input
`stepInputPaths` derives — the import closure of the entry
(`../util/import-closure.ts`) and every declaration that
closure reads — so a moved parser or a new import is never missed. No live fetches at build time; refresh
of the LVDB snapshot is a manual `curl` of
`raw.githubusercontent.com/apace7/local_volume_database/main/data/dwarf_all.csv`
→ `data/local-group/lvdb-snapshot.csv`.

## Display-name rules

**Precedence: common/proper name > Messier > NGC/IC > other catalogue** —
the four rungs of `NAME_TIERS`. The *principle* is uniform across object
kinds; the rungs are not, because the catalogues aren't. The molecular
clouds run the same chain over a longer list — [Alternate names](/scripts/clouds/README.md#alternate-names)
owns the shared statement and adds Sh2/RCW/LBN/LDN/
Caldwell and Zucker-region rungs no Local Group object carries. The stars
order proper name first too, but over identifier catalogues with no
Messier or NGC/IC rung at all, since neither lists stars
(`src/client/typeahead/README.md` — `starDesignations`).

It reaches an object in two steps:

1. `displayName(lvdbName)` picks a base label from LVDB's own name
   (three branches below). LVDB's `name` column knows nothing about the
   proper names, so this step can only ever reach the top tier by luck.
2. `applyAliasMeta` promotes `aliases.tsv`'s `canonical` column over
   that base and re-sorts the whole alias list by `nameTier`. The
   demoted base is pushed into the aliases, so every name the object
   answered to before stays typeable in search.

`nameTier` is mechanical — prefix + digit probes over the one
`DESIGNATION_FORMS` roster, which also backs `isCatalogDesignation` and
`canonicalDesignation` — and drives **ordering** only. `proper` is its
residual rung, whatever no catalogue pattern claimed, so acronyms land
there too ("SMC", "LGS 3"); harmless, since the rung only sorts.

The **promotion itself is curated**, exactly as the clouds' table is,
because the tier probe cannot tell a proper name from an alternate
designation that merely lacks a catalogue prefix: "Leo III" is Leo A's
other designation, not its common name, and would be promoted over it by
any purely mechanical read. Same reason the clouds carry the sub-feature
carve-out. A `canonical` naming something absent from the row's own
aliases fails the build, and so does any promotion that would leave two
objects sharing a display name.

Promotions in the committed TSV: M31 → Andromeda Galaxy, M33 →
Triangulum Galaxy, NGC 6822 → Barnard's Galaxy, WLM →
Wolf-Lundmark-Melotte, LGS 3 → Pisces Dwarf, and — with no proper name
in play, on the Messier-over-NGC rung — NGC 205 → M110.

**The promotion never touches `id`.** The slug comes from the LVDB key
or the standalone override's name, never the display string, so a
canonical rename churns no SID and needs no `sameas` bridge.

### Conventional written form

`canonicalDesignation` normalises every designation — as `aliases.tsv` is
parsed, and wherever `displayName` passes one through: **Messier numbers
close up ("M31"); every other catalogue prefix takes a single space
("NGC 224", "UGC 5364")**. That is the convention Wikipedia's designation
lists and `scripts/clouds/build-clouds-pure.ts`'s alias table both follow, and
it is why `DISPLAY_NAME_OVERRIDES` no longer carries an `M 32` → `M32`
entry: LVDB's SIMBAD-spaced shortform closes up under the general rule.

The emitted `aliases` therefore carry **one entry per designation, not
one per spelling** — Andromeda reads `M31 · NGC 224`. The spellings a
user might type instead ("M 31", "Messier 31") are regenerated into the
search corpus at runtime by `designationVariants`
(`src/client/local-group/lg-module.ts`) rather than stored, so dropping
them from the table costs no searchability.

`displayName(lvdbName)` decides the base string through three branches:

1. **DISPLAY_NAME_OVERRIDES** — explicit map entries take precedence.
   Covers Magellanic acronyms (LMC → "Large Magellanic Cloud") and
   named non-dSph dwarfs the regex below would otherwise mis-suffix
   (WLM, Leo A, Phoenix, Sextans A/B, Pegasus dIrr, …).
2. **`isCatalogDesignation`** — names matching catalog prefixes
   (NGC / IC / UGC / DDO / M / KK / PGC / HIPASS …) followed by digits
   bypass the suffix and render in conventional form. "NGC 205" and
   "M31" pass through unchanged; "M 32" closes up to "M32".
3. **Default** — append "Dwarf Spheroidal". Used for bare constellation
   names ("Sculptor", "Draco") and Roman-numeral satellites
   ("Andromeda I", "Bootes II") where the suffix disambiguates from
   the constellation and matches catalogue-paper convention.

## Emission solver — per-object DENSITY0

Physics and calibration rationale in [Local Group luminosity model](/docs/science-local-group.md#local-group-luminosity-model);
this section carries the implementation
contract.

Every rendered object gets an `emission` block (JSON format version 2):
`family: "sersic"` carries `{ mV, reffAxesPc, n, bn, pn, uMax,
density0 }`; `family: "disc"` carries `{ mV, rdPc, zdPc, rEnvPc,
zEnvPc, density0 }` plus an optional `bulge` sub-block shaped like the
sersic params (M31 only). Everything is precomputed — the shader
consumes raw numbers and never re-derives photometry.

- `buildEmission` (build-local-group-pure.ts) owns the family routing
  and geometry rules: family from the override `profile` column (empty
  → Sérsic); default-path R_e ellipsoid = the wireframe axes;
  override-path R_e = shell axes rescaled so the sky-projected
  semi-major equals LVDB `rhalf_physical`; z_d = wireframe c / 3;
  disc envelope max(4·R_d, wireframe a) × max(4·z_d, wireframe c);
  spheroid envelope u_max = max(u₉₉(n), shell/R_e).
- `renderedWireframeAxes` decides what the WIREFRAME draws, which is not
  always the structural axes. **Disc family: the wireframe is the
  emission envelope.** The structural axes stay the emission's input
  (z_d is still `structural c / 3`, so density0 is untouched); this only
  moves the silhouette out to where emission stops. Without it the mesh
  overhangs the rings unavoidably — the vertical envelope is
  `4·z_d = 4c/3`, so the glow spills a third of the disc's thickness past
  its own outline edge-on. **Spheroid family: unchanged**, and
  deliberately ~4.6× smaller than the mesh — the wireframe is the
  half-light ellipsoid while the mesh runs to u₉₉, and light outside a
  half-light radius is what "half-light" means. The ratio is pinned so
  the gap stays deliberate.
- ρ₀ = d₀² · 10^(−0.4·m_V) / G, with G integrated **over the actual
  truncated mesh volume** through one numeric quadrature path
  (`integrateOverEllipsoid`, Gauss–Legendre in unit-ball coordinates) for
  every profile; the analytic incomplete-gamma closed forms exist only as
  vitest cross-pins. `emission-geometry-pure.ts` supplies the shapes,
  [Solving ρ₀](/src/astro-core/emission/README.md#solving-ρ--a-published-magnitude-into-an-emitters-density) owns the solve.
- **M31 bulge contract:** the bulge is its own spheroid component —
  density0 solves over the bulge's u ≤ uMax sphere via the same
  Sérsic geometry integral as every spheroid, and the renderer packs
  it as a separate Sérsic-pass instance beside the host disc
  (`emissionComponents` in
  `src/client/local-group/emission/local-group-emission-pure.ts`). The two
  volumes overlap; additive blending sums them, so the B/T flux split
  holds without a shared profile cut.
- Missing photometry, a disc row without `r_d_pc`, or a spheroid
  structure override without LVDB `rhalf_physical` fail the build
  loudly — an uncalibratable object must not ship silently dark.

`build-local-group.test.ts` pins the solved density0 for LMC / SMC /
M31 (disc + bulge) / Fornax against the committed data, plus the
⟨μ⟩_e ↔ `surface_brightness_rhalf` definitional consistency sweep. A
catalogue refresh that shifts photometry moves those pins —
re-derive, don't loosen.

## Orientation specs

| Spec                 | Semantics |
| -------------------- | --------- |
| `pa:X`               | Long axis (a) in sky plane at PA X east of north; b in sky plane perpendicular; c along line of sight to/from Sol. Used for typical dSph projection. |
| `disc:i=X,pa=Y`      | Disc plane normal at inclination X from line of sight (0 = face-on); line of nodes at PA Y east of north. a, b lie in the disc plane; c along the disc normal. Used for the Magellanic-style LMC disc. |
| `los`                | c-axis aligned with line of sight from Sol; a, b in the perpendicular plane (sky-east / sky-north basis seed). Used for SMC's line-of-sight elongation. |

The build script computes each object's local→ICRS quaternion via
Shepperd's method on a right-handed orthonormal basis. The basis
construction is exercised end-to-end in
`build-local-group-pure.test.ts` (rotated +Z lands on line of sight
for `los`, rotated +X lies in the sky plane for `pa`, disc normal at
i=0 lands on line of sight for `disc`, etc.).
