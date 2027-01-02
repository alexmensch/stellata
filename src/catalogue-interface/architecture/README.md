# Catalogue store — architecture

Design gate for the catalogue store. The catalogue build ends in one
store holding every object with a Stellata ID (SID), and each consumer
builds its own artefacts from that store through one published, versioned
interface. Every module named here is built inside this structure; building
changes details, not the structure.

## What the store is for

1. **Queries.** Questions about the build's output are answered by key, not
   by scanning files. Build time is traded for query speed.
2. **A failure lands on one side of a contract.** The catalogue is verified
   on its own output, in catalogue terms. Each consumer tests its own
   ingestion. Neither is checked through the other's presentation.
3. **Consumers own their formats.** `catalog.bin`, `binaries.bin`,
   `search-index.json` and the clouds and Local Group JSON are among the
   viewer's wire formats. A change to one reaches the catalogue only when the data
   changes.

The viewer is the consumer, with the bakes that need catalogue data
([A bake reads its own projection](#a-bake-reads-its-own-projection)). SID pages, the public release and pinned
distribution are [extension points](#extension-points).

## Modules

| Module | Owns | Imports, once the old path is deleted |
| --- | --- | --- |
| **catalogue** | the generators of every SID-bearing kind, the SID registry, lineage, the store writer and assembly step, the inspect and diff command-line tool, expectation tests, committed ledgers and count snapshots | itself, catalogue-interface, astro-core |
| **catalogue-interface** | the published-table declarations; the table definitions, TypeScript row types and canonical dump generated from them; the version; the typed reader | nothing |
| **astro-core** | shared physics and primitives | itself |
| **viewer** | its exporters, the wire layouts, the display-name composer, the float32 packing check, ingestion tests, and the browser app | itself, catalogue-interface, astro-core |
| **bakers** | the offline bakes that write assets which are not objects: the dust grid, textures, surface meshes | itself, catalogue-interface, astro-core |
| **build tooling** | the step table and runner, artefact emission, stamps and source declarations (`scripts/pipeline/`, `scripts/util/`) | itself, astro-core |

Every step is written with the build tooling, so the catalogue, the viewer's
exporters and the bakers all import it; it imports none of them.

The boundary test's table is the authority for what a tree may import
([Pipeline-viewer boundary](/tests/README.md#pipeline-viewer-boundary)); the
column above is the state it reaches. While the old output path exists, the
catalogue, the viewer and the build tooling also import
`/src/catalog-format/`, and that table carries the allowance until the
deletion removes it.

Which module each `scripts/`, `data/` and `/src/catalog-format/` folder
belongs to is one destination table, beside the published schema's column
inventory ([Destinations](../schema/README.md#destinations)).

astro-core never depends on the catalogue: a module generated from a built
catalogue belongs to whichever side measured it.

The catalogue's scope is every SID-bearing object: stars and their
components, clouds, Local Group objects, Sol-system objects and boundary
shells. A kind's generator belongs to the catalogue.

### A bake reads its own projection

A bake that needs catalogue data reads a file written for it by an exporter
of its own, which reads the published store through the reader. No bake
reads a viewer artefact or a generator's side file, so a change to the
viewer's wire format never reaches a bake. A bake generates nothing in the
catalogue.

### The interface has two entries

- **Declarations** — the table declarations, the generated row types, the
  version, the `kind` and `state` unions, and the published store's file
  name. Browser-safe: it opens no
  file. The viewer's browser code imports only this.
- **Reader** — opens a published store or a part. Node-only. The viewer's exporters and the
  catalogue's own tools import it.

The reader is one access layer bound to a set of table declarations. Bound
to the interface's own, it is the only way into a published store; the
catalogue binds the same layer to its lineage declarations to read a part.
On open it checks the interface version and refuses a mismatch, and it
exposes the content hash recorded in `meta` as the store's identity. It is
shaped by the viewer's questions: one object by SID or by any identifier,
with its identifiers and relations, and a scan per kind for an exporter.

### Folders

Each module's new code sits in one folder per future workspace package,
inside the roots the repo-meta tests already scan:

```
src/catalogue-interface/    catalogue-interface
scripts/catalogue-store/    catalogue: store writer, build:store assembly,
                            command-line tool, expectation tests
scripts/viewer-export/      viewer: exporters, packing check, ingestion tests
```

Each becomes a tree of its own in `/scripts/util/source-trees.ts`, with its
row in the boundary test's table ([Pipeline-viewer boundary](/tests/README.md#pipeline-viewer-boundary)),
in the change that lands its first file, so the import rules above are
checked by a test from that file on. The build tooling is carved out of
`scripts/` as a tree in the change that lands the first exporter, which is
the first module that may import the tooling and not the generators. The
viewer's exporters never import the catalogue's code, and the catalogue
never imports an exporter.

The generators stay where they are (`scripts/catalog/`, `scripts/binaries/`,
`scripts/sid/`, `scripts/clouds/`, `scripts/local-group/`), and each step
among them that declares a part calls the store writer. The wire layouts and codecs under `/src/catalog-format/` are
the viewer's: an exporter imports them, and no second encoder exists.

## Artefacts

**Build-store parts.** One per step that finalises objects or writes
lineage — the step-table entries that declare a part — written by that step
alone through the store writer: the step's finalised objects, their identity rows
and its lineage. A part holds everything the step decided, including source
rows that never received a SID.

**The published store.** Written by one assembly step, `build:store`, from
the parts and the SID registry partitions under `data/sid/` — the registry
is what carries an object no generator emits any more. It lands under
`build/`, never `public/`. A consumer's exporter step takes its path as an
input, so the step table orders exporters after assembly from the declared
files.

### What the format provides

The on-disk format is chosen by measurement on a real build: SQLite, with
the layout and measurements in [../format/](../format/README.md). The
format provides:

- lookup by SID and by identifier without a scan;
- tables created from the interface's declarations, with no hand-written
  definition beside them;
- a diff of one store against a baseline store;
- one file per store, written to a temporary name and renamed into place, so
  a store is absent or complete;
- the same bytes from the same inputs on one toolchain, so a step's stamp
  hashes bytes.

The content hash in `meta` is the hash of the **canonical dump**: the rows
of every table the declarations name but `meta`, sorted by primary key, as
typed text. A table the format keeps for itself (SQLite's `sqlite_schema`
and `sqlite_stat*`) is not declared, so it is not dumped. It names the data, so it
is the same under any library version and any physical layout, and it is
what a consumer shows as the catalogue it was built from and what a
distribution is keyed on.

Each check on a store has one owner, and opening it is none of them:

| Check | Owner |
| --- | --- |
| the recorded hash is the hash of the rows | assembly, its only writer; a test recomputes it from a built store, and the command-line tool's `verify` recomputes it on demand |
| the file is the one assembly wrote | the step stamp, which hashes its bytes; a changed store is stale and rebuilt |
| an exporter read the store its outputs came from | the same stamp, as the exporter's input |
| a store from outside the build is the one asked for | whatever brings it in verifies it once, there |

## Published schema

| Table | Holds |
| --- | --- |
| `objects` | `sid`, `kind`, `state`, `successor_sid` |
| `identifiers` | every designation of every object, with its namespace |
| detail tables | each kind's fields; a table's declaration names the kinds it holds |
| `relations` | one pair model for every relation between two objects |
| `meta` | interface version, content hash |

Rules:

- **Every object with a SID, in every state**: shipped, parked, merged (with
  its successor) and retired. A source row that never received a SID is in
  its build-store part only.
- **Every value the generator finalises for an object is published, with its
  source tag**, whether or not the viewer reads it.
- **An `objects` row is a union on `state`**: only a merged object carries
  a successor, in the generated row type and in the table's own constraint.
- **A shipped object has exactly one detail row**, in the table its kind
  names.
- **NULL, never a placeholder value.** A sentinel, a flag bit or a
  quantised stand-in is wire, and exists only in an exporter.
- **`kind` is the SID registry's kind**, declared once in the interface;
  the registry imports the list.
- **`kind` and `state` are tagged unions with an unknown variant**, so a
  reader built before a kind was added still opens a store that has it.
- **A derived value names its vantage and its epoch.** A value as seen from
  Sol at the reference epoch says so in its column; a value the viewer
  recomputes per frame is stored vantage-free.
- **Adding a kind** is the SID recipe, a detail-table declaration among its
  steps,
  ([Adding a future object type](/docs/sid.md#10-adding-a-future-object-type--the-recipe))
  plus one generator module.

The interface's version is `major.minor`. It moves when the declared
schema's hash moves, and a test fails the build otherwise. A new column or a
new kind is a minor version; a removal or a retype is a major one. The major
is 0 while the viewer still builds from the old output path, where any
change moves the minor, and 1.0 is the schema the switchover ships. The
reader refuses a store of another major, or of a minor below its own;
under major 0 it opens its own exact version only.

## One owner per fact

| Fact | Owner | Everything else |
| --- | --- | --- |
| a published table's columns | its declaration in the interface | table definitions, row types and the dump are generated |
| a build-store lineage table | the stage's reason codes and their runtime parameter declarations | generated; a parameter's TypeScript type is derived from its declaration |
| the interface version | the interface | forced by the schema-hash test |
| the list of kinds | the interface's declarations entry | the SID registry imports it; a detail table names the kinds it holds |
| the published store's file name | the interface's declarations entry | `build:store` and every exporter declare the file from it, which is what orders them; the step table's outputs rule admits the interface tree |
| a part's file name | the catalogue | read by assembly alone |
| which designations an object carries, their structure and source | the catalogue | the viewer composes a label from them |
| which designation displays, which of several approved names, HD or HR numbers is preferred, and the order a list reads in | the viewer's composer | never stored |
| which relations exist between objects | the catalogue's resolved pairs | an exporter packs what it reads |
| the order SIDs are minted in | a key the catalogue owns | independent of any draw order |
| record order, chunking, quantisation, flag bits | the viewer's exporter | never read by a generator as a fact |
| a module's allowed imports | `source-trees.ts` and the boundary test | |

## How each side is verified

- **The catalogue, on its own output.** The command-line tool answers by SID
  or any stored identifier: the object, its kind and state, identifiers,
  relations and the lineage decisions behind it, with build-store-only rows
  on request and machine-readable output. Expectation tests read the
  published store through the reader and are keyed on identifiers, never on a display label.
- **The viewer, on its ingestion.** Tests over the exporters assert what
  the viewer shows and packs: the composed label, the packed position, the
  wire bytes.

A check of a displayed name is the viewer's; a check of which identifiers an
object carries is the catalogue's.

## Boundary stages

Three stages sit on the line between the catalogue and the viewer, and each
splits along it:

- **Runtime pairs.** Which relations exist, which is the parent, and which
  duplicate is dropped are catalogue judgements with lineage. The
  `binaries.bin` exporter decides nothing about relations.
- **Naming.** The catalogue owns which designations an object has, how each
  is structured and what stated it, and its lineage stops there. Choosing,
  ordering and composing what is displayed is the viewer's, as is the search
  corpus. The composer's call leaves the generator after the switch and
  directly before the old path is deleted
  ([The catalogue boundary](/docs/star-naming.md#10-the-catalogue-boundary)).
- **Overlap.** The catalogue's gate measures at stored precision, where a
  hit means one object counted twice or a wrong distance or radius. The
  viewer's packing check measures the float32 positions it ships, where a hit
  means two objects the store keeps apart collapsed in packing.

## The shadow build

The store is built beside the output path that ships, and replaces it in
one step:

1. The new folders above hold every new component. The generators are not
   duplicated; they gain a call into the store writer.
2. A comparison builds every new-path artefact into its own directory and
   compares it byte for byte with the old path's, in CI on every pull
   request. Its roster is the step table's declared outputs of the old
   path, so an artefact with no exporter yet is reported as pending, never
   skipped, and the pending set is pinned: a new old-path output fails the
   comparison until it has an exporter. The same holds for count snapshots, ledger views and the
   run-to-run diff.
3. With every artefact matching, one change points the viewer's build at
   the exporters. Its revert restores the old path until the composer leaves
   the generator, directly before step 4; from then on both are reverted.
4. The old path is deleted, the surviving wire layouts move into the
   viewer, and the boundary test holds the viewer to the interface and
   astro-core alone.

Behaviour changes follow the switch, on the new path only.

### While both paths exist

A change to the old path is made twice, so pipeline work landing before the
switch keeps to four rules:

- A new lineage stage or code declares its parameters at runtime.
- A judgement about which relations exist goes in the catalogue's
  [relation decision](/scripts/catalog/companions/relations/README.md), never in
  the `binaries.bin` writer.
- A new record field is a domain value with an explicit absent state. No
  generator reads a wire flag or a placeholder as a fact.
- No new emitter, public artefact or `build/` hand-off file is added to the
  old path.

`scripts/catalog/lineage/reason-codes/reason-codes.test.ts` enforces the
first: a code its merge-base list does not hold fails unless it declares its
params. The writer's input type holds the second: it is handed the relations
alone, never the pairs they were chosen from. The comparison's pinned roster
enforces the last. The third is a convention until the domain-record cleanup
(stellata-hhaw.62.8) replaces it with a type.

## Extension points

The reader as the only entry, `meta` carrying version and hash, and a
content hash that names the data keep three additions cheap:

- **SID pages** publish the decisions, codes and sources tables, and the
  page build reads a projection of the store; the Worker opens no store.
- **The public release** is a projection of the published store into the
  release repository.
- **Pinned distribution** keys preview and main stores by content hash; only
  the source of the viewer's store path changes.

## Design pass

- **Where each fact is decided** — [One owner per fact](#one-owner-per-fact).
  Nothing is kept in step by a test where it can be generated.
- **Wrong states the types exclude** — an absent value is NULL, never a
  legal-looking number; `kind` and `state` carry an unknown variant a
  consumer must match; a successor exists on a merged object and on no
  other; a store is absent or complete; the reader throws on a
  version mismatch and never returns a partial view; an artefact
  with no exporter is `pending` in the comparison, a state of its own.
- **When it is true** — a part exists once its step exits; assembly runs
  after every part and the registry; an exporter runs after assembly. The
  step table derives all three from declared files, and the reader checks
  what it opened.
- **What each module hides** — the interface hides the format and physical
  layout behind the reader; the catalogue hides its sources, cascades and
  lineage behind the published tables; an exporter hides record order,
  packing and chunking behind its artefact.
- **Why each module changes** — the catalogue for data and science, the
  interface for the shape of published data, the viewer for rendering and
  wire needs, astro-core for physics, a baker for its asset.
- **What varies today** — the registry's kinds justify per-kind detail tables; the
  comparison's roster of exported artefacts justifies one reader; several part-writing steps justify
  parts with one writer each. The viewer's exporters and the bakes' projections read through one reader.
- **Copies** — one diff, which the command-line tool calls; one pair
  resolution; one display-name composer; one encoder per wire format.
- **Enforcement** — generated types and exhaustive unions by the compiler;
  the import boundary, the version, determinism and the shadow comparison by
  tests. Three rules rest on convention until their types land
  ([While both paths exist](#while-both-paths-exist)).
