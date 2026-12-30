# Promotion placement

Where companion promotion (`../README.md`) puts a component, and what measured
it there. The walk asks; nothing here writes a record.

## Files in this area

```
scripts/catalog/companions/placement/
  placement.ts (+ test)         resolvePosition (a secondary), resolveEscapePosition
                                (a pair-row-primary escape), measuredPlace,
                                projectFromSepPa and the tidal gate.
  anchor-offset-pure.ts (+ test) parseStage6Offset (the anchor columns' parse
                                boundary) and rebasedAnchorOffset (#re-basing-a-stage-6-offset).
                                Offsets convert through astro-core's
                                polarToTangent / tangentToPolar, the pair
                                Stage 6 writes them with.
```

## Position

A component is placed by a measurement of its own, off a star that has a
place of its own, or it is not placed. The first of these that answers wins,
and the mint's `promotion.place.*` row names it:

1. **`own-fit`** — the row's own xyz, where its astrometry is a per-component
   fit ([An independent fit](#an-independent-fit)). It outranks the pair's
   orbit, so an orbit that contradicts the star's measured place stays a row of
   [rule 4](../../validate/invariants/README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor)
   instead of hiding it. Where the pair's primary has no place, a measured
   place by any other route answers here too, if the row owns an identifier: one
   without is a place the catalogue may already hold a star at (17439-3239 C).
2. **`orbit`** — off the pair's primary by R at the separation's epoch, in 3D,
   from the function the viewer draws the pair with
   (`relationBaselineOffsetPc`), where the orbit
   [outranks the pair's WDS separation](#an-orbit-against-a-wds-separation) or
   the pair has none: an unresolved pair (ρ 0.000 or none) is
   placed by its orbit, never on its primary.
3. **`wds-pair`** — off the pair's primary by the WDS separation and position
   angle, at the primary's distance.
4. **`root-offset`** — where the pair's primary has no place: the row's own
   Stage 6 offset, re-based onto a placed star of the system
   ([below](#re-basing-a-stage-6-offset)).

**The pair's primary** is its record, an earlier row's mint included; else its
parent component's record; else the primary row's own measured place
(`measuredPlace`); else where another row of the root measured the parent
component (HIP 111293 is `A` on a standalone row, and places Aa,Ab's Ab). A row's
xyz tagged `system_inherited` is its system's place lent to it
([Where a component is drawn](/scripts/binaries/multiples/README.md#where-a-component-is-drawn)),
and places nothing.

The anchor is the catalogue record, not the `multiples.tsv` primary row: the two
differ in precision by ~100 AU for Sirius.

**Not placed**: a pair stating no orbit and no separation or position angle
(`promotion.dropped.no-position`), a projection
[past the tidal limit](#projected-separation-tidal-gate), and a component whose
primary has only a lent place and whose own offset reaches no placed star
(`promotion.dropped.no-measured-place`, which parks its SID: the star is real and
returns once something measures it).

### Outside the anchor's system

A row whose [system](../identity/README.md#system-members) is not the root
anchor's has no anchor: no kept pair ties it there, and it is at another distance
or at none. It is not offset from that star, and neither it nor the companion it
heads takes the star's motion; what each is called is
[the letter rule's](../record-index/README.md#component-letter-search-designations).
A cursor primary no record holds then mints
on its own fit and its own motion, or not at all
(`promotion.parked.primary-unresolved`). That is only under a root that has an
anchor (`SystemIndex.rootIsAnchored`): a root with none mints no primary, whatever
fit it has, which stellata-hooj.31 is to settle. 02193-0259 C is HD 14411, 746 pc away
behind Mira, and B has no measurement: AB and AC are rejected and BC is kept, so B
is not placed and C stays the star it is.

### An independent fit

Stage 3's `gaia_5p` with its own Gaia source or `hip2_long_baseline` with its
own HIP, neither a copy nor copied by the anchor primary
(`hasIndependentFitRoute`, by `isApartFrom`:
[Whose star an identifier names](/scripts/binaries/identifier-stars/README.md#who-reads-it)).
The route tag is the signal, not xyz equality, since the float path leaves
residue. A `gaia_2p` row's place is
its own and its depth another catalogue's; whether that is an independent fit
is open (`stellata-hooj.17.9.14`), so it is offset from its primary, as `tycho2`,
`cns5` and `simbad` rows are.

### An orbit against a WDS separation

An orbit fitted to the two stars' resolved positions, its size published (`orb6`
with `a_via` `catalog`), outranks the WDS separation: it is a fit to many
measures, where the summary prints one to 0.1″. Any other orbit does not: its
size is our estimate, or no resolved position of the pair went into it
(`fitsResolvedPositions`), so it is no evidence against a separation WDS
measured. The split is by what the orbit was fitted to, never by how far the two
disagree, which has no gap to cut at, nor by ORB6 grade, which does not separate
the orbits that contradict WDS from the rest. Either way the disagreement is a
row of [rule 4](../../validate/invariants/README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor).

## Projected-separation tidal gate

A tangent-projected secondary sits at the primary's distance, so its
projected physical separation `ρ·d` is a lower bound on the pair's true 3D
separation. When that exceeds `OPTICAL_DOUBLE_MIN_SEP_PC = 1.0` pc (the
Galactic tidal-disruption limit, the same constant the CCDM optical-double
suppression and the binaries pipeline's Stage-5 `SEPARATION_LIMIT_PC` use) no
pair can be bound, so the projection is refused
(`promotion.dropped.beyond-tidal-limit`) rather than fabricating a companion
at a bogus placement. This catches wide line-of-sight optical doubles whose
secondary has no parallax for Stage 5 to reject — e.g. SHY 476 BC
(05359+3530), a foreground star 999.5″ from a ~1470 pc primary. Only the
projection branch consults it; a secondary with its own resolved astrometry
is vetted upstream by Stage 5.

## Position for pair-row primaries

When the cursor primary itself needs promotion (40 Eri B — primary in
BC/BD/BE, never a secondary of A), no identifier is required: an id-less row
(Rigel C, whose star the star-to-letter assignment gives B) mints an addressable `synth-<wds_id>-<comp>` key exactly like an
identifier-less secondary. The honesty gates are position and brightness,
not identity; a reappearing previously-retired component is reconciled in
the SID ledger by a `reinstate` event in `data/sid/events.tsv`
([§ 4.3](/docs/sid.md#43-ledger--datasidledgertsv)), never by dropping the
star. `resolveEscapePosition` resolves in preference order: (1) the row's
own per-component astrometry, as above; (2) the row's Stage-6
`anchor_sep_arcsec` / `anchor_pa_deg` projected off the WDS-root anchor
star, re-based onto it (below) — the per-component offset BFS-composed over
kept, Stage-5-rejected, and compound-photocentre pair geometry (40 Eri B
lands at the A,BC compound proxy; Acrux B at the rejected AB row's
3.5″/114°). Neither available → **drop**
(`promotion.dropped.collocated-primary`). Collocating on the anchor would
bake a false coincident star inside the anchor's disc (δ Vel C): the escape
only fires for cursor primaries that never appear as a secondary of the
anchor, so no anchor→self orbital pair exists for `BinaryOrbitField` to
animate it away from centre at runtime.

## Re-basing a Stage 6 offset

Only cursor primaries `findExistingPrimary` resolves compete for the root
anchor ([The system index](../identity/README.md#the-system-index)), while
Stage 6 chains `anchor_sep_arcsec` / `anchor_pa_deg` from the top kept
primary whatever its identifiers, and names that letter in `anchor_comp`. So
every read of a Stage 6 offset goes through `rebasedAnchorOffset`, which
subtracts the promotion anchor's own offset from the row's — or refuses,
leaving the row offset-less, when Stage 6 reached either from no measured
geometry or the two coincide. It also refuses the chaining letter's own row:
that letter outranks every resolvable primary, so it reaches promotion only
with no identifier bound, and the catalogue usually holds its star unlinked —
placing it would mint a twin of that record.

A secondary re-bases onto `SystemIndex.frameStar`: the root's anchor record, else
its own system's most canonical row with a measured place and a reached offset. The
second case is geometry alone; it makes no anchor for brightness, motion or
naming.
