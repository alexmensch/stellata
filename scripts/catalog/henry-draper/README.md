# Henry Draper catalogue — the typed source

What the catalogue that issued an HD number prints for it, read from the
committed table and never by hand. The table, its columns and its provenance:
[`data/henry-draper/`](/data/henry-draper/README.md).

## Files in this area

```
scripts/catalog/henry-draper/
  henry-draper-source.ts       HENRY_DRAPER, the committed table as a map from
    (+ test)                   HD to HdCatalogueRow, and its parse.
  henry-draper-fixture.ts      Test-only: henryDraperTsv, the table's text from
                               rows.
```

## Reading a row

- **A magnitude is a variant, not a number.** `photovisual` and
  `photographic` are `null` where the catalogue prints nothing (an uncoded `0.0`
  included), one of
  `nebula` / `variable` / `nova` / `cluster` where it prints that word, which
  VizieR codes as 20, 30, 40 or 50, and otherwise a `magnitude`.
- **`basis` says whether it was measured.** An `inferred` value was computed
  from the other magnitude and the spectral type; `unstated` is a value the
  table gives no code for.
- **`combined` is the light of more than the entry's own star.**
- **`remark: 'deleted'`** marks an entry its editors withdrew; it is kept, so
  its number still answers.
- The `intensity` column is checked for and not surfaced.

## Consumed by

`build:errata`, which holds the register's III/135A row to the table, and the
two suites that hold a curated row's `printed` value to the catalogue
([`crossed-hd/`](../classic-ids/crossed-hd/README.md)).
