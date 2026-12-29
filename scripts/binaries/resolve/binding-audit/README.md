# The binding-integrity audit

Stage 2's last binding pass: after the cascade and the propagations
([The order of the passes](../README.md#the-order-of-the-passes)), it finds
the contradictions they leave in a system's bindings, decides each, and
enforces the verdicts. `../resolve-pairs.ts` runs it; Stage 6's anchor offsets
reuse its pair-geometry graph.

The audit reads and rewrites the folder's `DecomposedPair`s through
`../components-pure.ts` and re-runs `../propagate-pure.ts`'s passes after
enforcing, so its code imports back into `../`: it is a topic of its own, not
a module independent of Stage 2.

## Files in this area

```
scripts/binaries/resolve/binding-audit/
  binding-audit-pure.ts        auditBindingIntegrity (the verdicts) and
    (+ test)                   enforceBindingVerdicts (applying them),
                               verdictTouches (each instance holding a
                               binding a verdict weighed, and its part),
                               VERDICT_PARTS (the verdicts each shape
                               reaches and the parts each gives; the
                               BindingVerdict union is typed from it),
                               bindingIntegrityCounts, addNewestEdge (the
                               pair-geometry graph Stage 6's anchor offsets
                               build too).
  binding-verdicts-tsv.ts      BINDING_VERDICTS_TSV, the codec for
    (+ test)                   build/binding-integrity-verdicts.tsv, and
                               bindingVerdictRow.
```

The tests build their systems with `../resolve-fixture.ts`.

## The binding-integrity audit

`auditBindingIntegrity` answers and `enforceBindingVerdicts` acts: the
verdicts are data (counts, the review TSV, the request's audit candidates),
and enforcement is a separate pass over the components. Each verdict carries
one `action`: a `rebind` (a letter→sources verdict with a winner), an `unbind` of its losing bindings, or none
(a skipped conflict).

## Binding-integrity audit (enforced)

After every binding pass, `auditBindingIntegrity` groups bindings
per WDS system and detects two contradiction shapes the cascade +
propagation can leave behind: (a) one Gaia source bound to disjoint
letters (not ancestor/descendant, not compound-contained, not
sub-resolution blend-mates), and (b) one letter bound to different
sources on different rows. A source cannot be two stars, and two
letters at a measured ρ > 0 cannot be one source — so the blend-mate
exemption applies only to ρ = 0 sub-resolution pairs, not to measured
ones. A source the [star-to-letter assignment](../assignment/README.md)
decided is never weighed: its holders are its letter and marked copies. A
letter on several sources of which the assignment decided one keeps that one
(`assigned`). Every other contradiction is arbitrated geometrically: predicted
tangent-plane offsets (E = ρ·sin θ, N = ρ·cos θ) composed over a BFS
chain of pair rows from an uncontested astrometric reference letter,
versus the contested source's actual Gaia offset (min error over
J2016.0 and the PM-propagated WDS edge epoch). The winner is decisive
when its error clears a flat `2″` floor (no separation-scaling — a
wide pair's chain accumulates measurement error, so scaling the
tolerance up with ρ would rubber-stamp a source sitting arcseconds
off the winner) and beats the runner-up by ≥2×, or — for a
disconnected system graph — when geometry refutes every reachable
candidate and leaves exactly one unreachable home.

**Photocentre blends.** A source the secondary of a *measured
(ρ > 0) pair* holds as a marked copy of another star's, or both its ends are
marked owner of, is a genuine Gaia blend — one photocentre for two components
Gaia could not resolve (Castor A/B, saturated at ~5″; 18253+4846 A/B, 0.2″
apart).
Enforcement unbinds a blend loser only when geometry lands the source
essentially ON one component (winner error within a tight `1″` floor,
i.e. a crosswalk error masquerading as a blend, e.g. σ CrB's C/E
collapse); a larger error means the source is the blend centroid
sitting *between* the components, so the conflict is `skipped` and the
blended-away member is left for the downstream slot-minting machinery
(the Acrux/Castor shape). A
letter_sources conflict on a letter that is itself part of a skipped
blend is skipped for the same reason. All other
ambiguous conflicts unbind every contested binding conservatively.

Enforcement: losers unbind (gaia → None; hip →
None when it cross-walks to the contested source or is a HIP the
winning component also carries — the shared blend-HIP); a rebind goes
through the Stage 2 binder, so the star-to-letter assignment can refuse it
([One star value](../README.md#one-star-value)). Then the
propagation passes re-run and sub-letters orphaned *within a corrected
system* — one a verdict was enforced in, or one the assignment refused a
star in — inherit their bound parent token (20312's Aa/Ab follow A, not
sibling BC). Verdicts are counted (Stage-7 `binding_conflicts_*` /
`arbitrated_geometric` / `arbitrated_unbound_ambiguous` /
`arbitration_skipped_no_reference` / `arbitration_skipped_photocentre_blend`)
and written to `build/binding-integrity-verdicts.tsv` (gitignored
audit surface). Every source the audit weighed stays in the Gaia
astrometry request (`bindingAuditSourceIds`), kept or unbound: the
audit can only unbind a source whose astrometry is in the pull, so
dropping its losers from the request re-binds them on the next refresh.
