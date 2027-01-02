# SID registry — frozen object-identity ledger

Committed home of the Stellata ID (SID) registry: the append-only
ledger that freezes one dense integer per physical object, plus the
stored same-as edges that can't be recomputed from other `data/`
inputs. Full design — identity model, canonical-key ladder,
allocation, CI guard, Gaia DR reconciliation, v4 wire — in
[`docs/sid.md`](../../docs/sid.md); this README is the file roster.

Unlike every sibling `data/` folder, this is **not** frozen external
data: the ledger is Stellata's own identity contract. It grows by
append only and its frozen
prefix is CI-guarded — see [§ 4.5](/docs/sid.md#45-ci-guard) for what the guard
enforces and why there is no `UPDATE_*` escape hatch.

## Files

The ledger, events and head come in one set per allocating step
([Registry partitions](../../scripts/sid/README.md#registry-partitions)):
the unsuffixed set is `pnpm run build:catalog`'s (every namespace but
`cloud:` and `lg:`), and `-cloud` / `-lg` are the clouds and Local Group
stamps'. SIDs are one dense sequence across all three.

```
ledger.tsv              sid → canonical_key → kind → first_seen.
                        Append-only, sorted by sid, LFS. The -cloud /
                        -lg ledgers are small and regular git.
events.tsv              sid → date → event (mint | retire | reinstate |
                        merge) → code → params → successor →
                        build_version, empty on every row allocation
                        now writes. Append-only; written by
                        allocation alone. Retired sids are never reused;
                        a reinstate cancels one retire or merge
                        (/docs/sid.md#43-ledger--datasidledgertsv counting semantics), so a
                        reappeared object resumes its original sid.
ledger-head.json        { rows, max_sid, sha256 } snapshot of the
                        ledger / events frozen state; regular git so the CI guard can read
                        the merge-base version without LFS. Rewritten
                        mechanically by every allocation.
                        The sha256 covers the data lines only (each
                        LF-terminated); the header line is pinned
                        structurally by the guard instead.
sameas-overrides.tsv    Curated same-as edges (a → b, fault, note;
                        /data/errata/README.md#the-fault-column):
                        cross-catalogue merges, synth re-subdivision
                        bridges (/docs/sid.md#5-synthetic-key-churn-wds-re-subdivision), slug-rename bridges,
                        and designation-renumbering bridges (CNS5 moving
                        Gl 157.1 into the GJ 9xxx block, or lettering
                        GJ 3196 as its pair's component B) — the shape
                        where a record's canonical key is renamed rather
                        than the object changing; and a companion's synth key
                        to the HD of the record it is, which promotion then
                        mints once (/scripts/catalog/parse/README.md#per-row-pipeline).
                        Regular git, hand-edited.
sol-objects.tsv         The sol: namespace mint list (key → kind):
                        sun + eight majors + Pluto + the 18 major moons
                        (moons reuse kind=planet) + the five deep-space
                        probes (kind=probe). Scoped by system
                        membership, not object class — /docs/sid.md#3-designation-namespaces.
                        Client pin in
                        src/client/solar-system/sol-object-sids.ts.
shell-objects.tsv       The shell: namespace mint list (key → kind):
                        local_bubble + heliopause (kind=shell). Boundary
                        shells Stellata generates/curates; client pin in
                        src/client/fresnel-shell/shell-object-sids.ts.
bridges/<from>_<to>.tsv Machine-generated cross-release Gaia bridges
                        (/docs/sid.md#6-gaia-data-release-reconciliation), human-reviewed per DR bump.
                        Own README; the folder is always present, so
                        every SID read lists it.
```

Tooling (allocation, risk-set export, DR reconciliation) lives in
[`scripts/sid/`](../../scripts/sid/README.md) — including the
ambiguous-designation drop policy that decides which designations may
key a ledger row.

Derived-edge inputs (gaia↔hip cross-walks, manifest co-designations,
`multiples.tsv` synth keys, `simbad_wds_xids.tsv`) live in their own
source folders and are recomputed each allocation run, never stored
here — [§ 4.1](/docs/sid.md#41-same-as-equivalence-graph) carries the recompute-vs-store boundary.
