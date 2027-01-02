# binaries — the `binaries.bin` wire layout

`binaries-format.ts` is the v1 `BIN1` layout of `public/binaries.bin`: one
fixed-size record per physical pair. Its writer (`build:binaries-runtime`,
[Runtime side artifact](/scripts/binaries/runtime/README.md#runtime-side-artifact))
and the viewer's loader (`/src/client/binaries/binaries-loader.ts`) both
read every offset and flag from it. `BINARY_ELEMENT_KEYS` is the one list of
a record's orbital elements and WDS geometry (`BinaryElements`), which the
writer's pair and row types are built from. `encodeBinaries` turns
`BinaryRecord`s (absent elements null) into the file's bytes; the writer and the loader's
tests both encode through it. `decodeBinaries` is its inverse, every record in file
order, throwing `BinariesParseError` (`kind` magic, version or truncated) on a buffer
that is not a whole v1 file; the viewer's loader and the catalogue invariants
both read the file through it.

`kepler-relation.ts` (+ test) is the rule over a decoded record's fields that
says whether it is an orbit: `keplerRelationParams` (the `FLAG_HAS_ORBIT` +
finite-elements gate → tier and `relationToElements`' elements, null for a
Tier-3 or malformed record), `pairKeplerParams`, the same answer for a pair not
yet written, and `relationBaselineOffsetPc`, R at the pair's
`sep_pa_epoch_jd` (J2000 when it carries none). Every surface that reads a pair
as an orbit — the viewer's walk, path layer and cards, companion promotion's
[placement](/scripts/catalog/companions/placement/README.md#position), and rule 4 of
[the catalogue invariants](/scripts/catalog/validate/invariants/README.md) —
asks it, so none disagrees with what the walk animates.

- Header (`HEADER_SIZE`, 16 B; `HEADER_LAYOUT`): `MAGIC` (`BIN1`), uint32
  `VERSION`, uint32 record count, 4 B reserved. Little-endian throughout.
- Record (`RECORD_SIZE`, 72 B): `RECORD_LAYOUT` gives each field's byte
  offset and wire type, keyed by its record property; `encodeBinaries` and
  `decodeBinaryRecord` both walk it, so neither spells an offset or a type. Indices and flags are uint32, `parent_relation` int32 (`NO_PARENT`,
  -1, for a top-level pair), `P_days` / `T_jd` float64, every other element
  float32. A missing element is NaN. `sep_pa_epoch_jd` is stored as
  `JD − J2000_JD`, so float32 keeps about a minute of precision; the loader
  adds `J2000_JD` back. The trailing 4 B are reserved.

Flag bits on each record:

- `FLAG_HAS_ORBIT` (`0x1`) — every element the orbit walk consumes is
  present: P, T, e, a, ω, q. Ω is optional (the walk falls back to 0; only
  Tier 1 reads it). `hasRenderableOrbit` is that rule over a row's element
  cells: the writer sets the bit by it, so a record carrying it is
  Kepler-evaluable, and the catalogue build's orbit-aware passes ask it
  the same question.
- `FLAG_HAS_INCLINATION` (`0x2`) — `i_rad` is valid; set only with
  `FLAG_HAS_ORBIT`. Unset, the walk uses the galactic-Z orbit normal
  ([Tier mapping](/src/client/binaries/README.md#tier-mapping)).
- `FLAG_IS_INNER_OF_HIERARCHY` (`0x4`) — the pair sits inside another (Algol
  Aa1,Aa2 inside Aa,Ab); `parent_relation` is the outer pair's record index.
- `FLAG_ECLIPSES` (`primary` `0x8`, `secondary` `0x10`) — the pair's eclipses
  give that end's star its variability period, as the catalogue build decides
  ([Which companion eclipses](/scripts/catalog/companions/eclipsing-pair/README.md)).
  One bit per end, since the decision is a star's: the other end may be a
  variable of its own. Unset says no more than that none was decided.

Records are written outer-before-inner, so `parent_relation` is always below
the child's own index and one forward pass evaluates parents first.
