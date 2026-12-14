# Per-component lookups

What one resolved component reads about itself, shared by every stage that
needs it: its AT-HYG row, its spectral type with that type's provenance, and
its HD.
Stage 5's pair masses read the spectral type (`../masses/`); Stage 6 reads
both for multiples.tsv's `spect` / `spect_via` columns, photometry and names
([What each column carries](../multiples/README.md#what-each-column-carries)).

## Files in this area

```
scripts/binaries/components/
  component-spect-pure.ts (+ test)  athygRowFor (the position-matched row,
                                    then the Gaia source's, then the HIP's)
                                    and resolveSpect, the spectral-type
                                    cascade with its spect_via tag.
  component-sources.ts              ComponentSources and its loader: the
                                    SIMBAD sp_type index, I/239's V and
                                    B−V, the WGSN names, each through the
                                    catalogue's declaration.
  component-sources-fixture.ts      Test-only: ComponentSources from the
                                    rows a test names.
  component-hd-pure.ts (+ test)     componentHd, and hdsOnTwoStars over
                                    the manifest's shared HDs
                                    (manifestSharedHds); its test holds
                                    the committed multiples.tsv to it.
```

## The spectral-type cascade

`resolveSpect` takes the first non-empty type of: the curated
`component_sptype_overrides.tsv`, SIMBAD's per-component type, the MSC's
pair-side type, then the SIMBAD object `simbad_sptype.tsv` holds under the
component's own Gaia source (`simbad_source`), then under its own HIP
(`simbad_hip`). The first three are keyed on the component token as the pair
row writes it, so a truncated secondary (`"2"`) looks up under `"2"`. The
last two are the catalogue's own SIMBAD tier (`resolveSimbadSpectral`,
[The resolver](/scripts/catalog/spectral/README.md#the-resolver)), so a
component and the record bound to its source read one type; that includes
its refusals, a HIP's object stating another Gaia source and a type the
classifier cannot read. An identifier copied from a sibling reaches no type:
it would hand the system's type to a component. What each source covers is
the multiples README's
([What each column carries](../multiples/README.md#what-each-column-carries)).

## The HD

The HD catalogue issued the number; the membership manifest records which
star carries it. `componentHd` reads the record bound to the component's own
Gaia source, else the record holding its own HIP where that record binds no
Gaia source — a HIP whose record binds one names that star, whatever this
component is. An identifier copied from a sibling reaches no HD, and the HD
ORB6 prints beside a HIP is never written. A parked record lends its HD like
any other: parking decides what the catalogue draws, not which star the
number names.

`hdsOnTwoStars` names each system shipping one HD on two Gaia sources, less
the HDs the manifest itself puts on two records: such a number names a
catalogue granularity and rides every record it names
([§ 4](/docs/catalog-driver.md#4-how-hd-reaches-gaia)). The committed file
holds it at zero.
