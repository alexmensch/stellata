# Post-sort record addressing

Resolving `data/binaries/multiples.tsv` pairs back to `catalog.bin` record
indices *after* the final record sort, once, and the passes that read that
one resolution: the chart-mode wings bit, the overlap gate's orbit-chain
exemption, the `MULTIPLICITY_RESOLVED` member set and the component-letter
search designations. Promotion itself is `../README.md` — it runs before the
sort and never reads anything here, so this folder is downstream of it
in one direction only.

## Files in this area

```
scripts/catalog/companions/record-index/
  record-index.ts (+ test)   buildCatalogRowIndexMap (the sidecar), and
                             the readers of resolvePairs' pairs:
                             renderableCompanionClaims,
                             renderableOrbitRelations (the overlap gate's
                             exemption, ../../overlap/README.md#overlap-gate),
                             resolvedMemberIndices (the
                             MULTIPLICITY_RESOLVED set),
                             buildComponentDesignations.
  catalog-row-index-map-pure.ts
                             CatalogRowIndexMap (the sidecar's shape),
                             resolveMultiplesIdx (synth → gaia → hip): how
                             one multiples.tsv component resolves to a
                             record; the file's serializer and its parse,
                             which throws on a missing section or sha1 or a
                             non-index entry; readMultiplesSha1, both
                             files' sha1 check.
  catalog-row-index-map-source.ts
                             CATALOG_ROW_INDEX_MAP, the sidecar declared.
  pair-ends-pure.ts (+ test) PairEnds, distinctEnds, PairRelation, and
                             catalog-pair-ends.json's serializer and parse,
                             which throws on a missing section or sha1, a
                             malformed cell or an eclipsing pair that names
                             no end; both throw on a relation that is no
                             pair of two records, is repeated or comes
                             before its parent, and on an eclipsing pair
                             that is no relation.
  catalog-pair-ends-source.ts
                             CATALOG_PAIR_ENDS, that file declared.
  pair-ends-gate.test.ts     The built file: no companion end reached
                             through another star's identifier,
                             and the primaries that are, by name.
  pair-resolution-pure.ts (+ test)
                             resolvePairs: each multiples.tsv pair's two
                             ends as records — `own`, each end through its
                             own row, and `rendered`, after the parent
                             re-home — and its parent pair: the one
                             resolution every reader of a pair takes.
  parent-relations-pure.ts (+ test)
                             assignParentRelations: each pair's parent, by
                             component-letter prefix;
                             topologicalWalkOrder, outer before inner.
```

## The parent re-home

An inner pair's primary with no record under its own synth key, or an identifier
of its own, is forced onto
its PARENT component's record: the
parent pair is `assignParentRelations`' pick
(`parent-relations-pure.ts`: the bound one, on an orbit and then at the
tightest separation, over an element-less wide pair that names the same
component), and the slot is whichever end of that
pair carries the parent token, walked outer-first so a deeper nest takes its
parent's re-homed slot. This is the shared-slot invariant the runtime walk
and the focal-frame ride depend on ([Hierarchical walk](/src/client/binaries/README.md#hierarchical-walk)).
Castor Ba carries A's blended source, so its own resolve lands on A's record;
AB already resolved B. A and B of 02398-4254 share a HIP that Gaia later split. Where a component carries no identifier of its own
AND its parent does, the re-home is the only thing that resolves the pair at
all: WDS 02536-6420's Ba resolves to nothing while B (HD 18341)
and synth Bb both ship, and `binaries.bin` renders the pair through B. A
parent slot that resolves to nothing leaves the primary on its own resolve. A
primary with a record of its own stands for no parent and keeps it (θ¹ Ori Bb),
as in promotion's [Inner-pair re-home](../post-passes/README.md#inner-pair-re-home).
`rendered` carries the result; `own` keeps each end's own resolve for the
readers that ask which records a row backs.

## The sidecar and how a component resolves

`buildCatalogRowIndexMap` runs after the sort, and the build emits two
files, each carrying `multiplesSha1`, the sha1 of the `multiples.tsv` the
build consumed, taken from the runner's handed input map:

- `build/catalog-row-index-map.json`, the three lookup sections — `byGaia`,
  `byHip`, `bySynth` — read by the naming-parity build, the frozen corpora
  and the golden's fixture cut (`/scripts/binaries/runtime/golden/README.md`).
- `build/catalog-pair-ends.json`, each pair's `rendered` ends keyed by
  system_id (`[primary, secondary]`, `null` where an end addresses no
  record; `pair-ends-pure.ts`, declared as `CATALOG_PAIR_ENDS` in
  `catalog-pair-ends-source.ts`); `relations`, the pairs that are relations,
  outer before inner, each with the relation it nests inside
  (`[system_id, parent system_id or null]`, [Pair relations](../relations/README.md));
  and `eclipsing`, the relations that eclipse a GCVS star and which ends are that star
  ([Which companion eclipses](../eclipsing-pair/README.md)).
  `build:binaries-runtime` reads this file and `multiples.tsv`, and resolves
  nothing.

Record indices are only true for that copy of `multiples.tsv`, so
`build:binaries-runtime` refuses to emit unless the one it reads has the
same sha1.
`catalog-row-index-map-pure.ts` is how one
`multiples.tsv` component resolves through it, and `resolvePairs` is its one
caller: `resolveMultiplesIdx` walks synth → gaia → hip. A
synth slot exists only for a row left with no identifier of its own, so
it is always the truer target (Castor Ca inside the outer pair,
`04049-3527`'s pair-mate-inherited C). `CATALOG_ROW_INDEX_MAP`
(`catalog-row-index-map-source.ts`) is the declaration its readers open the
file through.

`resolvePairs` is the one walk over the pairs, and every reader takes its
answer: the wings pass, the overlap gate's exemption, the multiplicity member
set, the component designations, and [the relation decision](../relations/README.md).
`/tests/integration/multi-star-regression.test.ts`
still pins the baked catalogue against the real artifact.

**A companion never resolves through another star's identifier.**
`pairsFromRows` (`/scripts/binaries/pairs-pure.ts`) leaves out a secondary
row's Gaia source or HIP where its origin says it copies another star's
([Following a copy](/scripts/binaries/identifier-stars/README.md#following-a-copy)),
so a companion with no record is `null`, not the
record its donor holds. A copy that names the same star stays. A primary keeps its copy: with no slot of its own it
stands on the blend's record ([The parent re-home](#the-parent-re-home)).
`pair-ends-gate.test.ts` holds the built file to it, and names the pairs
whose primary does, each with why.

**`bySynth` also carries bridged keys.** A component whose row carries no
identifier is addressable only under its synth key, and where promotion
refused the mint because a stored same-as edge names a Gaia source already in
the catalogue ([Same-as bridge to an already-admitted source](../identity/README.md#same-as-bridge-to-an-already-admitted-source)),
the key maps onto that source's record — or the star ships with no component
letter, no search entry and no `binaries.bin` pairing. A record that owns the
key outright wins over a bridge. Addressing only: the record's own
designations stay the manifest's.

The relation decision's [dedup](../relations/README.md#shared-slots-and-duplicate-relations) changes only which
of several rows wins one relation, never whether two distinct records face
each other.

### The lettered twins

`record-index.test.ts` holds the built catalogue to one record per lettered
Gliese star: none is drawn beside the companion of its letter. One is, by name:
Gl 894.2B (94 Aqr B), whose HIP 115125 binds no Gaia source while the pair's
companion is drawn from one. HIP 115125 is an `unconfirmed` row of the binding
review; once a disposition binds it, the name leaves the test.

## Renderable-companion wings

The three claimants of `FLAG_BINARY_PRIMARY` ahead of this one
([Binary-primary claims](../../multiplicity/README.md#binary-primary-claims):
geometric, CCDM, pair variable) are all
keyed on evidence unaligned with the *presence of a rendered companion*.
A physical pair wider than the `0.005 pc` geometric cell, not CCDM
`C/G/O`, and not a pair variable (16 Cyg A, whose promoted placement exceeds
the geometric cell) shows a companion or a live orbit with no wings on
the anchor. `renderableCompanionClaims`, the last claimant, closes that gap:

- **Renders-a-companion gate.** Only the ends of pairs `binaries.bin`
  draws take part: a pair whose `rendered` ends are DISTINCT records.
- **One glyph per WDS system's drawn pairs.** A system's drawn-pair ends
  are grouped by WDS root and the bit lands on the intrinsically brightest
  of them (`pickBrightest`, the mutual-primary / CCDM contract) — never on a
  member with no drawn companion, however bright. A WDS root's members can
  sit hundreds of parsecs apart in the catalogue (05159+3425: A at 89 pc, Ba
  at 364 pc), so its brightest member is not necessarily anywhere near a
  drawn pair. `A,BC` with BC an unresolved compound draws only B against C,
  so the glyph lands on B. A hierarchical system (Castor Ca,Cb inside the
  outer pairs) gets one glyph on its brightest drawn-pair end, never one
  per inner pair. A system an earlier claimant (or this one, through
  another system) already claimed on a drawn-pair end is skipped. One
  claimed only on a member with no drawn companion is not, so it ends up
  with two glyphs: 08095+3213 carries an earlier claim on its Aa record and
  this one's on A, the brightest end of its drawn AB.
- **Additive only.** A claim never retracts another, so the
  reverse-direction cases stay correct: eclipsing binaries (an eclipsed
  star is a binary by convention even with a spectroscopically-
  unresolved companion) and iconic CCDM / Hipparcos doubles whose faint
  secondary isn't in the classic-IDs catalog (ν³ CMa = HDS 915, the
  Sirius-B pattern) keep their wings whether or not a second star
  renders.

`multiplicity.primary.renderable-companion` in build-counts pins the count. It moves
when an earlier claimant's brightest-member pick moves: more records
claimed before this claimant runs means more systems hit the
claimed skip, which lowers this count without lowering the
number of winged systems.

`resolvedMemberIndices` is the record set the `MULTIPLICITY_RESOLVED`
status covers (`../../multiplicity/README.md`): both `own` ends of every pair
whose primary resolves. A blended primary whose members all collapse onto it
counts, since the row exists for it even with nothing rendered apart.

## Component-letter search designations

`buildComponentDesignations` maps each component to its letter plus the
record its system's designation comes from, which the display-name
composer and the runtime's "<base> <letter>" aliases both build on
("Alpha Centauri C" / "α Cen C" → Proxima). The base expands from the
system, never the component's own designation: Proxima carries no Bayer.
The anchor is included with its own letter so "α Cen A" focuses it, and a
record shared across pairs takes its own letter over any compound naming it
(μ Her's `A,BC` row reaches B's record as `BC`), then first-write-wins
(α Cen A appears in both the AB and AC rows).

**The anchor is the WDS ROOT's, not the pair cursor's**, because a
component letter is stated relative to the root. WDS lists θ¹ Ori C as
component D of the θ² Ori root (`05354-0525`), so taking the cursor
primary composed that root's E as "θ¹ Ori E" — colliding with the real
θ¹ Ori E in root `05353-0523`. Two rules follow, and both cost a wrong
name before they were written:

- **The top-level letter decides which cursor primary is the anchor**,
  then token length. Comparing whole comps by length put "Aa" below every
  single-letter branch, so 15 Mon's root (`06410+0954`, whose only
  A-branch cursor is Aa,Ab) anchored on its E component and every letter
  in it composed against HD 261938. `isMoreCanonicalAnchor`
  (`/scripts/binaries/component-tokens-pure.ts`) is promotion's predicate too, imported: the
  position anchor and the naming anchor ask different questions of the
  same root, but both want the branch the root is named for, and the
  length rule got that wrong for either.
- **A root may not borrow its identity from a star another root already
  owns.** `05353-0524` is an Orion Nebula Cluster multiple whose only
  identified member is θ¹ Ori C, arriving as its component I, so every
  letter in it composed against θ¹ Ori — asserting an identity the data
  does not support. Refusing that anchor leaves those records on their own
  designations, which is what [§ 8](/docs/star-naming.md#8-parity--the-gate-on-any-naming-change) means by a
  surviving collision being a data finding rather than a renderer
  concession.

Designations read each pair's `own` ends. A letter is root-relative, so a
component is addressable even when its own pair's primary is not: Rigil's
`Ba,Bb` pair has an unresolvable Ba, and requiring the primary to resolve
left Bb with no letter and no base to compose against.

**WDS letters every star of an entry, chance alignments included**, so
`inSystem` says whether the star is of
[the anchor's system](../identity/README.md#system-members). One that is not
displays an identifier of its own, and the letter only where it has none:
12392-0800 D, 406 pc away, is HIP 61721 (χ Vir is at 96 pc), and λ Cyg C stays
λ Cyg C. Either way "χ Vir D" finds it. A record two roots letter takes the
letter of its own system.

Emitted as the search index's `cl` / `cp` / `cu` fields —
[Search index](../../../../src/catalog-format/record/README.md#search-index-publicsearch-indexjson), [Star search](/src/client/typeahead/README.md#star-search),
and [Two callers, one composer](/src/catalog-format/naming/README.md#two-callers-one-composer).
`componentDesignations` pins the total.
