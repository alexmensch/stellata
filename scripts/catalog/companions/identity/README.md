# Promotion identity

Which record a `multiples.tsv` pair row names, decided before companion
promotion places or mints anything (`../README.md`): a record the catalogue
already holds, one this build minted from an earlier row, a refusal, or a new
record with the identifiers that survive the inheritance gates. Each answer
is a value; adopting a held record or minting a new one is the walk's
(`../companion-promotion.ts`).

## Files in this area

```
scripts/catalog/companions/identity/
  system-index.ts (+ test)    SystemIndex, built once over the rows and the
                              records held before promotion (#the-system-index).
  system-members-pure.ts      systemRows and systemLookup (#system-members).
    (+ test)
  held-records-pure.ts        HeldRecords: the held records by Gaia
    (+ test)                  source and HIP, and the one a row names, read
                              by SystemIndex and by system distance
                              coherence.
  row-identity.ts (+ test)    resolveRowIdentity, the per-row gates below in
                              their order; MintedIds, the records this
                              build minted by the ids they carry; and
                              isRowStar (a record carrying the row's own
                              Gaia source, HIP or synthetic key).
  refusal-index.ts            RefusalIndex and refusalStated
                              (#refused-parallax-refusal).
```

## The system index

`SystemIndex` holds the pair rows grouped per `system_id` (a standalone row
sits in a cursor with no primary), each pair after every pair of its root whose
secondary is its primary or that primary's parent, so the walk finds the
primary's mint wherever the file lists it; the held records indexed by Gaia source
and HIP, each WDS root's canonical anchor and its
single-letter components. Nothing promotion mints is in it: those are
`MintedIds`, filled as the walk mints.

- **`findOwn`** — the record a row's own identifiers name, Gaia before HIP: a
  copied one names its donor's star
  ([Whose star an identifier names](/scripts/binaries/identifier-stars/README.md#following-a-copy)),
  so a companion copying its primary's HIP (Sirius A and B, HIP 32349) is
  never taken for the primary's record.
- **`findExistingPrimary`** — a cursor primary's record: Gaia, then HIP even
  when Gaia is set (70 Oph A holds only its HIP), copies included. An
  unresolvable primary would otherwise run its whole cursor anchor-less.
- **`anchorOf`** — the root's canonical primary among those
  `findExistingPrimary` resolves, by `isMoreCanonicalAnchor`
  ([Promoted-companion field inheritance](../README.md#promoted-companion-field-inheritance)),
  for a row of its [system](#system-members) alone
  ([Outside the anchor's system](../placement/README.md#outside-the-anchors-system)).
- **`componentPlace`** and **`frameStar`** — where any row of the root measured a
  component, and the placed star of a row's system its Stage 6 offset is re-based onto:
  what promotion places a component from when its pair's primary has no record
  ([Position](../placement/README.md#position)).
- **`isUnresolvedCompound`** — WDS shorthand for an unresolved aggregate:
  2+ characters, every one a single-letter comp elsewhere in the same root.
  40 Eri's `A,BC` row carries `comp="BC"` while the root also has resolved
  `BC` / `AC` cursors with single-letter primaries B and C, so "BC" is the
  B+C aggregate, not a star; promoting it would add a "Keid BC" ~416 AU from
  Keid beside the resolved Keid B and Keid C, double-counting their light
  and position. Counted `promotion.dropped.compound-comp`.

## System members

`systemRows` numbers the system of every `multiples.tsv` row: the one answer to
which components belong together. The root's anchor (`anchorOf`), the frame an
offset re-bases onto, the two velocity passes and the
[component letters](../record-index/README.md#component-letter-search-designations)
all read it, since one WDS id often holds unrelated stars. Components are one system where:

- **a kept pair joins them**, whatever distance its rows state. A pair whose
  primary nothing measures states none, and one end can be set apart at a real
  depth of its own ([Real depth](/scripts/binaries/placement/README.md#real-depth));
- **they are placed at one distance under one WDS root**
  ([One distance](/scripts/binaries/placement/README.md#one-distance)), a
  standalone row included. HIP 111293 is the unpaired `A` of the pair Aa,Ab,
  whose Aa has no record, so no pair joins it to Ab.

The links join components, not records: 03454+7259 A has no record and is what
ties B to C. A star Stage 5 rejected is in no kept pair and, with a parallax of its
own, at no shared distance.

## Row identity

`resolveRowIdentity` runs these in order; the first that answers wins.

### Held by its own id

A row whose own Gaia source or HIP names a held record that ISN'T its anchor
is that record (`promotion.adopted.own-id`; `own-hip` where the row's Gaia
source names none — the G−V gate can scrub a source from a record while
multiples.tsv keeps it). A copied identifier is never looked up: for the
inner pair of 16492+4559, whose B and C both copy A's source, it finds A's
record, and adopting that ships no C and rewrites A as if it were C. A build
that adopted one anyway writes `promotion.adopted.copied-id`, which
[Promotion's invariants](../promotion-lineage/README.md#promotions-invariants)
refuse.

### Gaia and HIP inheritance gates

Gaia resolves only the blended photocentre of a sub-arcsec pair, so Stage
2/3 bind the SAME source_id to both component rows, and multiples.tsv carries
the primary's HIP on both rows when Hipparcos had one entry for the pair
(Sirius A and B, HIP 32349). The copy is marked (`gaia_origin` /
`hip_origin`), and a marked copy never reaches the new record: kept, it would
collide with its donor in every gaia- or HIP-keyed lookup (url-state's
`refFromIndex` decodes first-wins). So is an own id the anchor's RECORD
already carries — a membership binding on the wrong star of the pair, or an
entry both ends are marked to own: one record ships an identifier. A row left
with none mints `synth-<wds_id>-<comp>`, flagged
`FLAG_BINARY_COMPANION_SYNTHETIC` (Algol Aa,Ab + Aa1,2), and the record index
addresses it by that key. `idsInheritedFromAnchor` travels on, true where the
row carries an identifier of its anchor's own star (`copiesAnchor`): it makes
a mint's anchor-dim membership structural, and an escape row's "own"
photometry the anchor's blend.

### Anchor-is-the-component refusal

A pair whose two ends resolve to ONE record has no second star to mint.
Were p Eri's A row to carry the B record's HIP and Gaia cells, the cursor
would anchor on B and the B row's ids strip as inherited — the Sirius-B
shape by identifiers alone, except the companion is already a record: a mint
is a twin of it, with the pair's orbit drawn between the two copies. The naming authority's component
attribution is the independent witness: where it already letters the ANCHOR
as the row's own component, that record IS the component. The gate asks only
where an identifier the row is marked to own, contested or not, is on the
anchor's record: a row whose ids are marked copies
is a second star whatever letter the authority gives the anchor
(α Psc B, f Pup C): it mints, and naming gives it the letter
([The ladder](/docs/star-naming.md#3-the-ladder)). Counted
`promotion.dropped.anchor-is-component` (<!-- count:build-catalog/promotion.dropped.anchor-is-component -->0<!-- /count -->), a
mis-keyed multiples.tsv row upstream, which
[Promotion's invariants](../promotion-lineage/README.md#promotions-invariants)
refuse.
The letters themselves are contested — WDS, the authority and Gliese disagree
per system — so the gate refuses the duplicate without adjudicating the
letter. It **reaches only roots the authority attributes a Bayer designation
in**; one with no Bayer letter offers no witness, which is why the `Gl 277A`
duplicate needs a membership fix instead. `applyStarNames` runs before
promotion, which is what puts `bayerComponent` on the record in time.

### Earlier mint

A row whose surviving Gaia source, HIP or synthetic key an earlier row
already minted is that record (`promotion.adopted.earlier-mint`): two pair
rows of one system can name the same component, and 40 Eri B, minted in the
BC group, anchors BD and BE.

### Refused-parallax refusal

A row never promotes when the distance it STATES is a parallax a tier above
refused — `refusalStated` matches the cell against every refused value
indexed under the row's ids — those of every record no tier placed, parked or
deferred to its companion — and returns the refused record's origin key,
which the row's lineage cites. Sharing the id is not enough: Stage 2/3 bind
one blended source to every component of a sub-arcsec pair, so a parked
primary's id reaches siblings stating the ANCHOR's distance (α Her's B, Ba,
Bb) as well as siblings re-serving the refusal (WDS 01425+5000 comp B). Runs
**before** the inheritance gates strip the ids, which would leave a synth
record at whatever the row states. Counted per astrometry route,
`promotion.dropped.parked-record.other-route`
(<!-- count:build-catalog/promotion.dropped.parked-record.other-route -->0<!-- /count -->) and `.gaia-5p`; `promotion.fit.owned` (<!-- count:build-catalog/promotion.fit.owned -->0<!-- /count -->)
counts refused rows carrying an owned id on a per-component route — what a
non-zero means, the tolerance and the wider-join caveat in
[Companion promotion](../../distance/parallax/README.md#companion-promotion-may-not-walk-a-refused-measurement-back-in).

### Same-as bridge to an already-admitted source

A row with no id of its own mints `synth-<wds_id>-<comp>`, and the held-record
test above has nothing to match on — so when a deeper magnitude floor admits
the same physical star on its Gaia source, both ship and one object is drawn
twice, 100 pc apart. The SID registry's same-as edges are the only witness
of the link (`syntheticGaiaBridges` over `data/sid/sameas-overrides.tsv` +
`bridges/`, [§ 4.1](/docs/sid.md#41-same-as-equivalence-graph)): a bridged
source already in the catalog IS this component, so the mint is refused and
that record is held (`promotion.adopted.sameas-bridge`), each row a named
exception in [Promotion's invariants](../promotion-lineage/README.md#promotions-invariants):
the fix is upstream, the row carrying the source as its own id.

Every held answer — own id, own HIP, same-as bridge — reaches
`adoptExistingMember` in the walk: the anchor's designation constellation,
the [re-curation](../README.md#re-curation-of-an-already-in-catalog-member)
and anchor-dim registration.
