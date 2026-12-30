# Table model

One declaration per table, and everything else about the table derived from
it: the SQLite definition, the TypeScript row type and the code that moves a
row between the two. It knows no particular table; the published ones are
[../schema/](../schema/README.md)'s.

It covers what the published tables use. The build store's lineage tables
([Physical layout](../format/README.md#physical-layout)) also need a column
holding a 64-bit integer or text, read exactly, and a plain unique index;
both are stellata-hhaw.62.22's to add.

## Files

- `declare-pure.ts` — the vocabulary below, `flatColumns` (a declaration's
  stored columns) and the refusals a malformed declaration meets there.
- `row-types.ts` — `Row<T>`, a table's row as read, and `NewRow<T>`, as
  written.
- `ddl-pure.ts` — `tableDdl` / `tablesDdl`, the `CREATE` statements.
- `row-codec-pure.ts` — `rowCodec`, both directions between a row and its
  stored columns.
- `table-model.test.ts` — all four over one small table, against a real
  in-memory SQLite.

## The vocabulary

A table's `fields` map a key to one of:

| Field | Stored as | Row property |
| --- | --- | --- |
| `integer`, `real`, `text`, `date`, `reference(table)` | the column of that key | the value |
| `tag(...values)` | a text column | `{ tag }` |
| `group({…})` | its fields' columns; the key names none | an object, or `null` with every column NULL |
| `union({ case: {…} })` | a text column of that key, and the cases' columns | `{ tag: case, …that case's fields }` |
| `oneOf({…})` | its fields' columns; the key names none | `{ tag: the column set, …that column }` |

`nullable(…)` wraps a column, a tag, a union or a one-of. Groups and unions nest.

- **A group is whole or absent.** A value and its source tag go in one, so
  neither can be stored without the other. It needs a column that is always
  set in it, or an absent group and an empty one would store alike;
  `flatColumns` refuses one without.
- **A union's columns exist on the cases that name them**, and are NULL on
  every other. Two cases may name one column if both give it the same type.
- **A one-of holds exactly one of its columns**, or none where nullable: a
  radius or the bound that clamped it.
- **A nested union is a property, not a spread.** `row.light` holds the
  light columns. Intersecting a row's independent unions into one flat type
  would multiply their cases, past what the compiler expands for the star
  table.

## What enforces it

- **The file.** Every table is `STRICT`; a column set in every row is
  `NOT NULL`; a tag's column admits its listed values alone; each group,
  union and one-of is a `CHECK` over its columns. Terms compare with `IS`, never `=`:
  a `CHECK` whose expression is NULL passes. References are checked at
  commit, so insertion order is free.
- **The compiler.** A union narrows on `tag`, so a column is read only on a
  case that has it. `Row` gives every tag and union a further
  `{ tag: 'unknown', raw }`: a value added at a later minor version, which a
  `switch` must handle. `NewRow` has no such variant, so a writer supplies
  declared values only.
- **The encoder.** It throws on a non-finite `real` and a fractional or
  unsafe `integer`; SQLite stores `NaN` as NULL without a word.

A table keyed on one integer is keyed by its rowid. Any other key clusters
the table (`WITHOUT ROWID`).
