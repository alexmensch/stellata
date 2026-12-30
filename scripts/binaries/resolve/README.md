# Stage 2 — WDS components resolved to Gaia DR3 and HIP

The TypeScript Stage 2 of the binaries pipeline: every decomposing pair row
of `../load/`'s `ReferenceCatalogs` split into its two components, each bound
to a Gaia DR3 source and / or a HIP by the cascade, the identity propagations
and the binding-integrity audit, returned as frozen `DecomposedPair`s for
Stage 3; `../build-binaries.ts` calls it. What each tier decides, and why:
[What each tier decides](#what-each-tier-decides). Which letter each star is
belongs to the [star-to-letter assignment](assignment/README.md), which every
pass binds through ([One star value](#one-star-value)); the
[binding-integrity audit](binding-audit/README.md) settles what is left.

## Files in this area

```
scripts/binaries/resolve/
  resolve-pairs.ts             resolveStage2 (the passes in order),
                               resolveCascade (the tiers and propagations
                               alone), stage2Binder (one run's assignment
                               and binder), Stage2Result, UnconfirmedHip,
                               astrometryRequestIds, refusalTally.
  components-pure.ts           ResolvedComponent, DecomposedPair, Bound
                               (an identifier and its origin),
                               GaiaBinding (a Gaia source's Bound plus the
                               tier that found it; resolveViaOf reads
                               `unresolved` off a null one), decompose
                               (the split), working (a pass's copy),
                               componentSides (each component with the
                               row that produced it: the one component
                               order), findOwningPair,
                               RESOLVE_VIA_PRIORITY; SourceLetters
                               (a system's sources and the letters
                               holding each), built by sourceLetters, and
                               componentSourceLetters over the
                               components; Draft, whose star fields only
                               star-value-pure.ts writes; STAGE2_GATES and
                               the Stage2Refusal each gate records.
  simbad-letters-pure.ts       reletterSimbad: SIMBAD's objects and types under
    (+ test)                   the assigned letters (#simbads-letters).
  star-value-pure.ts (+ test)  starBinder — bind, inherit, rebind,
                               attachHip — every write to a draft's Gaia
                               source and HIP, each through the
                               assignment; dropHip, dropSource.
  assignment/                  The star-to-letter assignment (own README).
  cascade-pure.ts              The tiers: resolveViaOrb6 (ORB6 HIP,
                               manifest HIP, and the ORB6 HIP's coordinate
                               check), resolveViaSimbad, resolveViaCcdm,
                               resolveViaPosition, each proposing through
                               the binder.
  identifier-position-pure.ts  Where a HIP or Gaia source sits at the WDS
                               epoch, and the one tolerance within which a
                               position decides, for every pass here; the
                               runner-up factor is
                               /scripts/catalog/membership/positional-witness/'s.
  position-match-pure.ts       The position match, over any MatchStar
                               list: the 1° grid, the nearest-star search
                               by reading, pairPositionMatches. Stage 2
                               matches primaries to manifest stars; Stage 3,
                               both sides to AT-HYG.
  companion-match/             Which manifest star a companion is, by the
                               odds against an unrelated one (own README).
  sibling-identity-pure.ts     HipClaims and the disjoint-letter test
    (+ test)                   Stage 3's AT-HYG position match applies.
  propagate-pure.ts            propagateWithinSystem,
                               propagateBlendIdentity,
                               seedSynthesizedComponentBindings,
                               inheritParentStars,
                               inheritDownwardParentBindings.
  binding-audit/               The binding-integrity audit, its verdicts and
                               their enforcement (own README).
  stage2-report-pure.ts        The build-log lines, read off the result.
  resolve-lineage-pure.ts      RESOLVE_CODES, resolveLineageLines,
    (+ test)                   resolveCounts and RESOLVE_INVARIANTS: Stage
                               2's decisions as the resolve lineage stage
                               (#resolve-lineage).
  binding-lineage-pure.ts      BINDING_CODES and bindingLineageLines: the
    (+ test)                   origins as the component-binding lineage
                               stage
                               (#binding-lineage).
  spot-check-pure.ts (+ test)  The spot-check's ground-truth rows and its
                               check (#the-spot-check).
  spot-check-source.ts         SPOT_CHECK_GROUND_TRUTH
                               (data/binaries/spot_check_ground_truth.tsv).
  resolve-fixture.ts           Test-only builders: components, indices,
                               the audit's one-system fixtures.
```

Each `*-pure.ts` but `stage2-report-pure.ts` and `identifier-position-pure.ts`,
and `resolve-pairs.ts`, has a co-located
`.test.ts` over fixtures. The real-data cases and the spot-check are the
parent folder's `build-binaries.test.ts`.

## The order of the passes

`resolveStage2` builds the run's [star-to-letter assignment](assignment/README.md)
and binder, then runs the passes in this order, each reading the one before;
every pass takes `DecomposedPair`s and returns new ones:

1. `decompose` splits each pair row into two unbound components, pairs in
   `ReferenceCatalogs.pairs` order, primary then secondary;
   `resolveViaOrb6` binds primaries through ORB6's HIP.
2. `resolveViaSimbad`, `resolveViaCcdm`, `resolveViaPosition`; then
   `bindKnownStars`: a letter still unbound takes the source the assignment
   already [knows](assignment/README.md#where-gaia-splits-a-pair) it is, else
   one a route found for another letter and a measured position gives this
   one: `simbad_xid` where SIMBAD alone decided it, else
   `position_reassigned`. A
   compound takes its primary's star, and only where a route found it another
   of its own members'.
3. `propagateWithinSystem`; `propagateBlendIdentity`, and
   `propagateWithinSystem` again only when that seeded anything.
4. `seedSynthesizedComponentBindings` over the ORB6 orphan and MSC inner
   pairs; then `inheritParentStars`: a sub-letter still unbound takes
   the star the assignment knows its parent letter is, unless a sibling
   sub-letter holds it, and the letter smear re-runs.
5. `auditBindingIntegrity` over the seeded components, weighing only sources
   the assignment left undecided, then
   `enforceBindingVerdicts`, which re-runs the propagations over the systems
   a verdict or an assignment refusal corrected.
6. `settleCopies`, after `attachHipsOfSources`: a `blend` copy's donor that
   lacks what was copied takes it; a copied source whose donor holds another
   is the component's own (`resolve.copy.donor-holds-another`), and a copied HIP no donor may hold is dropped.
   `attachHipsOfSources`: a component holding a source and no HIP takes the
   HIP whose Gaia cross-match is that source, held as the source is.

Every bind and copy in every pass goes through the binder
([One star value](#one-star-value)), so a star the assignment gives another
letter is never bound and needs no check afterwards.

A pass reaches a component through its pair. One that works per component
iterates `working(pairs).components`, a view of the same drafts in pair
order, primary then secondary, so pairing never rests on position.

## Identifier origins

Each of a component's Gaia source, HIP and AT-HYG row is a `Bound`: the value
and its `IdOrigin` (`../multiples-record-pure.ts`), `own` or inherited from a named
token of the same system. Stage 2 binds no AT-HYG row; Stage 3's fallback
does. Every tier binds `own`; a rebind by the audit is
`own`. The passes that copy record the kind:

| Kind | Copied by | From |
| --- | --- | --- |
| `blend` | `propagateBlendIdentity`; Stage 3's AT-HYG fallback at ρ = 0 | a ρ = 0 pair's primary |
| `letter` | `propagateWithinSystem` (A ← Aa) | the sub-letter donor |
| `parent` | `seedSynthesizedComponentBindings` (primary), `inheritParentStars`, `inheritDownwardParentBindings`, Stage 3's NSS inner pairs | the parent token |
| `partner` | `seedSynthesizedComponentBindings` (secondary); Stage 3's AT-HYG fallback at a measured or unmeasured ρ | the pair's primary |

The same-letter smear across a letter's rows copies the origin unchanged:
one letter is one star, so its binding is its own on every row or inherited
on every row. A copy names its immediate donor, never the donor's donor.
`ownValue` reads an identifier only where it is `own`: what a later stage
looks up through it never follows a copy
([The HD](../components/README.md#the-hd)).

## Binding lineage

`build:binaries` writes the Gaia and HIP origins of every `multiples.tsv`
row as the `component-binding` lineage stage, the first in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-component-binding-stage)).
Two rows per component, keyed on its row (`multiples:<system_id>/<comp>`,
the key promotion's rows use): `component-binding.<gaia|hip>.own`,
`.inherited.<kind>` with the donor token in `params.from`, or `.unbound`.
`params` carries the Gaia source bare and the HIP as its `hip:` designation,
the forms trace matches a query on. They are read off the Stage 6 records,
so they and the `gaia_origin` / `hip_origin` columns are one value written
twice. The stage covers Gaia and HIP only, since the binaries pipeline's
AT-HYG binding retires with its AT-HYG read (stellata-hooj.17). The counts
fold into the snapshot's `component-binding` stage ([Composition, not counting](../counts/README.md#composition-not-counting)).

`BINDING_LINEAGE_BUDGET` pins 1.1 MB and 2 s for two rows per component,
over the stage's <!-- count:build-binaries/multiples_rows_emitted -->50,451<!-- /count --> components.
On 2026-11-16, with the manifest's position tier binding more sources, the
stage came to 1,000,943 bytes gzipped in 531–585 ms across two runs, neither
diffing against a baseline. A branch that changes this stage's
inputs re-reads each changed file at the merge-base in one batched git read
to refuse the baseline: 622 ms for the whole window on CI, 269 of it the
baseline (f7a87137, 2026-11-15).

## Resolve lineage

`build:binaries` writes Stage 2's decisions as the `resolve` lineage stage,
after `component-binding` in `LINEAGE_STAGES`
([Record lineage](/scripts/catalog/lineage/README.md#the-resolve-stage)), from
`resolve-lineage-pure.ts` over the `Stage2Result` itself, never re-read off
`multiples.tsv`. Every row is keyed on its component's pair row as
`multiples.tsv` writes it (`multiples:<system_id>/<comp>`, `pairSystemId`), so
a component a later stage drops keeps the key its row would carry, and trace
joins the stage to component-binding and promotion on the key.

| Code | Written for |
| --- | --- |
| `resolve.tier.<tag>` | every component of every decomposing pair row, once: its `resolve_via` ([What each tier decides](#what-each-tier-decides)), underscores as dashes, with its Gaia source and `hip:` in `params`; a rebound component carries its donor's tier |
| `resolve.refused.orb6-hip-off-coord` | each ORB6 HIP the coordinate check refused, its `hip:` in `params` |
| `resolve.refused.star-of-other-letter` | each star, or HIP beside a component's own source, a route or propagation proposed that the assignment gave another letter ([One star value](#one-star-value)): its bare Gaia source and `hip:` where proposed, the `owner` letter, the `rank` that decided it and the `route` |
| `resolve.hip.hipparcos-letter-unconfirmed` | each component holding a HIP whose owner is Hipparcos's letter as printed ([Who owns a HIP](assignment/README.md#who-owns-a-hip)), with its `hip:` and the `letter` |
| `resolve.simbad.displaced` / `.unheld` | each SIMBAD object whose [letter](#simbads-letters) another object keeps, on its standalone key (`<wds>-_<comp>/<comp>`), `unheld` where no component of the system binds its Gaia source, which an object on a pair row's letter also writes |
| `resolve.audit.<shape>.<verdict>.<part>` | each component holding a binding an audit verdict weighed (`verdictTouches`), as `won` (it keeps the source), `refused` (it loses it) or `skipped` (unchanged); `params` carry the verdict's `wds`, `contested` label, `reference` letter and `reference_gaia`, `winner`, and the component's own `gaia` |

A `refused` part and every `refused.*` code are in the refusal role. The
seven per-route sibling gates the assignment replaced are retired codes. The
stage writes no identity rows.

`resolveCounts` folds the snapshot keys this stage's code alone produces from
the stage's lines, inside the timed window (`foldedStageLineage`): a
refusal per line, each verdict once by its `wds`, shape
and `contested` label however many components it weighed. The keys keep their
names in the snapshot's `resolve` block ([Counts](#counts)).

`RESOLVE_INVARIANTS` allows no `audit.*.unbound-ambiguous.refused` row
([Invariants](/scripts/catalog/lineage/invariants/README.md)): an ambiguous
unbinding fails the build by key.

`RESOLVE_LINEAGE_BUDGET` pins 1.2 MB and 3 s: 93,639 rows came to 1,045,173
bytes gzipped in 306 ms, 151 of it the baseline (2026-12-23). The 3 s is CI's: diffing against a baseline there, the
diff phase alone takes 1.14–1.62 s and the stage 1,709–2,214 ms across four
runs (2026-12-13, owner H1 on `stellata-hooj.62.6`).

## Choices the outputs rest on

`multiples.tsv` is pinned byte for byte, and these choices hold it where a
cleaner one would move a row; changing one is a correctness item of its own:

- **`findOwningPair` reads the first matching row**, not the row that produced
  the component: a discoverer's `AB` and `AC` rows both answer for primary
  `A`. The CCDM, position and seeding passes look pairs up this way.
- **Gaia source_ids sort numerically** (`compareSourceIds`): the audit's
  source order, a contested label, the request file.
- **A rebind takes its donor's tier.** Every instance of the rebound letter
  carries the strongest `resolve_via` among the letter's instances already
  bound to the winning source, read before enforcement, so the tag names the
  tier that found the source it now holds.
- **The audit's verdicts are all computed before any is applied.** Every
  verdict reads the per-system context built before enforcement, never a
  component, so the order verdicts apply in never changes one; the
  winner's HIPs are read as enforcement has left them.

## Counts

`resolveCounts` returns the count-snapshot keys this stage's code alone
produces — `star_of_other_letter_rejected`, `hip_hipparcos_letter_unconfirmed` and the seven binding-integrity keys
— folded from the resolve stage's lines ([Resolve lineage](#resolve-lineage)).
The snapshot's other
`resolve` keys also count Stage 3's work, so Stage 3's `stage3Counts` returns
them ([Counts](../astrometry/README.md#counts)).

`astrometryRequestIds` is the binaries' share of the one Gaia astrometry
request: `build:astrometry-request` runs Stages 1–2 and unions it in
(`../../catalog/astrometry-request/`), and the real-data case holds every id
of it to the committed request. A source the assignment refused stays in it:
the assignment places a source by its own astrometry, so dropping it would
admit it on the next refresh.

## The spot-check

`data/binaries/spot_check_ground_truth.tsv` names, per curated
`(wds_id, component)`, the tier and Gaia source Stage 2 must reach — or
`absent`, no component at all. The real-data case holds the strongest-tier
instance of each key to it and lists every row it misses, tier and source
separately. A row whose note starts `known_bug:` still has to pass: the note
explains the expectation, it does not excuse a miss.

## The position match

`pairPositionMatches` takes any list of `MatchStar`s, each with its
readings: directions tried in order, every star's first reading before any
star's second, nearest within 2″ (`POSITION_TOLERANCE_ARCSEC`). Stage
2 gives it its primaries alone, against the membership manifest's stars, one reading each at the WDS epoch
([The manifest](../load/README.md#the-manifest)), and finds companions by
[the odds](companion-match/README.md) once those are bound; Stage 3's AT-HYG rows
carry two ([The AT-HYG position fallback](../astrometry/README.md#the-at-hyg-position-fallback)).
The grid search reaches a cell past the query's neighbours each way, so a
high-PM star gridded in a neighbouring cell is still a candidate. A
secondary whose own match misses rides its primary's star, inherited from it
(`blend` at ρ = 0, else `partner`), in Stage 3 alone.

## One star value

A component's Gaia source and HIP are one star. `Draft` exposes them read-only; only `star-value-pure.ts` writes them,
so the compiler refuses a pass that would set one apart from the others. Its
`starBinder` is the one way in:

- `bind` — a route's find. What the component lacks is proposed to the
  assignment's `admit` as one star: bound as the component's own, as a copy
  of its primary's star marked `blend` where the component sits inside that
  primary's unsplit star, as its own source without a HIP of another star, or
  refused whole; each refusal is a
  `resolve.refused.star-of-other-letter` row. A refused ORB6 or CCDM
  candidate passes to the next.
- `inherit` — a propagation's copy, under the propagation's origin, admitted
  the same way.
- `rebind` — the audit's rebind of a letter onto its winning source.
- `attachHip` — the HIP whose cross-match is the component's source, held as
  the source is.

Where the audit unbinds a source, a HIP of that star leaves with it
(`dropHip`).

## SIMBAD's letters

SIMBAD letters some systems against WDS's own positions (01243+5858, 05295+3540).
`reletterSimbad` puts each of its component objects, and the spectral type
SIMBAD gives it, under the letter the assignment gives the object's Gaia
source; a HIP of another star is dropped from it. `Stage2Result.simbad` is
what Stages 3–6 read, so a standalone row and a component's SIMBAD type follow
the star, never the printed letter.

## The binding-integrity audit

Its own topic, with its code: [binding-audit/](binding-audit/README.md).

## What each tier decides

Every WDS pair row decomposes into a primary and a secondary letter
(`AB` → `A`+`B`, `Aa,Ab` → `Aa`+`Ab`); each letter resolves through a
strict-priority cascade (`cascade-pure.ts`). The
canonical tag set is `RESOLVE_VIA`. A component's tag is its
`GaiaBinding`'s `via`, or `unresolved` with no source bound, so no
component carries a source without a tier, and `gaia_resolve_rate`
([Counts](../astrometry/README.md#counts)) counts every other tier:

| Tag | When it fires |
| --- | --- |
| `orb6_hip` | The pair has an ORB6 entry with a published HIP for the primary, and Gaia DR3's `hipparcos2_best_neighbour` cross-walk covers that HIP. Strongest tier — ORB6's HIP attribution is human-curated — but gated on a WDS-coordinate sanity check (`orb6HipMatchesPairCoord`): ORB6 occasionally carries a typo'd HIP that points at an unrelated star tens of degrees away (ε Equ STF2737 lists HIP 103579 for the true HIP 103569), so a HIP whose known position sits >5′ from the pair's WDS precise coord is dropped entirely and the component falls through to the coordinate-validated tiers below. |
| `manifest_hip` | ORB6's HIP routes through the membership manifest's `gaia_source_id` for that HIP when Gaia's published HIP→DR3 cross-walk misses. The manifest's binding is derived from four committed sources and has passed both binding gates ([The binding derivation](/scripts/catalog/membership/binding/README.md)). A CCDM sibling's HIP that falls through to the manifest tags `ccdm_hip`. |
| `simbad_xid` | The component is in `data/simbad/simbad_wds_xids.tsv` — SIMBAD's curated `(WDS-J id, component letter) → (Gaia DR3 source_id, HIP)` map. Reaches sub-arcsec components that ORB6 doesn't enumerate (η Cas A/B/C, ξ UMa A/B, ζ Cnc A/B/C, α Cen A/B/Proxima). |
| `ccdm_hip` | The pair's WDS id matches a Hipparcos CCDM identifier; one of the CCDM-sibling HIPs sits within 10″ of the WDS precise coord, each HIP placed by its Hipparcos-2 row (PM-propagated from J1991.25), else its cross-walked Gaia source. Routes that HIP through Gaia's HIP cross-walk, then the manifest; candidates are offered nearest first, and the first the assignment admits binds (Rigel's BC row sits 9.4″ from HIP 24436, which the assignment gives A, so B and C take nothing from it). A carried HIP among the candidates is offered alone. |
| `position_pm` / `position_nopm` | A membership manifest star is the component's: a primary's within 2″ of the pair's precise coord ([The position match](#the-position-match)), a companion's where the star is over 100 times likelier to be it than an unrelated one ([The companion match](companion-match/README.md)); the star's `gaia_source_id` binds, and its HIP when the component has none. `position_pm` when the star was carried to the WDS epoch on the motion it ships with, `position_nopm` when no catalogue states one and it was held where it was measured. A matched star with no Gaia source binds only its HIP. |
| `position_reassigned` | A source no route found for this component, which the star-to-letter assignment places on it by a measured position. A letter Gaia splits from its partner takes the star it is seated on; a source a route found for another letter moves to its own: 05295+3540's SIMBAD cross-IDs give A's star to B and B's to A, and each takes the other's. |
| `unresolved` | All strategies missed. The component still binds a HIP whenever any tier surfaced one — Stage 3's HIP2 long-baseline fallback can attach astrometry to a Gaia-source-less Sirius A or α Cen B from the bare HIP. |

Before any tier runs, Stage 1's `buildIndices` applies a one-sided
**magnitude-consistency gate** to every HIP-anchored Gaia binding —
both Gaia's `hipparcos2_best_neighbour` xwalk rows and AT-HYG's own
`gaia` cells (which ingest the same xwalk). The xwalk has no magnitude
check, so a HIP too saturated for a DR3 source best-matches whatever
source IS nearby: the resolvable companion (Castor A → B's source) or
a faint background star (α Cen B → a G=20.9 source). A bound source
with `G − V > 1.0` (`GAIA_BINDING_G_MINUS_V_REJECT_MAG`) cannot carry
the light the HIP names — the physical ceiling is ~+0.1 for the bluest
stars plus ~+0.75 of equal-blend headroom; red stars run G *brighter*
so the gate never fires on them — and is unbound at the ingest
boundary (AT-HYG cells scrubbed to `None`, xwalk rows dropped from
`hip_to_gaia` / `src_to_hip`). The bare HIP survives for Stage 3's
HIP2 fallback. Unverifiable bindings (no V, source outside the
astrometry pull, no G) are trusted. Counted `xwalk_hip_mag_rejected` /
`athyg_gaia_mag_rejected` in the Stage-7 snapshot.

Stage 3's `pairPositionMatches` walks the
pair-iteration cascade (primary match against the WDS precise_coord, then
predicted-secondary match with the primary's star excluded, with the
wide-pair short-circuit at the WDS overflow sentinel `999.9″` —
`parseWdsSumm` collapses that ρ to None, and the predicted-secondary match
skips a None ρ).

Stage 3's match carries a sibling-identity guard (`guardSiblingHips`): a
matched star whose HIP is already bound to a hierarchy-disjoint, non-partner
letter of the same system is dropped (WDS stamps some pair rows with the
SYSTEM coordinate — Rigel's BC row carries A's coord), counted
`athyg_match_sibling_claimed_rejected`. Stage 2 asks the assignment
instead, which places Rigel's B by its offset from A, not by the BC row's
coordinate.

The two stages compose:

- **Stage 2** binds identifiers — the matched manifest star's `gaia` and
  `hip`.
- **Stage 3** synthesizes astrometry — `routePairs`
  routes any remaining `unresolved` component through the same
  match against AT-HYG, taking inherited matches too, so
  Hipparcos-unresolved pairs (A, B sharing one AT-HYG row at sub-AU
  separation) both emit `astrometry_via=athyg_position`.

After the cascade, `propagateWithinSystem` (same file) smears each
letter binding across every WDS pair row in the same system that
references the same letter — η Cas A is the same physical star whether
it appears in the AB, AC, AD, …, AH rows. The bare letter `A` also
inherits from a resolved sub-letter `Aa` because Gaia rarely separates
the spectroscopic sub-components; the brighter `Aa` carries the system
flux and is the single Gaia source the renderer ever sees.

ρ = 0 sub-resolution pairs get two special rules. Every positional
match (CCDM sibling pick, predicted-secondary star match) is
SKIPPED for them — the (ρ, θ) prediction degenerates onto the
primary's own coordinate, so a nearest-neighbour pick can only
coin-flip onto a sibling component's identity (1 Equ Ab once bound
B's HIP 103569, and its light with it, this way). Instead,
`propagateBlendIdentity` gives a secondary that bound nothing of
its own a marked copy of the primary's gaia / hip (the AT-HYG row is Stage 3's) — the WDS blend
convention (Castor CIA 29 lists HIP 36850 on both sides of Aa,Ab) —
and `propagateWithinSystem` re-runs so the blend binding reaches
the letter's other pair rows. Secondaries carrying ANY binding of
their own are left untouched.

### Binding-integrity audit (enforced)

[binding-audit/](binding-audit/README.md#binding-integrity-audit-enforced).

**Worked examples** (per-letter resolve_via):

- **Sirius A** → no Gaia source (saturated), HIP 32349 bound via
  `simbad_xid` / `ccdm_hip`; `resolve_via=unresolved`. Stage 3's HIP2
  long-baseline fallback engages.
- **Sirius B** → `simbad_xid` (the SIMBAD WDS xids side-file). Without
  this tier B would resolve via position-match onto A's source.
- **α Cen A** → no Gaia source; SIMBAD has the HIP, no DR3 source_id;
  `resolve_via=unresolved` + HIP bound. HIP2 long-baseline path.
- **α Cen B** → same shape as α Cen A.
- **Proxima** → `simbad_xid` (the SIMBAD WDS xids side-file).
- **Castor STF1110 A** → inherits from CIA 29 Aa via the sub-letter
  hierarchy pass; tagged with Aa's `resolve_via` value.
- **40 Eri B/C** (a tight inner binary inside the BC pair) → both
  components resolve to Gaia source_ids but their per-component 5p
  astrometry is blended; Stage 6's system-anchor inheritance
  backstops them (see below).
