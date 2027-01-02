# Catalog record — the on-disk contract

The shapes the build writes and the runtime reads: the v12 `catalog.bin` record
layout with both directions of its codec, the record order, the transport chunk
plan, and the
`search-index.json` wire entry. `catalog-pure.ts` is the single statement of
all three, which is why the catalogue build, `src/client/loaders/` and the
viewer's readers all import it, and it imports nothing
([Record codec imports](/tests/README.md#record-codec-imports) holds it there).

## Files in this area

```
src/catalog-format/record/
  catalog-pure.ts (+ test)        The v12 binary layout and its codec, the
                                  chunk plan, the SearchEntry wire shape, the
                                  DistVia enum, the record's field
                                  encodings, the aliased-id index the
                                  runtime dispatches search on, and
                                  CATALOG_SCENE_EPOCH, the J2016.0 every
                                  stored position is stated at. Pure.
```

The build-side halves stay in `/scripts/catalog/record/`: the record-order
key and Sol's place first (`record-order-pure.ts`, [Record order](#record-order)), the
record encoder (`encode-catalog-pure.ts`), the search index's build
(`search-index-pure.ts`) and the `GAIA_APSIS` source.

## Record order

Records are sorted by **apparent V from Sol at J2016.0, brightest first**, after
Sol and the stars the constellation figures visit, by `sortByApparentV`, the one pass that hands on `Sorted` records
([Record phases](/scripts/catalog/record/README.md#record-phases)); indices are final after it. The key is
`apparentVFromSol` in `/scripts/catalog/record/record-order-pure.ts`: the stored `absmag` is intrinsic,
so the Sol→star A_V the build subtracted is added back before the distance
modulus, and a reddened star sorts as faint as it looks.

A [no-light record](#no-light-records) has no apparent V, so it takes no
key: every one sorts after the last lit record, in the order the build
handed them over (the sort is stable). Nothing it carries reaches the sky a
prefix paints, so the tail is where it costs the progressive load nothing.

**Each key is checked finite before the sort, not after it.** A comparator
sort is monotone by construction, so a pass over the sorted result can only
fail on a `NaN` key — and cannot, because `NaN` compares false in both
directions. `NaN` also scrambles every run it takes part in rather than just
its own record, so the key is the only thing worth asserting on.

**The order is load-bearing, not cosmetic.** Any prefix of the record array is
then the figures and the brightest-looking sky, which is exactly what the progressive load
paints from its first transport chunk ([On-disk transport chunking](#on-disk-transport-chunking),
[Progressive catalog load](/src/client/loaders/README.md#progressive-catalog-load)). The figure stars go ahead
of brighter ones so that first paint can draw every line
([Stick figures from Stellarium](/scripts/catalog/parse/constellations/README.md#stick-figures-from-stellarium)):
by brightness alone the faintest, EZ CMa at V 6.83, falls in the second chunk. Sol is at
index 0 (`SOL_RECORD_INDEX`), which the build asserts
(`assertSolFirst`, `/scripts/catalog/record/`) — and `catalog.solIndex` gates the boot
focus, the floating-origin seed and the whole solar system, none of which could
exist in a prefix under the absolute-magnitude order this replaced.

The order is Sol-relative and epoch-fixed, which is a claim about **transport**
and nothing else. Every record arrives regardless, so a camera deep-linked to
the LMC simply fills in from a different direction than the ordering favours;
no render decision reads it.

Three consequences for anything addressing a record by index:

- **Every cross-artifact index reference moves with it** — `binaries.bin`
  `primary_idx` / `secondary_idx`, `constellations.json` `lines[][]`,
  `search-index.json` `i`, the in-record `companionIdx`, and
  `catalog-row-index-map.json`. All are emitted by this same build, so they
  stay consistent by construction; anything generated out of band does not.
- **First-seen-wins collisions resolve differently.** `hipToIndex` and the
  typeahead's HD / HR / Gliese maps take the first record carrying a number,
  which now means the *apparently* brighter component rather than the
  intrinsically brighter one (`src/client/typeahead/README.md`).
- **Stellata IDs are unaffected** — they are frozen per object, so shared v4
  links survive any reorder (docs/sid.md). Legacy v1–v3 raw-index links were
  already best-effort across a rebuild.

## Binary catalog format (`public/catalog.bin.<i>` + manifest)

Fixed-size records in apparent-V order ([Record order](#record-order)). Current version is
**v12** with a 104-byte stride. Magic and version step together
(v3=`HYG3` … v9=`HYG9`, v10=`HYGA`, v11=`HYGB`, v12=`HYGC` — the field is four ASCII bytes,
so v10 on takes the next character rather than a second digit). v12 appended the
pulsation phase as `float32` at byte 100; v11 states the
variability period as `float32` days at byte 96 and the amplitude as a `uint16`
in 0.001 mag at byte 38; v10 moved the name table
ahead of the records and changed no record byte; v9 added a `uint8`
`multiplicity_status`, at byte 36 since v11 — see [Multiplicity status](../../../scripts/catalog/multiplicity/README.md#multiplicity-status). v8
appended three `float32` space-motion velocity components (`vx/vy/vz`,
pc/yr) at bytes 84–95 — see [Space-motion velocity](../../../scripts/catalog/distance/README.md#space-motion-velocity). v7 appended a `uint32` `sid` (Stellata ID)
at byte 80 — see [SID allocation](/scripts/catalog/README.md#sid-allocation). v5 appended a `uint64` Gaia
DR3 `source_id` at bytes 44–51 so downstream cross-match (GCVS, CCDM,
NSS, Apsis) can anchor on the same Gaia ID Stellata's source-ID-anchored
pipeline uses everywhere else; ~99.6% of records carry one (the residual
~0.4% are the famous bright binaries Gaia couldn't fit a 5p PM to). v6
appended seven `float32` Gaia DR3 Apsis astrophysical parameters at
bytes 52–79 (gspphot Teff/logg/[M/H]/A0 then gspspec Teff/logg/[M/H]),
keyed by the v5 `gaia_source_id` field — see [Gaia DR3 Apsis surfacing](../../../scripts/catalog/README.md#gaia-dr3-apsis-surfacing)
for its coverage and the runtime colour-LUT re-key it enables.

- Header (32 bytes)
  - 0–3   ASCII `HYGC`
  - 4–7   `uint32` version (currently 12)
  - 8–11  `uint32` count
  - 12–15 `uint32` nameTableOffset (= `HEADER_SIZE`; readers indirect through
                          the field rather than assuming it)
  - 16–19 `uint32` nameTableLength
  - 20–31 reserved
- Name table, then records. **Record 0 starts at
  `nameTableOffset + nameTableLength`**, which `recordsOffset(header)` is the
  single statement of — no reader adds `HEADER_SIZE` to reach a record.
- Record (104 bytes per star)
  - 0–11  `float32 × 3`  x, y, z in parsecs (equatorial, Sol at origin)
  - 12–15 `float32`      absmag — **intrinsic** (de-extincted). The build
                          subtracts the Sol→star
                          [Edenhofer 2024](/data/papers/index.md#edenhofer2024)
                          A_V so the runtime raymarch re-adds it without double-counting (see
                          [Build-time de-extinction](../../../scripts/catalog/distance/dust/README.md#build-time-de-extinction)).
  - 16–19 `float32`      ci (intrinsic B–V colour index, de-reddened by the
                          same integral; default 0.65 for missing)
  - 20–23 `float32`      physicalRadius in solar radii (computed at build time)
  - 24–27 `uint32`       companionIdx (record index of binary companion; `0xFFFFFFFF` = none)
  - 28–31 `uint32`       nameOffset (into name table, valid when flag bit 0 set; `0` = none)
  - 32    `uint8`        spectClass (0=O 1=B 2=A 3=F 4=G 5=K 6=M 7=C/S/W 8=?)
  - 33    `uint8`        luminosityClass (0=VII/D … 9=Ia+/0, 255=unknown — see below)
  - 34    `uint8`        constellation index (0–87 into `constellations.json`;
                          255=none). **Positional**, resolved from the record's
                          own xyz against the IAU boundaries — see
                          [Positional constellation membership](../../../scripts/catalog/parse/constellations/README.md#positional-constellation-membership).
                          Sol is the only record carrying 255, and
                          the build asserts it. The constellation a
                          designation is *named* for is a separate field,
                          search-index `dc` ([Search index](#search-index-publicsearch-indexjson)).
  - 35    `uint8`        flags (bit 0=has_name, 1=is_sol, 2=has_bayer,
                          4=is_binary_primary, 6=no_light — [No-light records](#no-light-records)). `has_name` means an authority
                          NAMED this star — the name table carries the naming
                          ladder's authority tiers alone (`../../../scripts/catalog/naming/README.md`).
                          `encodeCatalog` derives three bits: `has_name` from
                          the display name, `has_bayer` from the naming
                          ladder's Bayer letter, `is_binary_primary` from the
                          [binary-primary claims](../../../scripts/catalog/multiplicity/README.md#binary-primary-claims).
  - 36    `uint8`        **multiplicity_status** (`MULTIPLICITY_*`:
                          0=single, 1=resolved — a multiples.tsv member
                          row backs the record, 2=unresolved — SIMBAD
                          otype `**` with nothing resolved). See
                          [Multiplicity status](../../../scripts/catalog/multiplicity/README.md#multiplicity-status).
  - 37    `uint8`        **variability type** (`VAR_TYPE_*`: 0=unknown,
                          1=pulsating, 2=eclipsing, 3=other,
                          9=ellipsoidal; 4–8 refine
                          pulsating into families — 4=Mira, 5=semiregular,
                          6=Cepheid, 7=RR Lyr, 8=DSCT-class — keying the
                          runtime per-type radius/colour-swing table,
                          `pulsation-params-pure.ts`). The byte
                          alone decides pulsation and the chart-mode
                          ring: a record `isPairVariable` holds for
                          (eclipsing or ellipsoidal) has neither, since it
                          varies because a close pair turns. The wings bit
                          never follows from it: a pulsator in a close pair
                          has one too
                          ([GCVS](../../../scripts/catalog/parse/gcvs/README.md)).
                          A record varies at all where
                          `hasMeasuredVariability` holds: a period and an
                          amplitude, both nonzero.
  - 38–39 `uint16`       **variability amplitude** in 0.001 mag units (0 = not variable)
  - 40–43 `uint32`       **HIP** (Hipparcos number; 0 = no HIP). Only ~37%
                          of the catalogue carries HIP — the rest are filled
                          with 0 and fall back to row-index addressing in
                          shared URLs. Max observed HIP is 120,404 (fits in
                          17 bits) so 24 bits would suffice, but `uint32`
                          keeps the record stride a multiple of 4.
  - 44–51 `uint64`       **Gaia DR3 source_id** little-endian (0 = none).
                          Read off the manifest column, whose `binding`
                          cell says how it is justified; the build
                          re-derives nothing ([The identifier columns are read, never](../../../scripts/catalog/membership/README.md#the-identifier-columns-are-read-never-re-derived)
                          re-derived). IDs routinely exceed 2^53 so
                          the JS reader exposes them via `BigUint64Array`.
                          The ~0.4% residual is dominated by Gaia-saturated
                          bright binaries (Sirius, Vega, Procyon, …) absent
                          from the cross-walks; their orbital
                          rendering flows through
                          `data/binaries/multiples.tsv` instead.
  - 52–55 `float32`      **teff_gspphot** (K) — Gaia DR3 Apsis Teff from
                          gspphot. `NaN` (`NO_APSIS` sentinel) for the
                          ~15% of records absent from gspphot or whose
                          cell was blank. Tested with `Number.isNaN`.
                          A dust-dimmed star's published Teff takes this slot
                          and blanks the other six
                          ([`teff_k`](/data/dust-dimmed/README.md#what-each-quantity-is)):
                          readers take it first, so colour and card agree
                          with its radius.
  - 56–59 `float32`      **logg_gspphot** (log cgs); NaN = absent.
  - 60–63 `float32`      **mh_gspphot** ([M/H] dex); NaN = absent.
  - 64–67 `float32`      **azero_gspphot** (mag, line-of-sight extinction); NaN = absent.
  - 68–71 `float32`      **teff_gspspec** (K) — independent Gaia DR3
                          Apsis Teff from gspspec. gspphot and gspspec
                          are independent solutions; consumers preferring
                          Apsis-direct Teff typically use gspphot first,
                          gspspec as fallback. NaN = absent.
  - 72–75 `float32`      **logg_gspspec** (log cgs); NaN = absent.
  - 76–79 `float32`      **mh_gspspec** ([M/H] dex); NaN = absent.
  - 80–83 `uint32`       **sid** — Stellata ID ([§ 7](/docs/sid.md#7-storage--sid-in-every-artifact)), the frozen
                          per-object wire identity. Every shipped record is
                          nonzero: a failed allocation lands nothing
                          ([SID allocation](/scripts/catalog/README.md#sid-allocation)); `0`
                          (`NO_SID`) is reserved as the none sentinel.
  - 84–87 `float32`      **vx** — space-motion velocity x (pc/yr, equatorial
                          Cartesian, Sol at origin). See
                          [Space-motion velocity](../../../scripts/catalog/distance/README.md#space-motion-velocity).
  - 88–91 `float32`      **vy** — space-motion velocity y (pc/yr).
  - 92–95 `float32`      **vz** — space-motion velocity z (pc/yr).
  - 96–99 `float32`      **variability period** in days (0 = not variable)
  - 100–103 `float32`    **phaseAtJ2000** — the cycle fraction at J2000.0, 0 =
                          maximum light. NaN (`NO_PHASE`) = no observed maximum
                          anchors it, as on every class but Cepheids and RR Lyrae
                          ([Pulsation anchors](/scripts/catalog/parse/pulsation-anchor/README.md)).
- Name table: length-prefixed UTF-8 strings (`uint16` length then bytes).
  **Offset 0 is reserved** as the "no name" sentinel (2 zero bytes of
  padding); real names start at offset ≥ 2. It sits **ahead of** the records
  so the first transport chunk is self-contained: behind the records, a
  progressive load would show every named star its composed designation until
  the last chunk landed, and the named stars are exactly the ones a first
  paint puts on screen.

Luminosity class encoding (Morgan–Keenan):
`0=VII/D (white dwarf), 1=VI/sd, 2=V (dwarf), 3=IV (subgiant), 4=III
(giant), 5=II (bright giant), 6=Ib, 7=Iab, 8=Ia, 9=Ia+/0 (hypergiant),
255=unknown`.

**Period and amplitude keep GCVS's own precision.** Every shipped amplitude is
a whole number of 0.001 mag steps, and float32 is the width the viewer holds a
period in. A period error multiplies by every cycle since the epoch, so a
coarser one puts a short-period star at the wrong phase: 1e-4 of an RR Lyrae's
half day is several whole cycles over 75 years. `encodeAmpUnits` throws on an
amplitude that would store as 0, which reads as not variable, and
`distinctPeriods` in `build-catalog-expected.json` counts the distinct periods
written per variability class.

The byte plan above is encoded once in `src/catalog-format/record/catalog-pure.ts` as
`HEADER_LAYOUT`, `RECORD_LAYOUT`, `RECORD_FIELD_KINDS`, `HEADER_SIZE`,
`RECORD_SIZE`, `MAGIC`, `BINARY_VERSION`, `NO_COMPANION`, `NO_APSIS`, and `NO_PHASE`.
Writer (`../../../scripts/catalog/record/encode-catalog-pure.ts`), runtime reader
(`src/client/loaders/catalog-loader.ts`), and the verify tool
(`../../../scripts/catalog/validate/verify-catalog.ts`) all index off those constants —
there are no inline byte offsets to drift apart. If you add fields,
extend `RECORD_LAYOUT` + `RECORD_FIELD_KINDS` and **bump
`BINARY_VERSION` + `MAGIC`** in `catalog-pure.ts`.

**Both directions of the record codec live in `catalog-pure.ts`**, so no
consumer spells out a `view.get*` / `view.set*` byte read of its own:

| Direction | Surface | Consumers |
| --- | --- | --- |
| write | `writeStarRecord`, `writeCatalogHeader`, `encodeNameTable` | `../../../scripts/catalog/record/encode-catalog-pure.ts`, loader round-trip tests |
| read, one record | `readRecordField`, `readRecordFieldBig` | `../../../scripts/catalog/catalog-lookup.ts` (AoS) |
| read, one column × all records | `decodeRecordColumn`, `decodeRecordColumnBig` | `catalog-loader.ts` (SoA), `../../../scripts/catalog/columns/catalog-columns.ts` |
| read, header / name table | `readCatalogHeader`, `readNameTable` | both readers |

Each picks its `view.get*` call from `RECORD_FIELD_KINDS`, so a field's
declared wire type and the bytes a reader pulls cannot disagree. The two
read shapes exist because the sinks differ, not the bytes: the AoS reader
yields one `CatalogRecord` object per call, while the SoA loader fills
parallel typed arrays and does so **column-at-a-time** — one kind
dispatch per column, then a tight constant-getter loop, which decodes the
390k-record catalog ~35% faster than a per-record pass over every field.
The *record reader surface* block of `src/catalog-format/record/catalog-pure.test.ts` pins the
two read shapes against each other and against the writer. The free flag bit today is `0x80` (see
`FLAG_*` exports). `0x08` is `FLAG_BINARY_COMPANION_ONLY` — set on
records added by `companion-promotion.ts`. `0x20` is
`FLAG_BINARY_COMPANION_SYNTHETIC` — set additionally when the
promoted record's only addressable identifier is a synthetic key
(`synth-<wds_id>-<comp>`) because the multiples.tsv row carries
no own gaia and no non-inherited HIP (Algol Ab, the Aa1,2 WDS-
truncated secondary, and the inherited-HIP escape's after-
stripping output land here). Bits come from the
`RESERVED_FLAG_BITS` pool — no `BINARY_VERSION` bump needed.
Layout consistency is pinned by the `binary-format constants`
block in `src/catalog-format/record/catalog-pure.test.ts`.

### No-light records

`0x40` is `FLAG_NO_LIGHT`: a catalogued member with no per-component light
evidence. It keeps its record — position, orbit, identifiers — but its
`absmag`, `ci`, `physRadius` and spectral bytes carry no measurement. The
flag is the state; no reader infers it from a magnitude. Every reader of
those fields matches on `recordHasLight(flags)` before reading them, and the
viewer neither draws, picks, searches nor focuses such a record; the drawn
primary's companion list names it with "(unknown brightness)"
([No-light stars](/src/client/star-pipeline/README.md#no-light-stars) lists each viewer reader).
The build's boundary fade sweep and the band's resolved-light measure skip it
too ([`scripts/catalog/boundaries/`](/scripts/catalog/boundaries/README.md),
[`scripts/milkyway-calibration/`](/scripts/milkyway-calibration/README.md)). It sorts after every
lit record ([Record order](#record-order)).

### On-disk transport chunking

Cloudflare Workers rejects any single static asset > 25 MiB
(`WORKERS_MAX_ASSET_BYTES`, [What ships](../../../scripts/README.md#what-ships)), and the
assembled binary is well past that, so it is **not** written as one file.
The build slices the assembled buffer into sequential byte-range chunks
(`public/catalog.bin.0`, `.1`, …), plus `public/catalog-manifest.json`
carrying `{ chunkBytes[], totalBytes }`. The split is **transport-only**
— the record layout above is untouched, and `assembleCatalogChunks`
reconstructs the source buffer byte-for-byte.

**The chunk sizes ramp**: `planCatalogChunks` starts at
`CATALOG_FIRST_CHUNK_TARGET_BYTES` (1 MiB) and doubles each chunk up to a
`CATALOG_CHUNK_TARGET_BYTES` ceiling (16 MiB, headroom under the Workers
limit). Two things follow from the ramp, and both are the point:

- **Chunk 0 is the first-paint payload.** Measured on today's build:
  **<!-- count:build-catalog/recordsInFirstChunk -->10,012<!-- /count --> records, 703 KB gzipped, ending at apparent V 6.61** — in
  apparent-V order ([Record order](#record-order)) that is the naked-eye sky, and it is
  smaller than every other artifact boot fetches, so the star catalogue
  stops being the thing first paint waits on. `recordsInFirstChunk` in
  `../../../scripts/catalog/build-catalog-expected.json` pins the count. **It does not move with
  the catalogue's depth**: the ramp's first chunk is a fixed byte budget,
  so the V ≤ 11 floor left this row untouched and added chunks at the
  faint end instead.
- **Each chunk roughly doubles the star count until the ramp tops out**,
  which is a near-constant perceptual step (a magnitude is ~2.5× the count,
  so a doubling is ~0.75 mag). Past the 16 MiB ceiling each chunk is a flat
  ~161k records instead, ~0.3 mag apiece at this density. Measured,
  cumulative, today's <!-- count:build-catalog/recordCount -->980,862<!-- /count -->-record build; the build prints this table's
  `records` and `faintest V` columns on every run:

  | chunk | raw | gz | cumulative gz | records | faintest V |
  | --- | --- | --- | --- | --- | --- |
  | 0 | 1 MiB | 703 KB | 703 KB | <!-- count:build-catalog/recordsInFirstChunk -->10,012<!-- /count --> | 6.61 |
  | 1 | 2 MiB | 1.43 MB | 2.14 MB | 30,177 | 7.61 |
  | 2 | 4 MiB | 2.84 MB | 4.98 MB | 70,507 | 8.41 |
  | 3 | 8 MiB | 5.58 MB | 10.56 MB | 151,167 | 9.14 |
  | 4 | 16 MiB | 10.96 MB | 21.52 MB | 312,486 | 9.87 |
  | 5 | 16 MiB | 10.83 MB | 32.36 MB | 473,805 | 10.29 |
  | 6 | 16 MiB | 10.79 MB | 43.15 MB | 635,125 | 10.60 |
  | 7 | 16 MiB | 10.78 MB | 53.93 MB | 796,444 | 10.84 |
  | 8 | 16 MiB | 10.71 MB | 64.64 MB | 957,764 | 11.56 |
  | 9 | 2.29 MiB | 1.33 MB | 65.98 MB | <!-- count:build-catalog/recordCount -->980,862<!-- /count --> | 26.60 |

  The last row's faintest V is a promoted companion at 3.6 pc with M_V 28.8,
  not a bad sort — the column is each chunk's faintest, so it tracks the
  population's tail rather than a bound.

The ceiling is what the deploy limit constrains; the floor is what latency
constrains. Flattening the ramp to save requests trades first paint for a
handful of round trips and is the wrong side of that deal.

The manifest also carries
the optional `sidSuccessors` side-field (retired sid → successor sid
pairs, [§ 9.4](/docs/sid.md#94-migration-semantics--exact-table), derived from the `merge` events in `data/sid/events.tsv` by
`sidSuccessorPairs`) so the runtime SID resolver can follow merges
without an extra fetch; omitted while empty.

The chunk-plan / filename / assembly helpers (`planCatalogChunks`,
`catalogChunkFilename` and the `CATALOG_CHUNK_FILENAME` pattern it matches,
`assembleCatalogChunks`, `CatalogManifest`) live
in `catalog-pure.ts` and are the single reassembly contract shared by
all three consumers: the writer (`../../../scripts/catalog/stages/catalog-emission.ts`), the runtime loader
(`src/client/loaders/catalog-loader.ts`, fetch), and the Node test/verify
reader (`../../../scripts/catalog/columns/catalog-buffer.ts` `readCatalogBuffer`, fs). The chunks are a
declared output family of `build:catalog` (`../../../scripts/util/emit-artifacts.ts`):
once the new set has landed, any chunk it does not include is deleted, so a
shrunk chunk count can't strand stale files. The skip gate and all Node
consumers key off the manifest, not a monolithic `catalog.bin`. Byte-identical reassembly is pinned in
`src/client/loaders/catalog-loader.test.ts`.

The build script also asserts every headline count (record count, GCVS
xrefs, binary inference output, CCDM doubles, name-table entries,
search-index entries, etc.) against
`scripts/catalog/build-catalog-expected.json` before any output lands. A
deliberate change refreshes the snapshot with
`pnpm run build:catalog --update-snapshots`; an unintended drift
exits non-zero with a per-key diff and leaves `public/`, `build/` and the
committed ledgers as they were. `scripts/catalog/build-counts.ts` carries
the pure comparator + formatter and has its own vitest coverage; the
check-or-rewrite side is `snapshotCheck` in `../../../scripts/util/snapshot-check.ts`.
`--update-snapshots` reruns the step it names even when fresh, so an
up-to-date tree can still refresh a snapshot. The stamp's code inputs are the build's import closure plus the
non-code files beside it (`../../../scripts/util/step-inputs.ts`), so editing any module the
build imports — `src/client/` ones included — or either snapshot invalidates
the artifact.

## Search index (`public/search-index.json`)

Separate from `catalog.bin` so the main binary stays rendering-focused.
One JSON array entry per star with at least one searchable identifier — a
name, a designation, a catalogue number, or a WDS component letter, since
a component composes its label from its system. Short keys
(`i/p/b/bx/bc/f/gd/gh/g/hip/hd/hr/hda/hra/gl/c/dc/s/cl/cp/al`) to keep
wire size down — file is ~15 MB raw, ~4 MB gzipped. Loaded in parallel
with `catalog.bin` in `main.ts`.

**The entry is a structured designation SET, not a set of labels** — `p`
the record's NAME, `b`/`bx`/`bc` the Bayer glyph with its index and the
component the authority attributes it to, `f`/`gd`/`gh` the Flamsteed and
Gould numbers, `al` the spellings the ladder displaced. Nothing on the
wire is a composed string and nothing parses one; [Two callers, one composer](../naming/README.md#two-callers-one-composer)
owns the rest.

`hda`/`hra` carry the further HD / HR numbers a record answers to but does
not display. The build picks which: `hd` / `hr` is the lowest number across the
manifest's `hd` + `hd_alt` (`hr` + `hr_alt`) cells, `withPreferredNumbers`
([Several numbers, one shown](../naming/README.md#several-numbers-one-shown);
[An alias stops at the blend](../../../scripts/catalog/classic-ids/label-merge/README.md#an-alias-stops-at-the-blend)). The `s` field carries
the raw spectral designation the spectral resolver settled on ("G2 V",
"M1.5Iab-b", "K0III+K7V", …) for the hover tooltip display. The `g` field carries the GCVS variable-star
designation (`R CrB`, `VY CMa`, `V0645 Cen`) the cross-match attaches
(`../../../scripts/catalog/parse/gcvs/README.md`). ~<!-- count:build-catalog/gcvsNamed k3 -->15.2k<!-- /count --> stars are named (`gcvsNamed`), a superset
of the ~<!-- count:build-catalog/gcvsMatched k2 -->4.6k<!-- /count --> with a renderable period (`gcvsMatched`): a designation is
attached on name-resolution alone, so aperiodic variables (Proxima =
V0645 Cen, R CrB, T Tau, novae) are searchable but never pulsate.

Multiple-star components additionally carry `cl` (canonical WDS component
letter) + `cp` (the record its system's designation comes from), emitted
by `buildComponentDesignations` (`/scripts/catalog/companions/record-index/`) after the
row-index map is built — reading each `multiples.tsv` pair's ends from
the one pair resolution whose drawn ends the `binaries.bin` writer reads.
The pair drives both the composed display label ("Sirius B") and the
runtime "<system> <letter>" aliases ("Alpha Centauri C" / "α Cen C" →
Proxima). `cp` is the WDS ROOT's anchor, not the pair cursor's:
[Component-letter search designations](../../../scripts/catalog/companions/record-index/README.md#component-letter-search-designations).
`cu` marks a star WDS only lists with `cp`'s system, which displays its own
identifier before the letter.
Coverage is bounded by what decomposes in `multiples.tsv`
(`componentDesignations` in build-counts pins the total).

`c` is the record's **positional** constellation (byte 34) and drives the
dropdown's context line; `dc` is the constellation a designation is *named*
for, and is the one every alias and display label but a Flamsteed number's is built against. `dc`
ships only where the two diverge AND the entry carries a
constellation-relative designation (`b`/`f`/`gd`/`g`/`cl`) — **<!-- count:build-catalog/designationConMismatch -->125<!-- /count -->** entries,
`designationConMismatch` — so the reader's `designationConIndex(dc, c)`
fallback carries the rest at no wire cost. `fc` is the Flamsteed number's own
constellation, shipped only where it is neither (16 Lyn is ψ¹⁰ Aur), and
`flamsteedConIndex(entry)` is its one reader. The cascade behind the field:
[The designation constellation](../../../scripts/catalog/naming/README.md#the-designation-constellation).

Field shape pinned in `src/catalog-format/record/catalog-pure.ts` as the `SearchEntry`
interface — the writer (`../../../scripts/catalog/record/search-index-pure.ts`) and the reader
(`src/client/typeahead/search.ts`) both import it; drift = compile error.

Which forms dispatch to an exact-match map and which are Fuse-fuzzy, and
every ASCII / constellation-expanded spelling derived off the structure
above, are the reader's own:
[Star search](/src/client/typeahead/README.md#star-search).

The dropdown deduplicates by star index so a star with multiple matching
Bayer variants shows up once.
