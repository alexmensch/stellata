# The runtime artifact — binaries.bin

`build:binaries-runtime`, the third build step
([Pipeline at a glance](../README.md#pipeline-at-a-glance)): `multiples.tsv`
and the catalogue's pair ends, written as the `public/binaries.bin` the viewer
animates.

## Files in this area

```
scripts/binaries/runtime/
  build-runtime-binaries.ts        build:binaries-runtime: multiples.tsv +
                                  the catalogue's pair ends →
                                  public/binaries.bin and the runtime-pairs
                                  lineage stage through emitArtifacts,
                                  after its pair-count snapshot check
                                  (#runtime-side-artifact).
  runtime-binaries-pure.ts        The writer itself: planRecords — over
    (+ test)                      each pair's resolved ends, each pair's
                                  fate (emitted, or dropped unaddressable
                                  or as a duplicate relation), flags
                                  set — whose records the format's
                                  encodeBinaries writes.
  runtime-pairs-lineage-pure.ts   RUNTIME_PAIRS_CODES and
    (+ test)                      runtimePairsLineageLines: each pair's
                                  fate as the runtime-pairs lineage stage,
                                  and its invariant
                                  (#runtime-pairs-lineage).
  runtime-binaries-outputs.ts     RUNTIME_BINARIES_OUTPUTS, its declaration.
  golden/                         binaries.bin golden test: the writer on a
                                  committed non-LFS fixture, byte for byte.
                                  Own README.
  build-runtime-binaries-expected.json
                                  The count snapshot (pair flags and fates),
                                  refreshed with --update-snapshots: one
                                  stage, `encode`, beside the runtime-pairs
                                  stage's folded codes; and its declaration,
                                  build-runtime-binaries-expected-json.ts
                                  (../../util/sources/README.md#a-snapshot).
```

The pair model it writes from, `../pairs-pure.ts`, is the parent's: the
catalogue's pair resolution reads it too.

## Runtime side artifact

`build-runtime-binaries.ts` reads multiples.tsv + `build/catalog-pair-ends.json`
— each pair's two ends as catalogue records, already resolved by the
catalogue build ([The parent re-home](../../catalog/companions/record-index/README.md#the-parent-re-home),
[The sidecar and how a component resolves](../../catalog/companions/record-index/README.md#the-sidecar-and-how-a-component-resolves))
— and emits `public/binaries.bin`: one
fixed-size record per physical pair carrying Kepler elements + sep/PA
+ a hierarchical parent-relation index, in the layout
`/src/catalog-format/binaries/` owns. It resolves nothing itself, so a
pair the file does not carry throws, and it refuses to emit when the
file's `multiplesSha1` is not the `multiples.tsv` it reads (a catalogue
built from another copy). The file's `eclipsing` pairs become `FLAG_ECLIPSES`
([Which companion eclipses](../../catalog/companions/eclipsing-pair/README.md)),
and one with no record of its own stops the build. `pnpm run build:binaries-runtime`; loaded by
`src/client/binaries/binaries-loader.ts`.

## Shared slots and duplicate relations

An inner pair's primary
must resolve to its parent component's catalog slot — the shared-slot
invariant the runtime walk + focal-frame ride depend on (see
[Hierarchical walk](/src/client/binaries/README.md#hierarchical-walk)). When a sibling
shares its identifier with the system primary (Castor A & B blend to one
Gaia source; A & B of 02398-4254 share a HIP Gaia later split), the inner
pair's own id-first resolve lands on the wrong sibling. Two coupled
corrections: `assignParentRelations` (`../pairs-pure.ts`)
picks the *bound* parent (has-orbit, then tightest sep) over a
coincidental element-less wide pair, and the pair resolution re-homes
each inner pair's primary onto that parent's member slot
([The parent re-home](../../catalog/companions/record-index/README.md#the-parent-re-home)).
`companion-promotion.ts`'s post-pass makes the baked catalog placement
agree (see [Companion promotion](/scripts/catalog/companions/README.md#companion-promotion)).

A blended primary the synth re-home can't reach (its component was dropped
by promotion, or it's a compound / secondary-side collapse) still resolves
onto the anchor, producing a duplicate `(primary, secondary)`. `planRecords`
emits one record per relation, and when duplicates collide it keeps the
orbit-bearing member (`hasRenderableOrbit`; ties keep first in walk order) so the
system's live motion survives the dedup rather than an element-less wide
pair winning by walk position. Each drop is classified
(`sameRelationAlias`): when on each side the two pairs' canonical comp
tokens are equal, hierarchy-related, or compound-contained, the two rows
name the SAME physical link at different granularity (18025+4414 `AB` vs
`Aa,B`) — a correct, permanent dedup counted
`runtime-pairs.dropped.same-relation-alias`. Disjoint letters on either side mean
two DISTINCT stars collapsed onto one record — each a missing minted slot.
Those rows are `runtime-pairs.dropped.duplicate-relation`, and the stage's
invariant allows only the row it names: 07096+3828's
`A,BD`, whose `BD` shares one Gaia source with `BC` and `B` — two compounds
overlapping on a letter, which the token test cannot call one link
(stellata-hooj.17.9.6 classifies them by evidence)
([Runtime-pairs lineage](#runtime-pairs-lineage)).

## Runtime-pairs lineage

`build:binaries-runtime` writes every `multiples.tsv` pair's fate in
`binaries.bin` as the `runtime-pairs` lineage stage, the last in
`LINEAGE_STAGES` before the sibling builds
([Record lineage](/scripts/catalog/lineage/README.md#the-runtime-pairs-stage)), from
`runtime-pairs-lineage-pure.ts`. A row is keyed on the pair's secondary row
(`multiples:<system_id>/<comp>`, the key a promoted companion's own rows
carry), so trace joins it to promotion and component-binding on the key.

| Code | Written for |
| --- | --- |
| `runtime-pairs.emitted` | a pair `binaries.bin` carries |
| `runtime-pairs.dropped.primary-unresolved` / `.secondary-unresolved` | a pair with an end the catalogue holds no record for |
| `runtime-pairs.dropped.degenerate-idx` | a pair whose two ends are one record |
| `runtime-pairs.dropped.same-relation-alias` / `.duplicate-relation` | a pair whose relation another pair won ([Shared slots and duplicate relations](#shared-slots-and-duplicate-relations)); its evidence is the kept pair's row |

Every code is an outcome with no removal effect, and the stage writes no
identity rows. Its counts are the snapshot's `runtime-pairs` stage, beside
`encode`'s pair flags. `RUNTIME_PAIRS_INVARIANTS` allows a
`dropped.duplicate-relation` row only for the row it names
([Invariants](/scripts/catalog/lineage/invariants/README.md)): another fails the build
by key, and a fix that clears one fails until it is struck off the list.

`RUNTIME_PAIRS_LINEAGE_BUDGET` pins 175 kB and 1 s: 22,779 rows came to
153,825 bytes gzipped in 99 ms, not diffing against a baseline (2026-11-30).
