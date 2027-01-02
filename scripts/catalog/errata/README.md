# Errata — the register of catalogue errors

Builds `data/errata/errata.tsv` from every file that corrects a catalogue, and
drafts the reports. What counts as an erratum, the hand-kept files and the
rules are [`data/errata/README.md`](/data/errata/README.md).

## Files in this area

```
scripts/catalog/errata/
  erratum-pure.ts             Erratum, its id, the catalogues and who
                              maintains each, and the fault cell's parse.
  feeds-pure.ts (+ test)      A file's rows as errata, one function per
                              shape of file.
  read-register.ts            FEEDS, every file that feeds the register;
                              readRegister reads them, observed.tsv,
                              reports.tsv and the held tables.
  orb6-periods-pure.ts (+ test) ORB6's printed periods, by orbit.
  register-pure.ts (+ test)   buildRegister: each erratum with its verdict,
                              or every reason the two do not hold together.
                              The test covers the report's draft too.
  verdicts-pure.ts (+ test)   reports.tsv's parse and the status it gives.
  report-pure.ts              draftReport, one recipient's text.
  observed-source.ts          OBSERVED_ERRATA, observed.tsv declared.
  verdicts-source.ts          ERRATA_VERDICTS, reports.tsv declared.
  errata-tsv.ts               ERRATA_REGISTER, the register's codec.
  errata-outputs.ts           ERRATA_OUTPUTS.
  build-errata.ts             `pnpm run build:errata`.
  report-errata.ts            `pnpm run errata:report <recipient>`.
  fault-fixture.ts            withOurs, test support for the files that carry
                              `fault`.
  errata-coverage.test.ts     Every hand-kept or corrections-type table
                              under data/ is a feed or exempt; 47 Oph in the
                              committed register.
```

## The feeds

| Shape | Files | An erratum is |
|---|---|---|
| `cellErrata` | the two IAU lists' corrections | every row |
| `mscErrata` | the MSC velocity corrections | every row |
| `crossIndexErrata` | the IV/27A corrections | every row |
| `tyc2HdErrata` | the Tycho-2 HD corrections | every catalogue, IV/25 or SIMBAD, that prints another number on the entry |
| `flamsteedErrata` | the refused Flamsteed numbers | an `another_star` row |
| `coincidentErrata` | the companions WDS lists at one place | a `one-star` row, both entries: the verdict does not say which one WDS should drop |
| `faultErrata` | every override, disposition and mixed corrections file | each cell its `fault` names |

Some Tycho-2 HD rows name no error: `simbad`, since one catalogue disagreeing with
another does not say which is wrong, `hd_combined_light` and `hd_extension`, where
the number is the pair's and which entry carries it is our convention, and a row
that adds a number IV/25 leaves out.

A Flamsteed number refused as `outranked` is a choice between two names in use
(the IAU list's 36 Oph C is 30 Sco), and one past his count is another
catalogue's numbering: neither is a misprint.

A new file is one line in `FEEDS`, or an entry with its reason in the coverage
test's `EXEMPT`. The test takes every table no pipeline step writes, whatever it
is called, and a step's own output whose name says it refuses or overrules.

## The check against the catalogue

A feed reads what the catalogue prints, before our corrections, through
`sourceText`. Four checks notice an upstream fix:

- **the corrections' own loaders** fail once the corrected cell reads anything
  but `printed` ([Cell corrections](/scripts/util/tsv/README.md#cell-corrections)).
  A Tycho-2 HD exchange is the exception: its loader passes a pair the catalogue
  has put right, and `crossed-hd-pure.test.ts` fails the row that then corrects
  nothing;
- **`heldCells`** looks up every erratum on an HD number in IV/25, SIMBAD or
  I/239, a magnitude in I/239, a run of photographic magnitudes in III/135A or a period in ORB6, and `buildRegister` fails one no longer printed;
- **`refresh:simbad-wds-xids`** fails an override whose object SIMBAD's own ids
  now reach;
- **`build:binaries`** fails a `one-star` row once WDS drops either entry or parts
  them ([The merge](/scripts/binaries/load/coincident/README.md#the-merge)).

The rest have no cell to compare: a V/70A position or parallax, a SIMBAD
component letter, AT-HYG's TYC and a WDS pair rejected as optical. Those close by hand.

## Drafting a report

`pnpm run errata:report <recipient>` prints one draft to the terminal from the
recipient's `verified` and `approved` errata not yet sent. It sends nothing and
writes nothing. A passage is the cell, its readings and `verified_note`; our own
`evidence` is printed under it, marked not for sending. Once the owner has approved it and sent it, each erratum's row in
`reports.tsv` takes `approved`, `sent` and its passage as sent.
