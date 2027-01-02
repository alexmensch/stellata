# Stellata ID (SID) — universal stable object identity

Design gate for the SID epic (`stellata-efju`, B0). Every pin below is
binding on the implementation beads B1–B5; each bead's acceptance
criteria trace to a section here ([§ 11](#11-acceptance-traceability)). Companion README:
[`data/sid/README.md`](../data/sid/README.md) (registry file roster).

Measured numbers: [§ 4.2](#42-canonical-key--stability-first)'s bucket table is from the ledger's mint build
of 2026-07-10 (**327,452 records**, app 2.17.4); [§ 6.2](#62-dr2dr3-dry-run-measured-2026-07-07)'s dry run is
frozen at the 2026-07-07 `dr2_neighbourhood` pull against the
2026-07-06 build's 5,085-id risk set (the committed request +
neighbourhood snapshots stay that pair so the classification is
replayable). Both supersede the epic description's earlier
323,603-record measurement.

## 1. Problem

Catalogue row indices are absmag-sorted at build time, so they
reshuffle every rebuild. The URL wire
(`src/client/util/url-state/url-state.ts`) references a star as
HIP-if-present else row index — only ~36% of stars carry a HIP, so the
rest fall back to the volatile index and a shared link's focus /
pointer / POIs silently drift to a different object after a catalogue
rebuild. POIs are HIP-only *and* star-only; clouds ride a separate
1-byte index namespace. Every future object type (exoplanets, moons,
probes, extragalactic tiers) would need yet another parallel encoding.

## 2. Identity model — three layers

The bug is a conflation of three identity layers that need different
properties:

| Layer | Currency | Stability | Owner |
| --- | --- | --- | --- |
| **Runtime** | array index (`catalog.bin` record index, `clouds.json` position, …) | volatile per build — fine, it's an array slot | each loader |
| **Wire** | **SID** — dense small integer, LEB128 on the wire | frozen forever | committed ledger ([§ 4](#4-registry--same-as-graph--frozen-ledger)) |
| **External** | designations: `hip:32349`, `gaia_dr3:294…`, `cloud:orion-a`, … | stable but heterogeneous, huge, sparse | upstream catalogues |

The SID is a surrogate key over the union of external designations,
optimised for compact, frozen, wire-embeddable referencing of exactly
the objects Stellata loads. External designations become **allocation
keys behind the SID** and never appear on the wire. SIMBAD remains
the cross-ID *authority* (we consume it; we don't re-do the science),
but its canonical id is a designation string, not a wire integer, and
it can't resolve our synthetic companions.

SID `0` is reserved as the none/invalid sentinel; allocation starts
at 1.

## 3. Designation namespaces

Grammar: `<namespace>:<key>`. Namespace is lowercase
`[a-z0-9_]+`; the key charset is namespace-defined but never contains
whitespace or tabs (TSV-safe). Release-versioned catalogues get
**release-scoped namespaces** (`gaia_dr3`, `gaia_dr4`, never bare
`gaia`) because their key spaces are not stable across releases;
frozen catalogues (HIP, HD…) are unversioned.

Current namespaces:

| Namespace | Key | Source | Stability class |
| --- | --- | --- | --- |
| `hip` | Hipparcos number | catalog.bin HIP field | frozen catalogue |
| `hd` | Henry Draper number | membership manifest / search index | frozen catalogue |
| `hr` | Harvard Revised number | membership manifest / search index | frozen catalogue |
| `gl` | Gliese/GJ designation, trimmed, whitespace collapsed to `_` (`gl:Gl_804`) | membership manifest / search index | frozen catalogue |
| `gaia_dr3` | Gaia DR3 source_id | catalog.bin gaia field | release-scoped; cross-release identity via [§ 6](#6-gaia-data-release-reconciliation) |
| `synth` | `<wds_id>-<comp>` (the runtime synth key minus its `synth-` prefix) | companion promotion | synthetic; churns under WDS re-pairing ([§ 5](#5-synthetic-key-churn-wds-re-subdivision)) |
| `cloud` | `clouds.json` `id` slug | clouds pipeline | slug — rename requires a bridge ([§ 4.1](#41-same-as-equivalence-graph)) |
| `lg` | `local-group.json` `id` slug | LVDB pipeline | slug — rename requires a bridge |
| `sol` | Every Sol-system object carrying no catalog record: `sun`, `mercury` … `pluto`, the 18 major moons, the five deep-space probes | committed list (`sol-objects.tsv`) | frozen by us |
| `shell` | `local_bubble`, `heliopause` | committed list (`shell-objects.tsv`) | frozen by us |

The `sol` namespace is scoped by **system membership, not object
class** — moons and probes key on it rather than on namespaces of their
own. The ledger `kind` says `probe` for a probe and `planet` for a moon,
whose host relation is what makes it one
([Detail tables](/src/catalogue-interface/schema/README.md#detail-tables--one-per-kind)).
The separate `moon:` / `probe:` namespaces once reserved here are
therefore retired unclaimed; nothing keys on them.

Reserved for future layers (see [§ 10](#10-adding-a-future-object-type--the-recipe)): `pgc`, `ngc`, `ic`, `ugc`,
`messier` (extragalactic tiers — PGC runs past 3 million, which is
why the wire is LEB128 from day 1) and `exo` (exoplanets, whose hosts
are catalog stars, not the Sol system).

## 4. Registry — same-as graph + frozen ledger

Two build-time layers under `data/sid/`:

### 4.1 Same-as equivalence graph

Nodes are designations; edges assert "same physical object". One SID
per connected component. Edges split by the
**recompute-vs-store boundary**:

- **Recomputed every build** (never stored): all intra-release edges
  derivable from committed `data/` inputs — gaia↔hip
  (`gaia_dr3_hip_xmatch.tsv` via `gaia-xmatch.ts`), hip/hd/hr/gl
  co-designations (same manifest row / search-index entry),
  synth↔WDS-component identity (`multiples.tsv`), WDS↔Gaia
  per-component (`simbad_wds_xids.tsv`, `scripts/binaries/resolve/`), GCVS
  bridging (`bridgeGcvsByGaia`).
- **Stored** (committed, append-only): edges encoding a human or
  cross-release decision —
  - `data/sid/sameas-overrides.tsv` — curated merges (future
    cross-catalogue identities like M31 = `ngc:224` = `pgc:2557`),
    synth re-subdivision bridges ([§ 5](#5-synthetic-key-churn-wds-re-subdivision)), slug-rename bridges, and a
    component's synth key to the HD of its own record, which the record walk
    then hands to companion promotion to draw once
    ([Per-row pipeline](/scripts/catalog/parse/README.md#per-row-pipeline)).
  - `data/sid/bridges/<from>_<to>.tsv` (e.g. `gaia_dr3_dr4.tsv`) —
    machine-generated cross-release Gaia bridges from the [§ 6](#6-gaia-data-release-reconciliation)
    reconciliation, human-reviewed before commit.

Rule of thumb: **if an edge is derivable from committed `data/`
inputs at build time it is never stored; if it encodes a decision it
is always stored.**

A designation carried by more than one catalog record (an HD/HR/GL
number covering both members of a component pair) names a
catalogue granularity, not one object: it joins no class and can key
no ledger row. Policy detail in [Ambiguous designations](/scripts/sid/README.md#ambiguous-designations-are-dropped-not-assigned).

### 4.2 Canonical key — stability-first

Each equivalence class is keyed in the ledger by its **canonical
designation**, chosen at mint time by this preference ladder and then
**frozen forever** (append-only; later-acquired designations never
re-key a row):

```
sol > hip > hd > hr > gl > gaia_dr3 (then gaia_dr4, …) > synth > cloud > lg
```

Measured bucket sizes (2026-07-10 mint build):

| Bucket | Records | % |
| --- | --- | --- |
| hip | 117,671 | 35.94 |
| hd | 194,628 | 59.44 |
| hr | 0 | 0.00 |
| gl | 975 | 0.30 |
| gaia_dr3 | 5,161 | 1.58 |
| synth | 9,016 | 2.75 |
| sol | 1 | — |
| *keyless* | **0** | — |

Zero truly-keyless objects: the only Gaia-and-HIP-less non-synthetic
records are 53 stars, all carrying HD/HR/GJ. **No positional
fingerprint code** — every object is keyed by a real designation or a
synthetic one.

Why stability-first (vs highest-coverage-first, i.e. `gaia_dr3` at
the top): SID stability is identical either way — the class carries
all designations, and a `gaia_dr3:` string remains a valid designation
forever. The difference is operational: with stability-first, the set
of ledger rows exposed to Gaia data-release churn is *exactly* the
rows whose canonical key starts with `gaia_` — greppable from the
committed file (5,161 rows today) — and the "zero churn for
stable-designation holders" claim ([§ 6](#6-gaia-data-release-reconciliation)) is a visible property of the
key column. Objects added later that carry only Gaia ids still get
`gaia_drN:` keys, so a future bulk expansion (~2M Gaia-only stars)
makes the ledger majority-Gaia-keyed without weakening any of this.

The hr bucket is empty today (every HR star also has HIP or HD) but
stays in the ladder — it costs nothing and future catalogue subsets
may hit it.

### 4.3 Ledger — `data/sid/ledger.tsv`

One row per allocated SID, append-only, sorted by sid (equivalently:
file order = allocation order). LFS (`data/sid/ledger.tsv` — the
overrides/bridges/head files stay regular git, mirroring the
`wds_xids_overrides.tsv` precedent).

```
sid	canonical_key	kind	first_seen
1	hip:32349	star	2026-07-15
…
```

- `sid` — uint32, dense, strictly ascending, never reused.
- `canonical_key` — [§ 4.2](#42-canonical-key--stability-first); unique across the registry.
- `kind` — one of [`KINDS`](/src/catalogue-interface/schema/README.md#files) (extensible enum; the
  runtime does NOT read this — kind at runtime comes from which
  artifact carries the sid, [§ 8](#8-runtime-resolver-b4)).
- `first_seen` — ISO date of the allocation batch; frozen thereafter.

`data/sid/events.tsv` (append-only, same guard) records every
identity event a SID goes through; retired SIDs are never deleted from
the ledger and never reused.

```
sid	date	event	code	params	successor	build_version
```

`event` is `mint`, `retire`, `reinstate` or `merge`; `code` is a reason
code from the generated list (`data/lineage/reason-codes.tsv`) whose
declared effect matches the event, and `params` its per-row detail.
`successor` is set on a merge only, so a merged SID arriving on the
wire can still resolve; a retired SID with none resolves to nothing and
wire consumers skip it gracefully. Allocation leaves `build_version` empty:
no branch can know the release a row ships in, and git history gives the
commit that added it. Older rows state the release their build stood on,
and stay as written. Rows from before allocation wrote
this file carry `historical` codes (`allocation.legacy.*`), one per
legacy cause, never mapped onto live ones
([SID events](/scripts/sid/README.md#sid-events)).

**Two kinds of merge, and they pick different survivors.** A merge
under [§ 6.1](#61-procedure) reconciles Gaia ids across a data release, and its
survivor is the lowest (oldest) SID — the ids being reconciled are
interchangeable, so the oldest is the stable choice. A merge under
[§ 4.3](#43-ledger--datasidledgertsv) joins two same-as classes the pipeline itself found to name one
star, and there the survivor is the one whose canonical key ranks
highest on the [§ 4.2](#42-canonical-key--stability-first) ladder, regardless of which integer is lower:
a **classical designation** — HD, HIP, HR, GJ — over a `gaia_*` key,
and a `gaia_*` key over a `synth:` one. Only between keys of one rank
(two `gaia_*` keys, two `synth:` keys) does the oldest SID survive. A
classical key is stable across Gaia releases where a `gaia_dr3:` key is
not, and a Gaia source outlives the WDS lettering a `synth:` key is
minted from, so retiring the higher side would hand the object's
identity to the id most likely to move next. SID
310477 retiring in favour of the higher 310625 (HD 2880 / HIP 2533)
is the case to read: eight Gaia-keyed rows AT-HYG carried beside
their own HIP record merged onto it when the manifest began deriving
its binding.

Where BOTH keys are classical the [§ 4.2](#42-canonical-key--stability-first) ladder decides, because the
merged record has exactly one canonical key and the surviving ledger
row must be the one carrying it — otherwise the ledger holds a
`canonical_key` no record keys on. SID 368276 (`hd:2094`) retiring in
favour of 182562 (`hip:1997`) is that case: the primaries admitted
HD 2094 as a row of its own beside the HIP record it names, and the
label merge moving onto the derived binding put the designation back
on that record.

A merge under [§ 4.3](#43-ledger--datasidledgertsv) reaches the build two ways. **One record comes to
carry the keys of two SIDs in service** — the derived binding moving a
Gaia source onto the classically-keyed record it belongs to, the label
merge moving an HD onto the HIP record it names, a curated same-as edge
— and the same-as class is itself the decision: allocation merges the
SID the ladder loses into the one it keeps, under
`allocation.merged.same-class`, whichever stage moved the key, keyed on the
record carrying the losing key or, where only a curated same-as edge brings
it into the class, on that edge (`sameas:<a>|<b>`). Or a stage
decides the merge itself: promotion adopting a record as the component it names, or a pair
primary resolving to a record that carries its own HIP, Gaia source or
synthetic key (`promotion.pair-anchor.own-star`). A stage's decision on the losing
SID outranks the class: a merge into another record, or a retire or
park while its key still names a record in service, fails the
allocation.

A `reinstate` is the reverse operation for a retired object that
reappears — a pipeline refinement restores an honestly-derived record
for a component an earlier gate had dropped, or a retirement proves to
have been a presence fluctuation misfiled as an identity event.

A sid's effective state is decided by **counting**: out of service iff
it has strictly more `retire` and `merge` events than `reinstate`
events. Structural validation walks the file in order and refuses a
removal of a SID already out or a reinstate of one in service. A
reinstated object resumes its
**original sid** — old wire refs resolve again — which is the whole
point of reinstating rather than minting: identity is continuous
across a presence gap. Never reinstate a sid whose object came back
under a *different* identity; that is a bridge/merge ([§ 5](#5-synthetic-key-churn-wds-re-subdivision), [§ 6.1](#61-procedure)).

`data/sid/ledger-head.json` (regular git, tiny) pins the frozen
state: `{ "rows": N, "max_sid": M, "sha256": "…" }` for the ledger
and the same triple for events. It is
rewritten mechanically by every allocation.

The registry is **partitioned by allocating step**: `ledger.tsv`,
`events.tsv` and `ledger-head.json` hold the catalogue's namespaces,
and each sibling namespace (`cloud:`, `lg:`) has its own `ledger-<ns>.tsv`,
`events-<ns>.tsv` and `ledger-head-<ns>.json`, written by its stamp alone.
"Dense" and "unique" above hold over the union of the ledgers, which is
the one sequence every allocation mints past
([Registry partitions](/scripts/sid/README.md#registry-partitions)).

### 4.4 Allocation

Allocation (`allocate`, `scripts/sid/allocate-pure.ts`) is the **only**
writer of ledger rows and events, and the catalogue build is the minting
step: `build:catalog` allocates its records and the sol and shell lists
in-process before it emits, `build:local-group` allocates the `lg:`
namespace the same way, and `build:clouds` the `cloud:` namespace. Each caller allocates only
its own namespaces:

1. Build the same-as graph (recomputed edges + stored edges) over the
   caller's objects.
2. Resolve every equivalence class against the ledger: a class
   matches if **any** of its designations is, or same-as-reaches, an
   existing canonical key.
3. Unmatched classes mint new rows: next sid past the highest in any
   partition, canonical key by [§ 4.2](#42-canonical-key--stability-first),
   the build's date, and a `mint` event coded by the lineage decision
   that admitted the record. Within one batch, mint order is
   deterministic: catalog record order ([Record order](/src/catalog-format/record/README.md#record-order): figure stars, then bright-first — commonly shared
   objects get short LEB128 encodings), then the sol and shell lists;
   each stamp mints in its artifact's order.
4. Settle every SID in the caller's namespaces that no object keeps any
   more, by the upstream lineage decision on its record
   ([SID events](/scripts/sid/README.md#sid-events)); a SID whose class
   another SID in service keeps merges into it ([§ 4.3](#43-ledger--datasidledgertsv)).
5. Land the caller's partition — its appended ledger, events and head —
   with the step's other outputs.

A failed allocation — an orphan no decision explains, a new object no
stage admits, a stage retiring a SID whose key a record in service still
carries — fails the step before anything lands. Builds stay
deterministic and network-free, and every allocation is a reviewable diff
in the PR that causes it.

An object that disappears from a build because a stage **parks** it
(catalogue cut, unplaceable distance, a component nothing measured a place
for) keeps its ledger row with no event
— the sid is simply absent from the artifacts, and if the object returns
it resolves to the same SID. A park outranks a retire on the same SID.
Retirement ([§ 4.3](#43-ledger--datasidledgertsv)) follows only from a stage decision with a retire
or merge effect, an identity-level event. A retired class that reappears
is reinstated ([§ 4.3](#43-ledger--datasidledgertsv)) under the code of the decision that admitted
it, never re-minted.

### 4.5 CI guard

`tests/sid-ledger-guard.test.ts` (B1), modelled on the build-counts
snapshot gate but deliberately stricter:

1. **Structural** (always runs): over the union of the partitions'
   ledgers, sids unique, strictly ascending,
   dense from 1 through max; canonical keys unique and
   grammar-valid ([§ 3](#3-designation-namespaces)); kind in enum; sid 0 absent;
   each ledger ascending and keyed only in its own partition's
   namespaces, each events file naming only its own sids (a merge's successor included, so a merge never crosses partitions); every
   partition's head exactly matches a recomputation over its
   working files.
2. **Append-only** (runs when a git base is resolvable, i.e. CI's
   `build-catalog` and any local checkout with `origin/main`; skips
   otherwise): read the *base* head file
   via `git show <merge-base>:data/sid/ledger-head.json` — it is
   regular git, so no LFS smudge is needed (likewise each sibling
   partition's head) — then assert each partition's working ledger's
   first `base.rows` lines hash to `base.sha256` (a partition with no
   base head freezes none; a base with no sibling head at all
   predates the partitions, and its catalogue head is checked against
   the sid-ordered union instead)
   (prefix-frozen ⇒ no row was edited, deleted, or reordered) and
   every appended ledger row has `sid > base.max_sid`. Events get
   the same prefix-frozen check but no sid-monotonicity — a new
   event may legitimately name an old sid.
3. There is **no `UPDATE_*` escape hatch** for the frozen prefix.
   Appends need no override (always legal); a prefix rewrite is a
   never-event that requires editing the guard test itself in the
   same PR with explicit user sign-off. This is intentionally heavier
   than `UPDATE_SNAPSHOTS=1` — build counts describe a build,
   the ledger IS the identity contract.

The guard runs in `build-catalog`'s full vitest, with real LFS content
and full history (`.github/workflows/test.yml`; LFS objects come from the
shared Actions cache, `.github/actions/lfs-cache`), where a skip fails the
step; in the bare `test` job it sees an LFS pointer stub and self-skips.

The guard protects the ledger *file*; CI protects its *consistency with
the build* by diffing it: the catalogue stage fails when `build:catalog`
appends a row or event the PR did not commit, and a `git diff
--exit-code -- data/sid` after `build:data` does the same for the
stamps. An object-set change (a Stage-5 filter dropping pairs, a WDS
re-lettering) therefore cannot land without its allocation, its coded
removal or its bridge in the same PR, so main's ledger ⟷ artifact state
is always clean and any churn a working branch surfaces is attributable
to that branch alone.

## 5. Synthetic-key churn (WDS re-subdivision)

WDS re-pairing renames components (`Aa,Ab` → `Aa1,2` and similar), so
a `synth:<wds>-<comp>` designation can vanish from one WDS drop to
the next while the physical object persists. This is an active
failure mode, not a hypothetical.

**Ownership pin:** all synth-SID reconciliation lives in allocation
(`scripts/sid/`); the binaries pipeline allocates no SID. A ledger row
whose canonical `synth:` key is absent from the build is settled by
promotion's decision on the `multiples.tsv` row that would carry that
key — a component promotion drops retires under that row's code — or, for
a component every pair of which Stage 5 rejected as optical, by that
rejection, which the binaries pairs stage records with the component's key,
as it does a kept pair nothing places, whose components park
([Ownership pin](/scripts/sid/README.md#ownership-pin--synth-churn-resolves-here)). A key
no stage records has no decision, so the build **fails closed**, and
resolution is one of:

- **Bridge** — one line in `sameas-overrides.tsv`,
  `synth:04357+1010-Aa,Ab` = `synth:04357+1010-Aa1,2` (same physical
  object, re-lettered), or
- **A coded decision** in the stage that dropped the component, when it
  genuinely dissolved (e.g. an unresolved aggregate that stopped being
  promoted) — the `retire` event then follows from it.

The guard ([§ 4.5](#45-ci-guard)) plus this fail-closed detection means a WDS refresh
can never silently re-point a synth-keyed SID at a different star.

## 6. Gaia data-release reconciliation

Gaia source_ids are **not stable across data releases**. Mitigation
is structural, then procedural:

- **Structural (39% of ledger rows on 2026-10-28):** every class holding a
  non-Gaia stable designation (hip/hd/hr/gl/synth/sol buckets in
  [§ 4.2](#42-canonical-key--stability-first)) has **zero SID churn by construction** — the SID is pinned
  by the stable key; a DR bump merely attaches the new `gaia_dr4:`
  designation via the recomputed intra-release cross-walks
  ([Refreshing data when DR4 lands](/scripts/refresh/README.md#refreshing-data-when-dr4-lands)).
- **Procedural (the `gaia_*`-keyed rows: 600,304 of 984,015, 61%, on
  2026-10-28; `pnpm run sid:risk-set` prints the current non-retired
  count):** carried
  forward via Gaia's official neighbourhood cross-match table for the
  transition (DR2→DR3: `gaiadr3.dr2_neighbourhood`; DPAC publishes
  the analogue for each release).

### 6.1 Procedure

Per DR bump. The classifier + risk-set exporter are B1 deliverables;
running them is a refresh-time task alongside
[Refreshing data when DR4 lands](/scripts/refresh/README.md#refreshing-data-when-dr4-lands).

1. Extract the at-risk canonical keys: the ledger rows whose key
   namespace is `gaia_*`.
2. Pull the official cross-match rows for those ids
   (`refresh:gaia-dr2-neighbourhood` is the DR2→DR3 instance; the DR4
   transition re-points table + request).
3. Classify each at-risk id by its candidate rows in the new release:

| Class | Rule | Action |
| --- | --- | --- |
| **carried 1:1** | exactly one candidate within `ACCEPT_MAS = 400` | append bridge edge `gaia_dr3:X = gaia_dr4:Y` to `bridges/` |
| **contested** | ≥2 candidates within 400 mas | manual review queue; resolve to bridge / split |
| **split** | one old id accepted by ≥2 new ids | SID survives on the photometrically dominant component (smallest \|Δmag\|; tie → smallest angular distance); siblings mint new SIDs |
| **merge** | ≥2 old ledger-bearing ids map to one new id | survivor = lowest (oldest) SID; others get a `merge` event with `successor` = survivor. Scoped to the Gaia ids this procedure reconciles — a pipeline-found merge between a Gaia-keyed and a classically-keyed class keeps the classical one instead ([§ 4.3](#43-ledger--datasidledgertsv)) |
| **dropped** | no candidate within 400 mas | review (PM-propagation flag, Δmag, sky region); unrecoverable → **parked**: ledger row kept, no bridge, resolves to nothing until a future designation re-links it |

4. Additionally flag accepted matches with `|Δmag| > 1` for review
   (12 such in the dry run) — a same-position much-brighter source is
   a possible mis-match.
5. Emit a **churn diff report** (counts per class + per-object lines
   for everything non-1:1) committed alongside the bridge file and
   reviewed before merge.

Retired/parked SIDs never reuse their integer; wire refs to them
degrade gracefully ([§ 8](#8-runtime-resolver-b4), [§ 9.4](#94-migration-semantics--exact-table)).

### 6.2 DR2→DR3 dry run (measured 2026-07-07)

Methodology: the risk set was derived from the built artifacts —
records with a Gaia source_id, no HIP (`catalog.bin`), no HD/HR/GJ
(`search-index.json`), excluding synthetic companions and Sol —
snapshotted to `data/gaia/gaia_dr2_neighbourhood_request.tsv`
(5,085 ids; B1 formalises the exporter). `pnpm run
refresh:gaia-dr2-neighbourhood` pulled all `dr2_neighbourhood` rows
for those DR3 ids (5,912 rows; `angular_distance` is in **mas**),
committed as `data/gaia/gaia_dr2_neighbourhood.tsv`. Classification
per [§ 6.1](#61-procedure) with `ACCEPT_MAS = 400`.

| Class | Count | % of risk set |
| --- | --- | --- |
| carried 1:1 (unique ≤ 400 mas) | 4,852 | 95.42 |
| — of which same source_id kept | 4,469 | 92.11% *of accepted* |
| — match distance p50 / p90 / p99 / max (mas) | 0.2 / 2.5 / 108.2 / 375.9 | |
| — accepted with \|Δmag\| > 1 (review flag) | 12 | 0.25 |
| contested (≥2 ≤ 400 mas) | 0 | 0.00 |
| split (1 DR2 → 2 DR3, both ours) | 2 DR2 → 4 DR3 | 0.08 |
| dropped: rows but none ≤ 400 mas | 177 | 3.48 |
| dropped: no DR2 antecedent at all | 56 | 1.10 |
| **dropped total** | **233** | **4.58** |

Read-outs:

- **At the 2026-07-06 catalogue (5,085-id risk set), worst-case SID
  churn was 233 objects = 0.072% of the catalogue.** Everything else
  was either structurally immune (98.4%) or carried forward
  mechanically (95.4% of the risk set, zero contested). The risk set
  has since grown with membership (596,944 non-retired ids on
  2026-10-28): at this dry run's 4.58% drop rate, the next transition
  would drop about 27,000.
- 7.9% of *cleanly matched* sources changed source_id anyway
  (383 of 4,852) — direct empirical confirmation that a raw Gaia
  source_id is not a stable wire key, i.e. the SID indirection is
  necessary, not just tidy.
- The dropped tail overstates real churn: DR2→DR3 was the harshest
  transition (full astrometric re-solution), "no antecedent" means
  *new in DR3* (the analogue population in a DR3→DR4 bump becomes
  parked SIDs, which degrade gracefully), and the 177 near-misses
  (nearest candidate 0.4″–1.2″) are exactly what the [§ 6.1](#61-procedure) manual
  review + PM-propagation check exists to recover.

## 7. Storage — sid in every artifact

In-record, not a runtime sidecar:

- **`catalog.bin` (B2):** `sid` uint32 appended to `RECORD_LAYOUT`
  in `catalog-pure.ts`; `BINARY_VERSION` + `MAGIC` bump; writer /
  loader / verify-catalog all index off the layout constants.
  Independent of the `stellata-87y` v7 velocity bump — related-linked;
  whoever lands second re-bumps.
- **`clouds.json` + `local-group.json` (B3):** additive `sid` field
  per object (both already carry stable `id` slugs the ledger keys
  on). No format-version bump: build regenerates artifacts and ledger
  together, and each loader hard-asserts sid presence + uniqueness at
  parse.
- **Sol system (B3):** ledger rows minted from the committed
  `data/sid/sol-objects.tsv` list — `sol:sun`, the `SOL_BODIES` bodies
  (eight majors + Pluto, then the 18 major moons, all `kind=planet`),
  and the five deep-space probes (`kind=probe`). Client-side, a
  hand-written `SOL_OBJECT_SIDS` table in `src/client/solar-system/`
  pins key → sid, with a vitest that imports the ledger and asserts the
  table matches (tests import, never redefine). `sol:sun` is minted
  for the ledger's completeness; Sol's catalog record resolves to the
  same SID through the same-as edge, not a second allocation.
- **Boundary shells:** ledger rows minted from the committed
  `data/sid/shell-objects.tsv` list (`shell:local_bubble`,
  `shell:heliopause`). Client-side, a hand-written `SHELL_OBJECT_SIDS`
  table in `src/client/fresnel-shell/` pins key → sid, with a vitest
  that imports the ledger and asserts the table matches (tests import,
  never redefine). Both shells are generated / curated objects Stellata
  owns (the heliopause has no artifact rows; `local-bubble.bin` carries
  no sid field) — so they mint like the Sol system, not like the
  in-record sibling artifacts.
- **Loader domain (B4):** `loaders/catalog-sid-domain.ts` serves the
  catalogue's sid column as the star domain ([§ 8](#8-runtime-resolver-b4)), indexed lazily over
  the decoded prefix.

## 8. Runtime resolver (B4)

One global resolver built at boot from whatever artifacts attach:

- A **domain** is `{ kind, localIndexOf(sid) → localIndex | null }`
  (plus a reverse `sidOf` for the encoder), declared in a fixed roster
  at resolver construction and then either **attached** when its
  artifact lands or **concluded** absent when it never will: stars
  over `catalog.sid` at catalog load, planets from `SOL_OBJECT_SIDS`
  at boot, boundary shells from `SHELL_OBJECT_SIDS` at boot (both sids
  always known — a shell whose layer is absent still resolves, then
  focus/pin fall through to null), probes over the LOADED roster (a
  probe whose artifact is missing is simply absent from its domain, so
  the remaining probes keep resolving without an index shift), Local
  Group and clouds when their fetches resolve (concluded when the
  artifact is missing) (`src/client/util/sid-resolver/README.md`).
  The star domain attaches on the catalogue's first chunk and states
  itself still **filling** until the last one lands, announcing each
  chunk as it grows
  ([A domain that is still filling](/src/client/util/sid-resolver/README.md#a-domain-that-is-still-filling)).
- `resolveSid(sid)` → `{ kind, localIndex }`, or `pending` while any
  registered-but-unattached or still-filling domain remains, or
  `unknown` once every domain has settled and disclaimed it.
- **Successor following ([§ 9.4](#94-migration-semantics--exact-table)'s last row):** resolution first
  canonicalises through the retired-sid → successor-sid map, derived
  at catalog build time from `events.tsv` — each still-retired SID whose
  last removal is a `merge` maps to its `successor`
  (`sidSuccessorPairs` in `scripts/sid/events-pure.ts`)
  and shipped as the catalog manifest's `sidSuccessors` side-field —
  so a merge-retired SID arriving on the wire resolves to its
  survivor with no extra fetch.
- **Deferred-resolution contract (pin):** applying a URL must never
  block on a late artifact. Unresolved sids from `applyFromUrl`
  register as deferred intents (focus / to / POI); each domain attach,
  and each growth of a filling domain, flushes matching intents; intents for domains that never attach
  (a missing artifact) or sids no domain claims (a URL minted by a newer
  deploy carrying an object type this client doesn't ship) expire
  silently, leaving the rest of the decoded state applied. This is
  the runtime half of wire forward-tolerance.

Scope pin: identity substrate only. Focus behaviour per object type
is unchanged (planets / LG stay hover-only); the POI generalisation
epic (`stellata-o6nx.1`) and per-layer epics consume the resolver —
SIDs minted here make them pure consumers. Runtime identity-API
consolidation (routing today's index-keyed methods through the
resolver) is `stellata-9mm.227`.

## 9. Wire format v4 (B5)

### 9.1 SID ref

One universal encoding replaces all three parallel ref encodings
(`starRefFieldU24` focus/to, `u8CloudField` cloud/toc, HIP-only POI
entries): an **unsigned LEB128 SID** (the varint helpers already in
`url-state.ts`). No type tag on the wire — kind comes from the
resolver. LEB128 from day 1: sids ≤ 16,383 cost 2 bytes, ≤ 2,097,151
cost 3; PGC-scale expansion (> 2^24) changes nothing.

### 9.2 `FIELDS_V4`

`SCHEMA_VERSION = 4`. Changes vs v3, everything else carried
unchanged (vec3 sub-masks, quantised scalars, flags, worldOffset, t):

| Bit | Key | v3 | v4 |
| --- | --- | --- | --- |
| 14 | `focus` | 3-byte tag-bit HIP/index | LEB128 SID (any kind — a cloud focus is just a cloud-kind SID) |
| 15 | `to` | 3-byte tag-bit HIP/index | LEB128 SID |
| 16 | `cloud` | 1-byte cloud index | **retired** — folded into `focus`; do not reuse for ~6 months of deploy overlap |
| 17 | `toc` | 1-byte cloud index | **retired** — folded into `to` |
| 18 | `focusCleared` | zero-byte sentinel | unchanged |
| 19 | `pois` | 1-byte count + 3-byte HIPs | 1-byte count + LEB128 SID each, `POI_MAX_COUNT` cap kept, order preserved |

Default-focus semantics unchanged: Sol focus is encoded by omission;
`focusCleared` stays the explicit third state. Append-only bit policy
continues within v4 (unknown high mask bits are ignored by the
decoder).

### 9.3 Pre-SID formats are retired

v1–v3 carried stars as a HIP or a raw row index and clouds as a row
index, so after any re-sort an index ref named whichever record now sat
in that row. None of those formats decode: `decodeBlob` refuses any
version byte but 4, so a pre-SID link lands at the first-load view with
its address-bar param stripped, never at a partial or guessed focus.

### 9.4 Migration semantics — exact table

What a v4 link meets on a receiver:

| Case | Wire form | Resolution |
| --- | --- | --- |
| v1 / v2 / v3 blob | version byte 1–3 | unsupported version → first-load view, param stripped ([§ 9.3](#93-pre-sid-formats-are-retired)). |
| v4 blob, decoder from an older deploy | version byte = 4 | unknown version → `decodeBlob` throws → first-load view, param stripped. Unavoidable on a SCHEMA_VERSION bump; single-deploy site makes the overlap window short. |
| unknown high mask bits in a v4 blob | — | ignored (forward tolerance for future append-only fields). |
| retired/parked SID arriving in v4 | LEB128 | `merge` event's `successor` set → resolve to successor; else unresolved → deferred intent that expires ([§ 8](#8-runtime-resolver-b4)): the field degrades, the rest of the state applies. |

## 10. Adding a future object type — the recipe

The entire point of the SID: any object added to the model later
plugs into frozen identity with **no wire change and no ledger
migration**.

1. **Pick designation namespace(s)** ([§ 3](#3-designation-namespaces) grammar). Prefer an
   externally stable catalogue id (`pgc`, `ngc`, exoplanet-archive
   names); release-scope it if the upstream re-keys between releases;
   synthetic keys are allowed but adopt the [§ 5](#5-synthetic-key-churn-wds-re-subdivision) bridge-on-churn
   policy from day 1.
2. **Add same-as edges** for cross-catalogue aliases — derived from
   the source's cross-ID columns where possible (recomputed), curated
   lines in `sameas-overrides.tsv` where not.
3. **Allocate the new artifact's objects** in the step that emits it,
   over its own namespace, with an `allocation.mint.*` code for its
   admission — new classes append to the ledger in that build; the CI
   guard enforces append-only automatically.
4. **Carry `sid` in the artifact** (in-record field, like
   clouds/LG/catalog) and register a resolver domain on attach
   ([§ 8](#8-runtime-resolver-b4)) — deferred resolution then covers late/optional loading for
   free.
5. **Declare the kind** in the catalogue interface: [`KINDS`](/src/catalogue-interface/schema/README.md#files), which the
   ledger's `kind` column is checked against, and its detail table, at the
   next minor version ([Versioning](/src/catalogue-interface/schema/README.md#versioning)).
6. **Wire: nothing.** Focus / to / POI fields already carry any-kind
   LEB128 SIDs; older clients degrade per [§ 9.4](#94-migration-semantics--exact-table)'s last rows.

## 11. Acceptance traceability

- **B1 registry substrate** (`stellata-efju.2`): same-as graph +
  boundary [§ 4.1](#41-same-as-equivalence-graph); canonical ladder [§ 4.2](#42-canonical-key--stability-first); ledger + events +
  head files [§ 4.3](#43-ledger--datasidledgertsv); allocation tool [§ 4.4](#44-allocation); CI guard [§ 4.5](#45-ci-guard); synth
  churn detection [§ 5](#5-synthetic-key-churn-wds-re-subdivision); DR-reconciliation classifier + risk-set
  exporter [§ 6.1](#61-procedure)/6.2.
- **B2 catalog sid field** (`stellata-efju.3`): [§ 7](#7-storage--sid-in-every-artifact) catalog.bin +
  in-build allocation [§ 4.4](#44-allocation).
- **B3 sibling artifacts** (`stellata-efju.4`): [§ 7](#7-storage--sid-in-every-artifact) clouds / LG /
  sol-objects + `SOL_OBJECT_SIDS` pin test.
- **B4 runtime resolver** (`stellata-efju.5`): [§ 7](#7-storage--sid-in-every-artifact) loader domain + [§ 8](#8-runtime-resolver-b4)
  (domains, pending/unknown, deferred intents).
- **B5 v4 wire** (`stellata-efju.6`): [§ 9.1](#91-sid-ref)–9.4.
- **POI generalisation** (`stellata-o6nx.1`): consumes [§ 8](#8-runtime-resolver-b4) + [§ 9](#9-wire-format-v4-b5);
  no identity work left in it.
