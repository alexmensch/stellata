# The runtime artifact — binaries.bin

`build:binaries-runtime`, the third build step
([Pipeline at a glance](../README.md#pipeline-at-a-glance)): `multiples.tsv`'s
orbits and the catalogue's relations, written as the `public/binaries.bin` the viewer
animates.

## Files in this area

```
scripts/binaries/runtime/
  build-runtime-binaries.ts        build:binaries-runtime: multiples.tsv +
                                  the catalogue's relations →
                                  public/binaries.bin through emitArtifacts,
                                  after its pair-flag snapshot check
                                  (#runtime-side-artifact).
  runtime-binaries-pure.ts        The writer itself: encodeRuntimeBinaries,
    (+ test)                      one record per relation, its flags set off
                                  the pair's elements, in the format's
                                  encodeBinaries; multiplesHandshake.
  runtime-binaries-outputs.ts     RUNTIME_BINARIES_OUTPUTS, its declaration.
  golden/                         binaries.bin golden test: the writer on a
                                  committed non-LFS fixture, byte for byte.
                                  Own README.
  build-runtime-binaries-expected.json
                                  The count snapshot (pair flags), refreshed
                                  with --update-snapshots: one stage,
                                  `encode`; and its declaration,
                                  build-runtime-binaries-expected-json.ts
                                  (../../util/sources/README.md#a-snapshot).
```

## Runtime side artifact

`build-runtime-binaries.ts` reads multiples.tsv + `build/catalog-pair-ends.json`
— the relations the catalogue decided, each with its two ends as records and
the relation it nests inside ([Pair relations](../../catalog/companions/relations/README.md),
[The sidecar and how a component resolves](../../catalog/companions/record-index/README.md#the-sidecar-and-how-a-component-resolves))
— and emits `public/binaries.bin`: one
fixed-size record per relation, in the file's order, carrying Kepler elements + sep/PA
+ a hierarchical parent-relation index, in the layout
`/src/catalog-format/binaries/` owns. It decides
nothing about which pairs exist, and it refuses to emit when the
file's `multiplesSha1` is not the `multiples.tsv` it reads (a catalogue
built from another copy). The file's `eclipsing` pairs become `FLAG_ECLIPSES`
([Which companion eclipses](../../catalog/companions/eclipsing-pair/README.md)).
`pnpm run build:binaries-runtime`; loaded by
`src/client/binaries/binaries-loader.ts`.
