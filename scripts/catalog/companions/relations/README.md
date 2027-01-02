# Pair relations

Which `multiples.tsv` pairs are relations between two catalogue records, which
relation each nests inside, and what became of every other pair. The catalogue
decides it once, over the resolved pairs
([Post-sort record addressing](../record-index/README.md)); the `binaries.bin`
writer packs the answer ([Runtime side artifact](/scripts/binaries/runtime/README.md#runtime-side-artifact)).

## Files in this area

```
scripts/catalog/companions/relations/
  relations-pure.ts (+ test)      decideRelations: the relations, outer
                                  before inner, and each pair's PairFate.
                                  sameRelationAlias: one link named twice,
                                  or two stars collapsed onto one record.
  runtime-pairs-lineage-pure.ts   RUNTIME_PAIRS_CODES and
    (+ test)                      runtimePairsLineageLines: each pair's
                                  fate as the runtime-pairs lineage stage,
                                  and its invariant
                                  (#runtime-pairs-lineage).
```

`../../stages/sorted-stage.ts` runs both, and `catalog-pair-ends.json`'s
`relations` section carries the relations
([The sidecar](../record-index/README.md#the-sidecar-and-how-a-component-resolves)).
Their order is the order `binaries.bin` is written in, and decides which of two
equal duplicates is kept. A relation whose outer pair was dropped has no parent.

## Shared slots and duplicate relations

An inner pair's primary
must resolve to its parent component's catalog slot — the shared-slot
invariant the runtime walk + focal-frame ride depend on (see
[Hierarchical walk](/src/client/binaries/README.md#hierarchical-walk)). When a sibling
shares its identifier with the system primary (Castor A & B blend to one
Gaia source; A & B of 02398-4254 share a HIP Gaia later split), the inner
pair's own id-first resolve lands on the wrong sibling. Two coupled
corrections: `assignParentRelations` (`../record-index/parent-relations-pure.ts`)
picks the *bound* parent (has-orbit, then tightest sep) over a
coincidental element-less wide pair, and the pair resolution re-homes
each inner pair's primary onto that parent's member slot
([The parent re-home](../record-index/README.md#the-parent-re-home)).
`companion-promotion.ts`'s post-pass makes the baked catalog placement
agree (see [Companion promotion](../README.md#companion-promotion)).

A blended primary the synth re-home can't reach (its component was dropped
by promotion, or it's a compound / secondary-side collapse) still resolves
onto the anchor, producing a duplicate `(primary, secondary)`. `decideRelations`
keeps one pair per relation, and when duplicates collide it keeps the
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

`build:catalog` writes what became of every `multiples.tsv` pair as the
`runtime-pairs` lineage stage, between promotion and overlap
([Record lineage](../../lineage/README.md#the-runtime-pairs-stage)), from
`runtime-pairs-lineage-pure.ts`. A row is keyed on the pair's secondary row
(`multiples:<system_id>/<comp>`, the key a promoted companion's own rows
carry), so trace joins it to promotion and component-binding on the key.

| Code | Written for |
| --- | --- |
| `runtime-pairs.emitted` | a pair kept as a relation between two records, so `binaries.bin` carries it |
| `runtime-pairs.dropped.primary-unresolved` / `.secondary-unresolved` | a pair with an end the catalogue holds no record for |
| `runtime-pairs.dropped.degenerate-idx` | a pair whose two ends are one record |
| `runtime-pairs.dropped.same-relation-alias` / `.duplicate-relation` | a pair whose relation another pair won ([Shared slots and duplicate relations](#shared-slots-and-duplicate-relations)); its evidence is the kept pair's row |

Every code is an outcome with no removal effect, and the stage writes no
identity rows. Its counts are `build-catalog-expected.json`'s `runtime-pairs` stage. `RUNTIME_PAIRS_INVARIANTS` allows a
`dropped.duplicate-relation` row only for the row it names
([Invariants](../../lineage/invariants/README.md)): another fails the build
by key, and a fix that clears one fails until it is struck off the list.

`RUNTIME_PAIRS_LINEAGE_BUDGET` pins 175 kB and 1 s: 22,779 rows came to
153,825 bytes gzipped in 99 ms, not diffing against a baseline (2026-11-30).
