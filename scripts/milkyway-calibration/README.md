# Band calibration measurements

What the star catalogue already draws, measured off the built `catalog.bin`
against the Milky Way band model, and written into the band's calibration as
one generated module. The band then marches the model **minus** that light,
so the sky never carries a star twice ([The resolution hole](/src/astro-core/milkyway/calibration/README.md#the-resolution-hole--the-band-marches-the-model-minus-the-drawn-stars)).

```bash
pnpm run measure:band-resolved              # needs a built public/catalog.bin, ~2 s
pnpm run measure:band-resolved -- --manifest path/to/catalog-manifest.json
```

It is a TypeScript bake on the step table
([Step kinds](../pipeline/README.md#step-kinds)), recorded in
`data/stamps/measure-band-resolved.json`. Its record holds a hash of
each catalogue column in `STAR_FIELDS`, never the catalogue's bytes
(`describe`, through `catalogColumnsProjection`): a catalogue rebuild that
moves any measured column (any membership change does) stales it, as an edit
to the code it imports does, and one that moves only a name or an unread field
leaves it fresh.

**A local `pnpm run build:data` reruns it when it is stale** and prints whether
`resolved-hole-table.ts` moved; the record is to be committed either way, and a
moved table also owes the re-pins [below](#what-the-run-says-and-what-it-does-not).
CI never reruns it: a stale record fails the build there, naming the first
command above. A `--manifest` run measures another catalogue and writes no
record, so the table reads stale until a plain run.

```
scripts/milkyway-calibration/
  measure-resolved-light.ts   Entry point. Reads the five record columns the
                              measurement needs (xyz, absmag, flags), prints every
                              figure, and writes
                              src/astro-core/milkyway/calibration/resolved-hole-table.ts;
                              its describe is the same columns' projection.
  resolved-hole-table-outputs.ts
                              RESOLVED_HOLE_TABLE_OUTPUTS, the one file the
                              bake writes, as its emitArtifacts declaration.
  measure-inputs.test.ts      The bake's input set: the column reader, and
                              baker-constants.json as its one data file, so
                              no snapshot beside an imported module joins it.
  resolved-light-pure.ts      The cap sums, the (shell × latitude band) cells,
    (+ test)                  the table they become, and the light the table
                              removes. Pure. STAR_FIELDS is the one list of
                              record columns the measurement reads.
```

The quadrature samples stay on the cell that owns them and nothing copies
them: 8,000 directions × 8 sub-steps × 32 shells is 2 M of them, and the
all-sky roll-up (`shellTotals`) needs two scalars per shell, not the
samples. `shellHoleLight` reaches them where they are.

## What it writes

`resolved-hole-table.ts` carries two things, both measured, neither authored:

- **`RESOLVED_CATALOGUE_CAP`** — Σ10^(−0.4·V) over the records inside a 10°
  cap on the ICRS J2000 galactic centre and north pole, per arcsec². `V` is
  `absmag + 5·log10(d/10)`, so the rows are **de-extincted**; only the pole is
  commensurable with an observed sky total (`diffuse-reference.ts`).
- **`RESOLVED_HOLE_VALUES`** — the catalogue's share of the band model's
  light in each of 32 log-distance shells × 8 equal-|sin b| bands around Sol,
  clamped to [0, 1]. Layout constants live in `resolved-fraction-pure.ts`;
  this file is data.

Which catalogue they were measured on is the bake's record, not the table:
CI builds the full catalogue, so a table measured on a shallower local build
reads stale there and fails the build.

## How a cell is measured

Both sides of the ratio are luminosities in the band's own flux unit,
`100·10^(−0.4·M_V)` per star and `ρ₀ × shape` per pc³ for the model:

- **Catalogue** — every record with a measured brightness (`recordHasLight`;
  the caps match on it too) binned by its distance from Sol and its
  |sin b| from Sol, summing `starLuminosity(absmag)`. Intrinsic magnitudes,
  matching the model's intrinsic emissivity; the dust is applied to both
  later, in the march.
- **Model** — `discDensity + bulgeDensity` at 8,000 Fibonacci directions ×
  8 radial sub-steps per shell, each sample carrying its volume element. The
  same samples are what `holeLight` weights by the table, so the reported
  "table removes" column is the shader's own sampling of the shader's own
  table, not a re-derivation.
- **A cell under `MIN_STARS_PER_CELL` (500) stars** takes its shell's
  all-sky share. The ratio is a sum over a heavy-tailed luminosity function
  and a single giant moves a thin cell by a quarter; the innermost and the
  outermost shells are where this bites, and both carry almost no band light.
- **A cell or shell with no model light** has no share, and the bake throws
  naming it rather than writing one.

The shell average is over the whole sky, so the table cannot see structure in
longitude — the Gould Belt, Sco–Cen, the dust toward the centre. It shows as
plane cells reading over 1 within 200 pc (clamped) and as the hole column
toward the centre outshining the centre cap.

## What the run says, and what it does not

The run prints the raw shares and the star counts per cell, the all-sky shell
table with the table's own sampled share beside the observed one, the light
budget (the hole's light against the catalogue's over the tabulated volume,
and against the model's), and the two dust-free columns from Sol with and
without the hole against the catalogue caps. Those figures are the
acceptance for a regeneration: the hole's column at the pole has to land close
to the pole cap (<!-- count:milkyway-sightlines/holeOverCapNgp d3 -->0.046<!-- /count --> mag brighter as shipped, pinned as
`holeOverCapNgp`), and the whole-model share has to stay well under a
hundredth. The centre's hole column is NOT a
tolerance — dust-free, the GC's total and unresolved columns differ by so
little that their difference amplifies any error many times over
([The resolution hole](/src/astro-core/milkyway/calibration/README.md#the-resolution-hole--the-band-marches-the-model-minus-the-drawn-stars)).

It does **not** re-pin anything. Every consumer test (`/tests/integration/milkyway.test.ts`,
`band-peak-pure.test.ts`, `scene-adaptation-pure.test.ts`,
`march-plan.test.ts`) pins the sightline table the shipped hole produces,
and moves when the table does. Run the suite after a regeneration and
re-pin deliberately: the figures the calibration docs quote re-pin through
their snapshot ([Measured figures](/scripts/doc-figures/README.md#measured-figures--a-tests-pins-as-a-snapshot)),
the rest by hand.
