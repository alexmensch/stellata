# Whose star an identifier names

Stage 2 marks where each component's Gaia source and HIP came from
([Identifier origins](../resolve/README.md#identifier-origins)), and
`multiples.tsv` carries the marks as `gaia_origin` / `hip_origin`. This
folder answers, from those marks, whether an identifier names the component's
star or another's.

The HD and the spectral type ask a stricter question, whether the component
earned the identifier itself, and read the immediate mark for it: Ba copying
B's own source is B's star and still reaches no HD
([The HD](../components/README.md#the-hd)).

## Files in this area

```
scripts/binaries/identifier-stars/
  identifier-stars-pure.ts    rowIdentifierStars, over multiples.tsv rows;
    (+ test)                  componentIdentifierStars, over a stage's pairs
                              before any row is written; isApartFrom, the
                              test for an entry two ends of a pair share;
                              sharesEntry, the ends of a pair on one entry;
                              ownStarGaia / ownStarHip, a row's identifier where
                              it names the row's own star; carriesOwnId and
                              carriesOthersIdsAlone, over both;
                              nameOneStar, two tokens one star answers to.
```

## Following a copy

A mark names the **immediate** donor, never the donor's donor. So
`letter:Ba`, which alone reads as B's own star, names A's where Ba's own mark
is `blend:A` (00153+4412 B). One mark cannot say whose star it is: the trace
follows a copy donor by donor to the component that earned the value, and one
hop onto another star makes the whole copy another star's.

| Mark | Names |
| --- | --- |
| `blend`, `partner` | another star than the donor's holder: the row's component is a second star |
| `letter` | the donor's star, which is this one (A ← Aa) |
| `parent` | the donor's star along its primary line (Aa ← A), another off it (Ab ← A) |

The trace needs every row of the file: a donor is usually on another row. A
donor no row names ends it there, as the owner. Copies that lead back to
themselves throw.

`NamedByIdentifier` carries the `owner` and the `claim`:

- **`own`** — the component's own star.
- **`copied`** — the owner's star, not this component's.
- **`contested`** — two stars are both marked owner of one value, which no
  star can share. The more canonical token (`compareAnchorRank`) keeps it and
  the other reads `contested`: the marks are wrong upstream and the reader
  must not take the second star for the first. Five pairs do: 18253+4846 AB on
  a source, 06003-3102 AC,
  08554+7048 AB and 11182+3132 AB on a HIP whose entry covers both stars, and
  20315+3347 AC on both identifiers (`stellata-hooj.59`). The binding audit
  reads two ends of one measured pair so marked as a blend (`sharesEntry`).

## Who reads it

- **Companion promotion**: each row carries its `stars`, and `ownStarGaia` /
  `ownStarHip` read them
  ([Promotion identity](/scripts/catalog/companions/identity/README.md#row-identity)).
- **The pair ends**: a companion's copied identifiers are left out
  (`../pairs-pure.ts`).
- **Stage 6 photometry**: `isApartFrom`, since an entry both ends trace to one
  owner holds both stars' light, whichever end owns it
  ([Photometry](../multiples/README.md#photometry)).
- **Stage 5's motion and radial-velocity witnesses**: a secondary's Gaia motion
  and velocity count only on a source of its own
  (`secondaryOnOwnSource`, `../optical/evidence-pure.ts`).
- **The binding audit**: a source a measured pair's secondary copies, or claims
  beside its primary, is a Gaia blend
  ([The audit](../resolve/binding-audit/README.md#the-binding-integrity-audit)).

A TYC, a GJ number and a HIP reached only through a source's cross-match are
looked up, not bound: they carry no mark, and Stage 6 compares their values.
