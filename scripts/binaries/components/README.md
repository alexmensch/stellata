# Per-component lookups

What one resolved component reads about itself, shared by every stage that
needs it: its AT-HYG row, its spectral type with that type's provenance, and
its HD.
Stage 5's pair masses read the spectral type (`../masses/`); Stage 6 reads all
three for multiples.tsv's `spect` / `spect_via` and `hd` columns, photometry
and names
([What each column carries](../multiples/README.md#what-each-column-carries)).

## Files in this area

```
scripts/binaries/components/
  component-spect-pure.ts (+ test)  athygRowFor (the position-matched row,
                                    then the Gaia source's, then the HIP's)
                                    and resolveSpect, the spectral-type
                                    cascade with its spect_via tag.
  component-hd-pure.ts (+ test)     componentHd, and its two checks:
                                    hdsOffTheirSource, and hdsOnTwoStars
                                    over the manifest's shared HDs
                                    (manifestSharedHds); its test holds
                                    the committed multiples.tsv to it.
```

## The spectral-type cascade

`resolveSpect` takes the first non-empty type of: the curated
`component_sptype_overrides.tsv`, SIMBAD's per-component type, the MSC's
pair-side type, the component's AT-HYG row. Each is keyed on the component
token as the pair row writes it, so a truncated secondary (`"2"`) looks up
under `"2"`. What each source covers, and why SIMBAD outranks AT-HYG, is the
multiples README's ([What each column carries](../multiples/README.md#what-each-column-carries)).

## The HD

The HD catalogue issued the number; the membership manifest records which
star carries it. `componentHd` reads the record bound to the component's own
Gaia source, else the record holding its own HIP where that record binds no
Gaia source — a HIP whose record binds one names that star, whatever this
component is. An identifier copied from a sibling reaches no HD, and a
component on a copied source reaches none through its HIP either: the source
is another star's, and so may the HIP be (Rasalgethi Ba holds B's source and
A's HIP). A parked record lends its HD like any other: parking decides what the
catalogue draws, not which star the number names.

`hdsOffTheirSource` names each row on a manifest source whose HD is not that
record's; a copied source may carry none. `hdsOnTwoStars` names each system
shipping one HD on two Gaia sources, less the HDs the manifest itself puts on
two records: such a number names a catalogue granularity and rides every
record it names
([§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia)). The committed file
holds both at zero.
