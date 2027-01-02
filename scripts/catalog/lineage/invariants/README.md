# Lineage invariants — codes a build may not write

A tripwire over one stage's lineage lines, checked before anything is emitted.
Stages declare theirs beside their codes; `../stage-lineage.ts` runs them.

## Files in this area

```
scripts/catalog/lineage/invariants/
  lineage-invariant-pure.ts      LineageInvariant, its builders, and its check
    (+ test)                     over a stage's lines.
```

## The rule

A tripwire is an invariant over a stage's own lines, never a pinned count: a
count says a number moved, a query names the rows that moved it. Each
`LineageInvariant` (`lineage-invariant-pure.ts`) names one code that must not
appear, what holds while it does not, and its allowed exceptions: a rule, a
predicate over the row's `params` (`lineageInvariant`; `NO_EXCEPTIONS` for a
zero-pin), or a list of named rows with what each is
(`namedExceptionsInvariant`). A row is named by its own key, or — for a stage
whose key alone recurs on rows of one code, a row about a pair of records
keyed on one of them — by its key and params together (`namedRowsInvariant`, each listed as
`namedRow(key, params)`, a type a plain key cannot pass for); any other row
fails, whatever it shares with a listed one. A named row no line carries any more fails the check too,
naming it, so the list only shrinks: a
known defect fixed upstream is deleted from it in the same change. A stage
declares its invariants beside its codes and hands them to `stageLineage`,
which checks every line before emission: a violation is a failed check, so
nothing lands, and the message lists the offending rows' keys and params.

## Every stage's

Classic-IDs' (`CLASSIC_ID_INVARIANTS`): no `unweighed-no-pulled-row` row
([The gate's evidence has to be pulled](../../classic-ids/README.md#the-gates-evidence-has-to-be-pulled)).
Placement's (`PLACEMENT_INVARIANTS`): no `distance.bailer-jones-absent` row.
Naming's (`NAMING_INVARIANTS`): no `dc.none` row.
Resolve's (`RESOLVE_INVARIANTS`): named rows alone for the two
`audit.*.unbound-ambiguous.refused` codes
([Resolve lineage](/scripts/binaries/resolve/README.md#resolve-lineage)).
Astrometry's (`ASTROMETRY_INVARIANTS`): named rows alone for
`route.unresolved.identifier-bound`
([Astrometry lineage](/scripts/binaries/astrometry/README.md#astrometry-lineage)).
Orbits' (`ORBITS_INVARIANTS`): named rows alone for the four
`passed.*.unreadable` codes
([Orbits lineage](/scripts/binaries/orbits/README.md#orbits-lineage)).
System-placement's (`SYSTEM_PLACEMENT_INVARIANTS`): named rows alone for `apart`
([System-placement lineage](/scripts/binaries/placement/README.md#system-placement-lineage)).
Anchors' (`ANCHORS_INVARIANTS`): named rows alone for
`binding.promotion-anchor-unreached`
([Anchors lineage](/scripts/binaries/multiples/README.md#anchors-lineage)).
Masses' (`MASSES_INVARIANTS`): named rows alone for `read.unreadable-type`
([Masses lineage](/scripts/binaries/multiples/README.md#masses-lineage)).
Runtime-pairs' (`RUNTIME_PAIRS_INVARIANTS`): named rows alone for
`dropped.duplicate-relation`
([Runtime-pairs lineage](../../companions/relations/README.md#runtime-pairs-lineage)).
Promotion's (`PROMOTION_INVARIANTS`): no `brightness.anchor-collocated` row,
and named rows alone for two codes
([Promotion's invariants](../../companions/promotion-lineage/README.md#promotions-invariants)).
Overlap's (`OVERLAP_INVARIANTS`): named pairs alone, by key and params
([Overlap lineage](../../overlap/README.md#overlap-lineage)).
Membership's (`MEMBERSHIP_INVARIANTS`): no `admit.magnitude.withheld` row
([A primaries row's unshipped candidate](../../membership/magnitude-term/README.md#a-primaries-rows-unshipped-candidate)), and no
`binding.unweighed-no-pulled-row` row
([The candidates have to be in the astrometry pull](../../membership/binding/README.md#the-candidates-have-to-be-in-the-astrometry-pull)).
