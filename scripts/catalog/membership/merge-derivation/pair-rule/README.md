# The pair rule — which entry of a resolved pair a HIP's record sits on

Tycho-2 gives one HIP to both entries of a pair it resolves. This decides the
entry the HIP's record sits on, and queues what no witness names. `placeHips`
([Placing a HIP](../../seeding/README.md#placing-a-hip)) applies it.

## Files in this area

```
scripts/catalog/membership/merge-derivation/pair-rule/
  pair-rule-pure.ts (+ test)  pairLinksFrom (Tycho-2's HIP column inverted,
                              HIP2's position witness, and the link tables of
                              ../../../spine/association-audit-pure.ts),
                              pairOwner, the rule, and pairRuleTycs, every
                              entry a pair can put a HIP on. Pure.
```

## Connected is not unique — the pair rule

Tycho-2's own `hip` column gives one HIP to **two** entries of a resolved pair,
so its links alone do not say which entry is the HIP's star.

**The pair rule, the owner's (2026-11-14, reordered 2026-12-13): HIP2's
position decides, else Gaia, else review.** A HIP means what Hipparcos
measured ([§ 9](/docs/catalog-driver.md#9-testing-a-proposed-identifier-rule-before-building-it)),
so the entry HIP2's position falls on alone takes the HIP and its HD
([The positional witness](../../positional-witness/README.md#the-two-witnesses),
`positionWitness` in `PairLinks`). Where the position names no single entry —
it falls on none or on both, or HIP2 gives the HIP no position — the entry
whose Gaia TYC cross-match names the same source as the HIP's own cross-match
takes it. Where neither names one entry — no HIP source, a HIP source on no
entry or on more than one — the row is queued with the entries and the
reason, and the HIP's record ships on no entry while it waits.
Where both name one entry they disagree on 21 pairs, measured 2026-12-13
(HIP 28504, 31065, 93461 among them): HIP2's position lands within 0.035″ of
one entry, and Gaia's HIP cross-match sits 0.37–1.46″ from HIP2's position,
mostly on a source with no proper motion — the companion.
IV/25's HD link does not vote: on a pair Tycho-2 resolved, an HD names a
photographic blend, while the two cross-matches are positional fits to each
star.

A HIP on its entry takes the entry's own HD, HR, position, V and proper motion.
The pair's other entry is a record of its own where IV/25 gives it an HD
([The additions](../../additions/README.md)). Where Gaia placed the HIP, the
entry must also bind the source that placed it: if the binding gates refuse it,
Gaia's cross-match and Gaia's brightness contradict each other and the pair is
queued as `gate_refused`
([Both gates weigh every candidate](../../binding/README.md#both-gates-weigh-every-candidate)).

### SIMBAD's name for the entry

A HIP on the wrong entry of a pair ships its sibling's HD, so
`../../membership-manifest-gate.test.ts` holds each record the rule, a
disposition or a ruling placed to SIMBAD's TYC → HD answer for its entry, and
fails on a new one it contradicts. Six are pinned, by HIP, each a close pair
whose HDs IV/25 and SIMBAD give differently; which star each number names is
`stellata-hooj.46.4.1`'s to decide from the HD catalogue's own magnitudes. A
failure on another HIP is a misplaced record to review, never a name to add.

## The pair-review queue

`data/membership/pair-review.tsv`, keyed on the record's five identifier cells,
one row per HIP the pair rule names no owner for: `entries`, every Tycho-2
entry naming the HIP, and `reason` — `unwitnessed` (no HIP source and no one
entry by position), `no_entry_matches` or `several_match` (the entries whose
Gaia source is the HIP's), or `gate_refused` (above). It is a view of the `seed.hip.queued.*` lineage rows
over the roster's records.

## Disposing a queued pair

`data/membership/pair-review-dispositions.tsv` is hand-written and read by
`build:membership`, which never writes it: `hip`, `entries` (the queue row's,
restated), `keep_entry`, `basis`,
[`fault`](/data/errata/README.md#the-fault-column) and `evidence`, the shape of the binding
queue's dispositions ([A disposition is the authority](../../binding/README.md#a-disposition-is-the-authority-wherever-one-keys-a-row))
with a closed `basis` set of its own (`PAIR_DISPOSITION_BASES`):
`tycho2_photometry` and `hip2_position`, both recomputed below, and
`pair_component` (the HIP names the unresolved system; which entry carries it
rests on the evidence alone).
A disposition is the authority: the HIP sits on `keep_entry`, whatever the rule
would say (`seed.hip.disposed`). The build fails on a disposition whose
`entries` no longer match the pair, so a Tycho-2 change reopens the review, and
on a HIP I/239 does not list.

**`tycho2_photometry` is recomputed, not taken on trust.** A disposition on
that basis keeps the entry whose `VT` is nearest Hipparcos's printed V for the
HIP, and `requireWitnessedKeeps` fails the build where it does not, where
the two nearest tie, or where either magnitude is missing. It reads `VT`, not
the Johnson V the printed-V cascade reduces from `BT` and `VT`: Tycho-2 prints
no `BT` for the fainter entry of most close pairs, and a ranking of two
entries against one V needs no colour term. It settles the pairs neither Gaia nor HIP2's position can: two
Tycho-2 entries closer together than Hipparcos's position can separate, or a
resolved pair Gaia names no source for.

**`hip2_position` is recomputed too.** A disposition on that basis keeps the
entry HIP2's carried position falls on alone, inside the Hipparcos tolerance
([The two witnesses](../../positional-witness/README.md#the-two-witnesses)), and
`requireWitnessedKeeps` fails the build where the witness returns `none`,
`several`, another entry, or nothing to carry. The rule names the same entry; what
the disposition adds is that the pair's entries are two stars with names of
their own (below).

**A position on one entry alone outranks photometry** (the owner's,
2026-11-18). `requireWitnessedKeeps` asks HIP2's position of every
`tycho2_photometry` disposition too, and fails one whose position matches the
other entry alone; a `several`, `none` or uncarried position leaves
photometry to decide. Where the two agree the disposition takes
`tycho2_photometry`; where the position names the entry photometry does not
favour, it takes `hip2_position` — HIP 3885, whose `VT` offsets favour
the other entry by 0.009 mag against a Hipparcos V that blends both.

**A disposition onto a star with its own HD moves only the HIP.** Where IV/25
gives both entries HDs, none shared, the inherited roster's line stays with the
other entry's star, which keeps its labels, and the HIP's record is an addition
([Which seed a line takes](../../seeding/README.md#which-seed-a-line-takes)). The
addition then carries the HIP's SID key, so the SID follows the HIP
([§ 4.3](/docs/sid.md#43-ledger--datasidledgertsv)). HIP 3885 (65 Psc), 83608
(μ Dra), 84405 (36 Oph) and 110778 (53 Aqr) are the four: 36 Oph A keeps
Gl 663A and Guniibuu, and B takes the HIP.
