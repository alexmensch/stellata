# Source — declared data inputs

Every file under `data/` a TypeScript pipeline step reads is declared once,
as a module-level constant: an external table or file through `defineSource`,
a file this repo writes through its `defineArtifact` codec (`../tsv/`), or a
JSON file it writes whose records lineage cites through `defineJsonArtifact`
([A JSON artifact](#a-json-artifact)). The
constant is the only way a step opens the file, and the set a step's import
closure reaches is that step's data input set — derived, never listed
([The step table](../../pipeline/step-table/README.md#the-step-table--stepsts)).

## Files in this area

```
scripts/util/sources/
  source.ts            defineSource, readArtifact / streamArtifact,
                       readSnapshot / committedSnapshot, and
                       openDeclared — the one presence check and the one
                       place a declared file is opened. Vite's native
                       config loader reaches it (vite.env.ts →
                       ../../site/), so its value imports name their
                       `.ts` extension.
  declared-inputs.ts   declaredInputs(closure) — the sources, artifacts and
                       snapshots an import closure reaches, by importing its declaring
                       modules, each classified read / written / both /
                       unused; isRead, the step's data inputs among them;
                       declaredFiles, their repo-relative files. It may
                       import any module its name matches, an entry
                       script included: every package-script and step
                       entry only exports main and runs through the one
                       launcher, so importing it runs nothing
                       (../README.md, emit-artifacts.ts entry).
  row-ref-pure.ts      SourceRowRef, RowKey and its cardinality — a
    (+ test)           cited source row, or a key's group of rows
                       (#sourcerowref).
  json-artifact-pure.ts  defineJsonArtifact (#a-json-artifact).
    (+ test)
  snapshot-pure.ts     defineSnapshot (#a-snapshot).
```

## Declaring a source

`defineSource({file, hint, parse, members?, rowKey?})`:

- `file` is repo-relative; `hint` is the target that rebuilds or re-pulls it,
  and every failure names it. The `input` a parse receives carries both, so a
  parser takes `input` as its `{file, hint}` and a `TableSpec` spreads it
  rather than restating them.
- `parse(input, ...args)` is any parse over the file — `input.text()`,
  `input.bytes()`, or `input.lines(onLine)` for a table too large to hold as
  one string ([Streaming a committed table](../../catalog/parse/README.md#streaming-a-committed-table)).
  Extra arguments (a keep-set) pass through `read(...args)`.
- `members` lists further files the parse opens, each a `{file, hint}` of its
  own, checked and derived like the declared file. A fixed list (Tycho-2's
  supplement, the cross index's and WGSN faints' curated corrections) is
  listed without opening anything. A function of the declared file's content
  (the dust grid's chunks, named by its manifest) opens that file just to list, so only a file outside LFS may use it: the
  bare CI test job derives input sets over LFS pointer stubs. `read` opens
  every member and hands them to the parse as `input.members` (in declared
  order) and `input.member(file)`, which refuses a file the list did not
  name. A member that is a declared source of its own (each corrections file) is
  read through its `.read()`, which makes its own presence check; it is listed so
  `files()` names it. No parse opens a file itself, so one it reads cannot escape the
  presence check or the input set. `tests/source-declarations.test.ts` fails
  on an `openDeclared` call outside `source.ts`.

**A folder source** (`defineFolder({dir, hint, include, subDirs?, parse})`)
is a folder whose present files are the input: the SID bridges and the six
mirrors' data folders. Its presence check is that the folder exists; its
members are the listing (`include` over `dir` and each `subDirs` folder),
each presence-checked, and `files()` is that listing alone — no README or
other anchor file joins the input set, and a file added to the folder
changes it. `takesIn(file)` is the same rule asked of one path, present or
deleted.

`source.read(...)` and `readArtifact(artifact)` / `artifactRows(artifact)`
(a generator) / `streamArtifact(artifact, onRecord)` are the reads;
`sourceText(source)` is a source's own file as written, for a reader that
needs what the catalogue prints before its corrections, or a column the parse
drops; `artifactText(artifact)` is an artifact's, for a reader that hashes its
lines (the SID ledger's head).

`isReadable(declared)` is the presence predicate itself (present and not an
LFS pointer): the one `openDeclared` checks, and the one a suite that may
meet an unpulled declaration gates its `skipIf` on.

**Every source is required.** A missing file and an unsmudged LFS pointer are
one failure — the content is not on disk — and `read` throws naming the file,
`git lfs pull` and the hint, before any parse runs. No read substitutes an
empty table: a missing input surfaces at the read, not as a count drift
afterwards.

**Listing never throws.** `files()` answers `listed` (the declared file and
its members) or `unlistable` (the file or folder that would name the members
is not on disk). `listingFiles` turns either into what a content hash keys:
an unlistable source counts as its declared file, which hashes as absent, so
its arrival is a change like any other — a stamp over many steps marks the one
step stale instead of failing to compute. The throw stays at `read`. `filesOf` lists
the files any declaration stands for, a source's members included.

## A JSON artifact

`defineJsonArtifact({file, hint, rowKey})` declares a JSON file a step writes
whose records lineage cites: `clouds.json` (`clouds:<slug>`,
`../../clouds/clouds-json.ts`) and `local-group.json` (`local-group:<slug>`,
`../../local-group/local-group-json.ts`). Its `serialize` is the one encoding
of the file — compact, one final newline — so the writer emits through it and
the step's closure classifies it `written`. The row key is required: a JSON
file nothing cites needs no declaration.

## A snapshot

`defineSnapshot<T>({file, script})` (`snapshot-pure.ts`) declares a committed
`*-expected.json` a step checks its output against: `file` is the snapshot,
`script` the step whose `--update-snapshots` run rewrites it. The step passes
it to `snapshotCheck` / `countSnapshotCheck` (`../snapshot-check.ts`), so it
is an input of exactly the steps whose closure names it. `readSnapshot` (null
when absent) and `committedSnapshot` (throws when absent), in `source.ts`, are
the one place a step opens a snapshot (`../../doc-figures/` reads every
`*-expected.json` by glob, and `../../perf/perf-section-guard.sh` the
catalogue's, neither a step). Each lives in a `*-expected-json.ts` leaf
beside its file (`SNAPSHOT_MODULE_SUFFIX`; `tests/source-declarations.test.ts`
holds every `defineSnapshot` call to it), imported only by code that reads it:
its step's check (`build:clouds` and `build:local-group` hand theirs to
`siblingLineage`), and for build:catalog's, `committedBuildCounts` and
`../../site/site-metrics.ts`. Its `use` is `read` wherever the closure's
other modules name the constant: the leaf exports nothing else, so naming it
is the only reason to import it. A snapshot only a test reads
(`/tests/integration/milkyway-sightlines-expected.json`) is no
step's input and needs no declaration.

## Reached means read

A declaration lives only in a module named `*-source.ts`, `*-tsv.ts` or
`*-json.ts` (a snapshot's `*-expected-json.ts` among them), and
that module is imported only by code that reads (or, for an artifact, writes)
the file through it. Import reachability then equals reading, which is what
lets a step's data inputs be derived from its closure.
`tests/source-declarations.test.ts` holds every TypeScript step on the table
to it, and the report and on-demand writers of the step table's
`NON_STEP_WRITERS` (`closureReadingWriters`), over the closure of every
`tsx` entry a chained script runs; a draft writer reads the files its command
line names, and audits and validators are not steps. A writer whose commands
`scriptParts` cannot classify fails the test. `declaredInputs(closure)` classifies each reached
declaration by the calls in the closure's other modules: `read` (a source's
`.read(` or `sourceText(`, an artifact read, a snapshot named), `written` (an artifact's `serialize` /
`encodeLine`), `both`, or `unused`. A step's data inputs are the `read` and
`both` ones (`isRead`), so a step never depends on its own output and an
artifact it reads and rewrites stays an input; the test fails any step with
an `unused` one. An exported record whose values are all declarations
(the SID registry's `LEDGERS` and `EVENTS`, one artifact per partition) is a
**declaration map**: each entry is reported as `NAME.key`, and a read through
the record (`readArtifact(LEDGERS[partition])`) reads every entry, since its
step readers walk every partition. `scripts/sid/registry-step-inputs.test.ts`
pins that each allocating step keys all six registry files. Across `scripts/`, `src/`, `tests/` and the `vite*.ts`
configs — test code included — it also fails on a `data/` path literal
outside a declaring or `*-outputs.ts` module: a test names a data file through
its declaration (`X.file`, `isReadable(X)`, `X.read()`). The test's named
`DATA_PATH_SPELLERS` are the exceptions: the two input-set pins, which check a
derivation from outside the declarations;
`/src/catalog-format/pipeline-outputs/data-files.ts`, the names the step
table declares, which each codec takes its `file` from; and the scanners of
the repo's top-level folders and paper store. `data-files.ts` is the one
production module among them, and the test pins that, so a production module
takes a `data/` name from it or from a declaration. A pure parser's test labels its fixtures
`fixture/…`, never a real path.

A helper that a non-reader needs does not live beside a declaration: it moves
to a module of its own, or the closure of every caller reaches the file.

## SourceRowRef

`{ source, row }`: a row of a declared source or artifact, by that source's
typed row key — never a path string
([SourceRowRef](../../catalog/lineage/README.md#sourcerowref)). A declaration
carries a `rowKey` (`{id, cardinality, text}`) only once something cites its rows; its
type then holds a required `rowKey` (`RowKeyOf<K, C>`), and a keyless one holds
`undefined`, so `sourceRowRef` is a compile error on a keyless declaration
or a wrongly typed row.

**Cardinality.** A key is `'one'` when it names one row of the file, `'group'`
when the file prints several rows under it. Only a `'one'` key is cited with
`sourceRowRef(source, row)`. A `'group'` key is cited with
`groupRowRef(source, key, lines)`, `lines` the group's file lines, never
empty; parsers build these with `groupRowRefs` (one per key) or
`withGroupOrigins` (each row stamped with its key's group as `origin`), so a
citation always carries the whole group. Each call is a compile error on a
key of the other cardinality, so a group can't be cited as a row it happens
to hold. The text form is `<id>:<key>` either way. Group keys: WDS, ORB6, the
MSC orbits and Gaia NSS. Every declaration also carries a type-only brand
(`Declaration`) that no object literal can, so a hand-written
`{file, rowKey}` stand-in does not compile either
(`row-ref-pure.test.ts`). Keyed today: `multiples.tsv` (`multiples:<system_id>/<comp>`), the magnitude pull
(`gaia-dr3:<source_id>`), the tables a primaries record is
founded on ([The origin key](../../catalog/lineage/identity/README.md#the-origin-key))
— Tycho-2 (`i259:<tyc>`), I/239 (`i239:<hip>`), CNS5
(`cns5:<cns5 id>`) and V/70A (`v70a:<number+comp>`) — the tables classic-ID lineage keys a designation on,
IV/25 (`iv25:<tyc>`), V/50 (`v50:<hr>`), IV/27A (`iv27a:<hd>`) and Gaia's HIP cross-match
(`gaia-dr3-hip:<hip>`), the HIP–CCDM cross-reference multiplicity cites
(`i239-ccdm:<hip>`), and the tables placement cites: the Gaia DR3
astrometry catalogue (`gaia-dr3-astrometry:<source_id>`) and NSS two-body
table (`gaia-dr3-nss:<source_id>`), HIP2 (`i311:<hip>`), SIMBAD's values pull
(`simbad:<simbad_oid>`) and Bailer-Jones 2021 (`i352:<source_id>`), and the
rows a binaries pair is founded on: the WDS summary
(`wds:<wds_id>/<discoverer>/<components>`), ORB6 (`orb6:`, the same form) and
the MSC orbits (`msc-orbits:<wds_id>/<syst>`). A parser of a keyed table takes
the declaration itself as its `from` and stamps each row with its
`SourceRowRef`; the declaration passes itself in, with the parse's return type
stated so the self-reference type-checks.
