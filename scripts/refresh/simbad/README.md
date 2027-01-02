# SIMBAD pull plumbing

Reusable building blocks for SIMBAD TAP pulls, so every SIMBAD-anchored
refresh composes the same phases, request keys, corroboration and writer
instead of inlining its own ADQL.

## The TypeScript core

The SIMBAD pulls on the pull runtime's phased pulls
([A phased pull](../pull/README.md#a-phased-pull)): sample, values, sp_type,
the WDS cross-IDs and TYC → HD.

```
simbad-specs-pure.ts        Namespace (parseIdent: suffix, component-lettered
                            with its number and letter, or unparsed), basic
                            columns, bibcoded groups,
                            flux bands, WIDENING_LADDER, GAIA_RELEASES, HD
                            (and HD_LETTERED, its letter kept) and WDS;
                            identKey, simbadMatchKey and replyJoiner (+ test),
                            how a reply joins its request.
simbad-fetch-pure.ts        The four query shapes as phases (resolve, basic,
                            idents, releases, flux; identPhase builds an
                            idents phase over any namespaces) and their
                            fetchers. A
                            suffix answering under two oids is an error; an
                            unparsable id fails the parse ledger's check.
membership-keys-pure.ts     The manifest's request keys, each source_id-keyed
                            row's designations in the same pass, glSuffix, and
                            the value cohort (valueCohort, gaiaCompleteSourceIds).
resolve-membership-pure.ts  Phase A: keys to oids, the widening ladder, the
                            corroboration rule (corroborate), the report.
union-pure.ts               The value-keyed union and its recovered-row sample.
simbad-rows-pure.ts         Written rows (basic columns, then ident and flux
                            blocks, bibcode policy applied) and fill gates.
simbad-fake-pure.ts         An in-memory SIMBAD answering declared phases, as
                            an ask or a TAP transport; an id lookup matches
                            whatever either side's space padding.
simbad-test-fixtures.ts     Manifest-record and fake builders for the suites,
                            and replayedTable: a pull's output run against a
                            fake, which every committed-table replay uses.
*-pure.test.ts              Each module's vitest suite, beside it.
```

## The cohort is two questions, and the manifest answers one

`valueCohort` takes a set of source_ids and returns the [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) value-tier
predicate. The set is `gaiaCompleteSourceIds` over both Gaia 5p tables —
`data/gaia/gaia_dr3_astrometry.tsv` for the primaries' sources and
`data/gaia/gaia_dr3_magnitude_pull.tsv` for the magnitude term's, which the
first does not hold — the ids Gaia states a parallax AND a proper motion AND
a radial velocity for. A row is OUT of the cohort only where that holds
**and** its identity is first-hand too: a `gaia_native` binding (the row is
Gaia's own source), or a `crosswalk_gated` binding plus a TYC or a HIP.
Read off the astrometry table alone, every magnitude-term row looked
incomplete and the cohort was 673,679 rows (measured 2026-11-08); its size
with both tables and `gaia_native` first-hand is in
[The values pull](/data/simbad/README.md#the-values-pull).

**Both halves, because the manifest carries value provenance for neither.**
The predicate this replaced read AT-HYG's `pos_src` / `dist_src` /
`mag_src` / `rv_src` / `pm_src` marks. Nothing in
[Columns](../../catalog/membership/README.md#columns) restates them — the record
build resolves each cascade's tier itself — so an identity-only rebase drops
the exact class [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) retires. Measured: of the 11,050 rows the old
predicate selected, an identity-only predicate covers 5,799 and loses 5,238,
of which **5,135 are `rv_src`-only**. HIP 22255 and HD 150688 are the
other shape — `dist_src=G_R2`, a Gaia DR2 distance the driver swap retired,
on a `crosswalk_gated` binding carrying both printed ids. Reading the value
half off Gaia's own table is what recovers them.

## Two invariants the ADQL depends on

**SIMBAD matches an id whatever its whitespace, and answers in its stored
spelling.** It pads some fields — `TYC 144-1004-1` is stored as
`TYC  144-1004-1`, an HD number right-aligned in seven characters
(`HD  48915B`) — yet `HD48915B`, `HD 48915B` and `HIP  55203B` each find the
stored id (measured on SIMBAD-Harvard, 2026-11-09). It ignores case too:
`CCDM J00023+3257Ab` answers as the stored `CCDM J00023+3257AB` (201 such
asks on 2026-11-14). Anything joining a
returned id back to its request goes through `parseIdent`, or, for an id asked whole, `identKey`, which
drops all whitespace as SIMBAD does but keeps case, so a component letter
differing only in case does not join; keying on the raw returned id silently
loses those rows. `replyJoiner` tells the three cases apart: a key asked,
one equal to an asked key only case-folded (another id than any asked), and
one matching nothing; what a caller does with each is its own rule
([The run](../simbad-wds-xids/README.md#the-run)).
The fake matches the same way (`simbadMatchKey`).

**A suffix is interpolated into an ADQL string literal**, so
`resolveOids` refuses any suffix outside
`[A-Za-z0-9 .+-]` rather than composing a query it cannot quote.

## An id lookup asks fewer ids than an oid query

Looking ids up by their text (`id IN ('Gaia DR3 …', …)`, the resolve phase)
carries `IDENT_LOOKUP_BATCH_SIZE` (100) per query; every query by integer oid
carries `SIMBAD_OID_BATCH_SIZE` (1,000). SIMBAD-Harvard answers 100 text ids in
0.3 to 0.6 s, and 1,000 oids in 0.5 s. Above 100 the time depends on the ids:
most batches of 200 answer as fast, but one of 190 returned its proxy's 504
after 60 s on every try, as did its first 150 ids, while each half of it took
0.4 s (2027-01-02). Such a batch never answers, so a retry cannot pass it.
On 2026-12-30 every batch of 300 or more failed so. It answered 1,000 text ids per query on
2026-11-08, so the limit moves with the service: measure it again before
changing the size. A batch size is no part of a pull's describe, so
changing one stales no record.

## An unbibcoded value never reaches the file

[§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) makes the bibcode the source and SIMBAD only
the index that found it, so a value SIMBAD publishes without one is an
orphan: nothing to cite, nothing to re-pull, nothing a cascade may
defend. `simbadRows` therefore drops the whole quantity — value,
error, quality flag — wherever its `BibcodedGroup`'s bibcode cell is
empty or blank.

Enforced rather than observed: value and bibcode counts happen to be
equal in SIMBAD's basic table today, but SIMBAD is a living database with
no release to pin that to, so `BASIC_BIBCODED_GROUPS` states the pairing
and the writer applies it. The fluxes are where it currently bites — the
`flux` table publishes plenty of bands with no reference at all.

A shell that declares no groups is unaffected, which is why the sp_type
pull is untouched. Admitting an unbibcoded value later is a **re-pull,
not a filter change**, on the same terms as widening the cohort; the
per-run report prints values reached before values shipped so the cost is
never invisible.

## The widening falls through on resolution, not on cell presence

A row's primary key is the first namespace it carries, so a populated
`gaia_source_id` cell keeps it out of every other namespace's request —
**even when SIMBAD's `ident` table has no such id**. `resolveMembershipKeys`
therefore runs a second ladder over the source_ids the Gaia namespace did
not reach, retrying each on the record's own HIP, then TYC, then GJ. Each
rung asks only for what the rungs above left unbound, and the order is the
one [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) gives the no-Gaia tier — both read it off
`WIDENING_LADDER`, and `membershipKeys` partitions the no-Gaia rows by
iterating that same tuple, so the tier and the widening cannot drift apart.

**Read-back does not depend on that order.** A widened row is joinable
because its emitted row carries the asking designation in the namespace
that bound it, so `walkSimbadNamespaces` reaches it whichever rung matches
first — which is what lets the read side order its own walk independently.
The one binding that cannot recover is an object SIMBAD holds two ids for
in the binding namespace: the shipped column is single-valued and
`fetchIdents` keeps the last in id order, so the winner need not
be the id that asked. Pinned rather than assumed away in `simbad-fetch-pure.test.ts`.

**HIP before TYC is load-bearing, not alphabetical.** A TYC names the
Tycho entry, which for a close pair is the system; SIMBAD frequently
splits that into a component-lettered object carrying a coarse PM and no
parallax at all, beside the star's own entry carrying everything. Asking
under HIP first lands on the latter. Measured over the values cohort when
the ladder landed: 67 rows moved off a `HD nnnnnA`-style component entry
onto the star's entry, gaining a parallax on every one, and no row lost
the row it had.

## The union asks every namespace a record reaches

The widening above falls through on RESOLUTION, so it never fires for a row
whose Gaia lookup resolved — onto an object carrying no value. SIMBAD holds
two objects for those stars: a Gaia-keyed one with no `sp_type`, and an
HD/HIP-keyed one that has it (`HD 224738A` beside `HD 224738`, and ~4.7k
more). A ladder that stops at the first BINDING cannot reach them; only a
union over the namespaces the record itself carries can.

`unionUnanswered` runs after the basic-table pull, because the question it asks is
about the VALUE and nothing before Phase B knows it:

1. Walk the manifest. For each row, collect every namespace it can be asked
   under and look each up in Phase A's bindings.
2. A row one bound object answers is done — **`answered` is the common
   case and it costs no request at all**, which is what keeps the pass
   cheap over the whole manifest: on the pull that introduced
   the union, 280,676 of 313,257 rows asked nothing.
3. Otherwise ask the namespaces Phase A never bound. A namespace it DID
   bind is not re-asked: it has answered, with the absence of a value.
4. **Adjudicate every binding.** Each one rests on a designation alone, so
   it goes through the same `corroborate` a widening rung uses, on the same
   terms — [The corroboration rule](#the-corroboration-rule) below. This is the guard the union
   would otherwise have dropped, and it is not decoration: on the pass that
   landed it, it vetoed bindings that would have given 63 records another
   star's spectral type, and so another star's rendered radius.
5. Keep an object only where its value cell is filled. One that answers
   with nothing would add a row saying nothing and — keyed under the same
   identifiers — would collide with one that does.

**The pull unions; the record build orders.** Every namespace that answers
ships its row, and `SIMBAD_NAMESPACE_VALUES` decides which one a record
takes, so nothing in the request may pick a winner between two objects.
That is `stellata-3bsf.31`'s settled rule applied rather than re-decided:
identifiers rank by WHAT THEY NAME, so a GJ (which carries its component
letter) outranks a TYC (which on a close pair names the system), and a
system-blend value can never displace a component one. The union's own
namespace order is therefore not load-bearing — it only decides which rung
spends the request.

## The union adds rows, never a second row under one key

Worth stating because the opposite is the intuitive reading, and a session
acting on it would go looking for a merge that has nothing to merge.
SIMBAD's `ident` table maps an id string to exactly ONE object, so a
designation the union asks under resolves to whichever object holds it — and
if a row already in the pull held that id, the oid is one Phase B already
has and the union adds nothing. It cannot manufacture a second row under a
key. Measured on the committed file, under the read side's own key
normalisation: **no key repeats in any of the four namespaces.**

```bash
python3 - <<'EOF'
import collections, csv
seen = collections.Counter()
with open('data/simbad/simbad_sptype.tsv', newline='') as f:
    for row in csv.DictReader(f, delimiter='\t'):
        for ns in ('hip', 'source_id', 'tyc', 'gj'):
            if row[ns].strip():
                seen[ns, row[ns].strip()] += 1
print(sum(1 for n in seen.values() if n > 1), 'repeated keys')
EOF
```

What the union DOES change is the shape space: two objects for one star both
reach the pull, under different keys. So `indexSimbadRow`'s duplicate
callback is a resolver rather than a fault — the sp_type index keeps
whichever row states a type and throws only where both do. That decides
nothing today; it is what a pull that did emit two rows for one key would
merge through instead of failing.

## The corroboration rule

Shared by the widening ladder and the union — `corroborate` in
`resolve-membership-pure.ts`, one implementation, because both make the same kind of claim.
A binding made on a designation alone needs evidence before it may attach a
value, whether that value is rv / parallax / PM / coordinates or a spectral
type. It reads **every Gaia release SIMBAD keys a cross-ID under**, not DR3
alone, and returns one of three verdicts per binding:

- **Corroborated** — SIMBAD holds the asking id itself, under any release.
  This is what reaches a membership cell carrying a **DR2 id in the DR3
  column**: the Gaia namespace misses, SIMBAD's DR3 id for the object
  differs, and reading that difference as "these are different stars"
  would be wrong — it is a disagreement about the release
  (the `simbad_dr2_object` rows of
  `data/membership/binding-review-dispositions.tsv`).
- **Vetoed** — SIMBAD holds a DR3 id and it is not the asking one. Only
  DR3 can contradict: each release numbers the same star differently, so a
  differing DR2 id is no evidence either way.
- **Uncorroborated** — **no DR3 id to contradict it**, so the binding stands
  unverified. Kept and reported per pull, never silent. Because only DR3
  contradicts, this bucket admits an object holding a *differing* DR2 or DR1
  id as well as one holding no Gaia id at all — the two are the same amount
  of evidence, which is the whole point of the rule above, so the count does
  not separate them.

**A designation two source_ids both claim** has no single asking id, and the
two callers part company on it — the same fact, two different stakes. The
widening **drops** it before the request: that binding is the row's only
route to a value, so an unadjudicable one is worth nothing. The union
**keeps** it, uncorroborated: nothing can contradict an id that was never
singular, and adjudicating against an arbitrary one of the claimants would
veto on a coin toss. One membership designation is in this position (`GJ 277A`).

## Why the union asks no Gaia rung

`UNION_NAMESPACES` is `WIDENING_LADDER` — HIP, TYC, GJ — and deliberately
not Gaia. A source_id reaches the union only when Phase A's Gaia lookup
failed to RESOLVE it, so asking again puts the same id to the same `ident`
table for the same answer: ~3.3k ids asked again, no recovery possible. The distinction the pass has to hold is between "asked, and
answered with no such object" and "never asked" — the first is Phase A's
job and is finished; only the second is the union's.

## Used by

- [`refresh:simbad-sptype`](../simbad-sptype/README.md) — per-source `sp_type` /
  `sp_qual` / `sp_bibcode` / `otype` + cross-IDs, over the whole manifest.
- [`refresh:simbad-values`](../simbad-values/README.md) — bibcoded rv / parallax /
  PM / coordinates + B/V fluxes, over the [§ 5](/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers) value cohort.
- [`refresh:simbad-wds-xids`](../simbad-wds-xids/README.md) — per-WDS-component
  (Gaia DR3, HIP) cross-IDs: WDS-id → SIMBAD oid, an HD / CCDM / HIP alias
  cascade, curated overrides, then cross-IDs; taking `resolveOids`,
  `fetchBasic` and `identPhase`.
- [`refresh:simbad-tyc-hd`](../simbad-tyc-hd/README.md) — SIMBAD's HD
  attribution per Tycho-2 entry, keyed on TYC: `resolveOids`, then
  `fetchIdentSets` over `HD_LETTERED`, then `fetchBasic`. It asks for every
  HD an object holds: one holding two is the ambiguity a consumer is asking
  about, and the single-valued `fetchIdents` would pick a winner and hide it.

`refresh:simbad` ([`../simbad-sample/`](../simbad-sample/README.md)) asks its
own whole-table bins and takes its HIP and Gaia ids through `fetchIdents`
here. New SIMBAD pulls compose the modules here instead of inlining their
own ADQL.
