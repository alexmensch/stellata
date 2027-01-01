# Flamsteed numbers — which one a star carries

Three sources print Flamsteed numbers and none says which of them are
Flamsteed's. This folder is the one rule over all three. `build:membership`
asks it for every record, and the manifest's `flam` cell carries the answer
with its constellation (`37 Psc`), so nothing downstream decides it again.

## Files in this area

```
scripts/catalog/flamsteed/
  flamsteed-pure.ts (+ test)      flamsteedIndex: a star's number by its HD and
                                  HIP, and the numbers refused. flamsteedText /
                                  parseFlamsteed, the designation's one text
                                  form. The test pins the run below over the
                                  committed tables. Pure.
  flamsteed-refusals-pure.ts      The refused numbers on catalogue stars as
                                  ledger rows. Pure; tested through
                                  ../membership/membership-manifest-pure.test.ts.
  flamsteed-refusals-tsv.ts       FLAMSTEED_REFUSAL_LEDGER, their codec.
  flamsteed-fixture.ts            An IAU-list row, for unit tests.
```

## The rule

The first source that gives the star a number wins:

1. **The IAU WGSN list** — the naming authority
   ([§ 2](/docs/star-naming.md#2-authority--one-source-approves-names-everything-else-compiles-them)).
   Its numbers always count, less a printed cell other sources refute
   (`data/iau-wgsn/wgsn_nec_corrections.tsv`: 47 Oph).
2. **IV/27A** ([Kostjuk 2002](/data/papers/index.md#kostjuk2002)), inside the
   constellation's unbroken run.
3. **SIMBAD**'s `* NN Con` idents, inside the run, where neither source above
   gives that number to any star.

<!-- count:membership-manifest/membership.flamsteed.wgsn -->1,484<!-- /count --> records take the IAU list's, <!-- count:membership-manifest/membership.flamsteed.iv27a -->1,276<!-- /count --> IV/27A's and
<!-- count:membership-manifest/membership.flamsteed.simbad -->169<!-- /count --> SIMBAD's (`membership.flamsteed.*`).

A star SIMBAD alone gives two numbers fails the build: nothing ranks them. One
it numbers in two constellations while a source above gives one (β Tau, `112 Tau`
and `23 Aur`) takes that one.

## The unbroken run

SIMBAD writes every numbered designation as `* NN Con` whatever catalogue the
number is from, and IV/27A's own Flamsteed column holds numbers the IAU list
gives as Gould's: 171 in Puppis is `171 G. Pup` there. What separates them is the
sequence. The IAU list's and IV/27A's numbers run up from 1 in each constellation
Flamsteed numbered with no gap wider than `MAX_RUN_GAP` (9), and the numbers past
the first wider gap are the doubtful ones: Puppis runs to 22, then jumps to 140.

- **The limit is not finely placed.** The widest gap inside a run is 9 and the
  narrowest that ends one is 13 (Cas 55 → 68, Eri 69 → 82), so any limit from 9
  to 12 gives the same runs; the test holds that.
- **Sky order agrees.** Flamsteed numbers ascend with right ascension inside a
  constellation. At the 1690 equinox 2,624 of the 2,673 IAU-list
  and IV/27A numbers with a HIP2 position sit between their neighbours to within
  15′, and so do 114 of the 116 numbers SIMBAD alone gives a star AT-HYG also
  numbered; the other two miss by under 20′ (measured 2027-01-01).
- **It errs toward refusing.** `51 Lib` on ξ Sco is one past the run's end at 50.
  Classifying the refused numbers against a published edition is
  `stellata-hooj.46.3`.

## Matching a star

By HD wherever the record and the row both carry one, and by HIP only where one
of them has none. Hipparcos resolved a close pair as one star, so its number
reaches the wrong component, and the IAU list's row for 22 Crt prints HD 100893 in
its HIP column as well, which is another star's HIP.

## The refused numbers

`data/membership/flamsteed-refusals.tsv` is every number the rule refuses on a
star whose HIP or HD names a catalogue record: its `source`, its keys, the
designation, the reason (`beyond_run`, `another_star`) and the evidence. A number
a source above already gives the same star is no refusal. `build:membership`
writes it on every run, so a re-pull that moves a row shows in CI's
regenerate-and-diff. <!-- count:membership-manifest/flamsteedRefusals -->62<!-- /count --> rows (`flamsteedRefusals`).
