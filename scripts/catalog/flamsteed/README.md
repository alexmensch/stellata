# Flamsteed numbers — which one a star carries

A Flamsteed number belongs to the star Flamsteed catalogued, and the lists that
print the numbers disagree with him and each other on some. This folder is the one rule over
them. `build:membership` asks it for every record, and the manifest's `flam`
cell carries the answer with its constellation (`37 Psc`), so nothing downstream
decides it again. Why his own catalogue decides, and which stars that moves from
common usage:
[Flamsteed numbers](/docs/convention-deviations.md#flamsteed-numbers-name-the-star-flamsteed-catalogued).

## Files in this area

```
scripts/catalog/flamsteed/
  flamsteed-pure.ts (+ test)      flamsteedIndex: a star's number by its HD and
                                  HIP, and the numbers refused. The test pins
                                  which printed numbers the committed tables
                                  overrule. Pure.
  flamsteed-text-pure.ts          flamsteedText / parseFlamsteed, the
                                  designation's one text form. Pure.
  wagman-pure.ts (+ test)         The parsers of Flamsteed's own catalogue, and
  wagman-source.ts                flamsteedCatalogue, which reads the HR numbers
                                  it prints as HD through V/50. Data and
                                  provenance: /data/flamsteed/README.md.
  flamsteed-refusals-pure.ts      The refused numbers on catalogue stars as
                                  ledger rows. Pure; tested through
                                  ../membership/membership-manifest-pure.test.ts.
  flamsteed-refusals-tsv.ts       FLAMSTEED_REFUSAL_LEDGER, their codec.
  flamsteed-fixture.ts            An IAU-list row and a small catalogue, for
                                  unit tests.
```

## The rule

The first source that gives the star a number wins:

1. **Flamsteed's catalogue**, as [Wagman 1987](/data/papers/index.md#wagman1987)
   identifies the numbers the Bright Star Catalogue lacks.
2. **The IAU WGSN list**, the naming authority
   ([§ 2](/docs/star-naming.md#2-authority--one-source-approves-names-everything-else-compiles-them)).
3. **IV/27A** ([Kostjuk 2002](/data/papers/index.md#kostjuk2002)).
4. **SIMBAD**'s `* NN Con` idents.

<!-- count:membership-manifest/membership.flamsteed.wagman -->375<!-- /count --> records take the paper's, <!-- count:membership-manifest/membership.flamsteed.wgsn -->1,384<!-- /count --> the IAU list's,
<!-- count:membership-manifest/membership.flamsteed.iv27a -->1,166<!-- /count --> IV/27A's and <!-- count:membership-manifest/membership.flamsteed.simbad -->2<!-- /count --> SIMBAD's (`membership.flamsteed.*`).

**His catalogue also says which numbers exist**, whoever prints them. A number
past his count for the constellation is another catalogue's: SIMBAD writes every
numbered designation as `* NN Con`, and IV/27A's Flamsteed column holds numbers
the IAU list gives as Gould's. One he gave a place where no star is names nothing.

**A number one source puts on a star is refused to any other star below it.** A
source that puts the number on that star *and* on its companion keeps both: the
stars of a pair share the number, and a list naming one of them does not deny it
to the other. 47 Oph shows the difference: IV/27A puts it on one star only, and
the paper on another.

A star one source gives two numbers fails the build: nothing ranks them.

## Matching a star

By any HD the record answers to, aliases included, or by HIP. Hipparcos resolved a close pair as one star, so a row's HIP can
reach its companion, which carries the same number.

## The refused numbers

`data/membership/flamsteed-refusals.tsv` is every number the rule refuses on a
star whose HIP or HD names a catalogue record: its `source`, its keys, the
designation, the reason and the evidence. <!-- count:membership-manifest/flamsteedRefusals -->117<!-- /count --> rows (`flamsteedRefusals`).

| `reason` | The number |
|---|---|
| `past_count` | is past his count for the constellation |
| `no_star` | names no star: a nebula, a planet, a nova, or an empty place |
| `another_star` | is another star's, by a source above |
| `second_number` | is his second for a star he catalogued twice |
| `outranked` | is not the one a source above gives the star |

A lower source repeating a `second_number` on its star adds no row. `build:membership` writes
the file on every run, so a re-pull that moves a row shows in CI's
regenerate-and-diff.
