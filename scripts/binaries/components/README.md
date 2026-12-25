# Per-component lookups

What one resolved component reads about itself, shared by every stage that
needs it: its spectral type with that type's provenance, its HD and its name.
Stage 5's pair masses read the spectral type (`../masses/`); Stage 6 reads all
three for multiples.tsv's `spect` / `spect_via`, `hd` and `name` columns
([What each column carries](../multiples/README.md#what-each-column-carries)).

## Files in this area

```
scripts/binaries/components/
  component-spect-pure.ts (+ test)  resolveSpect, the spectral-type cascade
                                    with its spect_via tag.
  component-light.ts (+ test)       LitIndices: the indices plus the
                                    brightness, colour and spectral tables,
                                    lightKeys and loadComponentLight
                                    (#the-light-tables).
  component-hd-pure.ts (+ test)     componentHd, and its two checks:
                                    hdsOffTheirSource, and hdsOnTwoStars
                                    over the manifest's shared HDs
                                    (manifestSharedHds); its test holds
                                    the committed multiples.tsv to it.
  component-name-pure.ts (+ test)   componentName, off the approved names
                                    keyed on HIP (#the-name).
```

## The spectral-type cascade

`resolveSpect` takes the first non-empty type of:

| `spect_via` | Source |
| --- | --- |
| `curated` | `component_sptype_overrides.tsv`: literature types for components no machine source carries (Algol's Aa2) |
| `simbad` | SIMBAD's type for the WDS component itself (`simbad_wds_sptype.tsv`, joined to the WDS cross-IDs on `simbad_oid`) |
| `msc` | the MSC's pair-side type, covering spectroscopic members SIMBAD does not list (AR Cas Ab's A6) |
| `curated_hip`, `simbad_source`, `simbad_hip`, `simbad_gj`, `simbad_tyc`, `gspspec` | the catalogue's own order, `resolveSpectralInfo` ([Spectral](/scripts/catalog/spectral/README.md)); `gspspec` is Gaia's ESP-ELS class letter |

The first three are binaries-only and lead because each is keyed on the WDS
component letter, which no catalogue record carries: they type Sirius B DA1.9
where a system-level string says A0V. Each is looked up under the token as
the pair row writes it, so a truncated secondary (`"2"`) looks up under `"2"`.

The shared order reads only identifiers the component earned, never one copied
from a sibling (`ownValue`). A Gaia source another letter for a different star
also holds types the system, not the component, so its tiers are tagged
`simbad_source_shared` and `gspspec_shared`, as are those reached through the
TYC or GJ of the record that source binds (`simbad_tyc_shared`,
`simbad_gj_shared`), which promotion does not read as
the component's own.

An ESP-ELS letter gives a type and a colour and never a mass: it does not say
dwarf or giant. `massType` is the type a mass may be read off, with its tag: `none`
where the letter won.

## The light tables

GSPC, SIMBAD's sp_type pull, the ESP-ELS letters, the per-HIP type overrides
and `I/239`'s photometry are read after Stage 3, through the catalogue's
declarations, not in Stage 1. Between them they hold over two million rows for
some 40,000 sources, and beside Stage 1's tables they exceed the CI heap budget
([build:binaries](/scripts/util/heap-budget/README.md#buildbinaries)). `lightKeys`
names every identifier a pair side or a standalone component can be looked up
by, its record's TYC and GJ included; `loadComponentLight` cuts each table to
those before it reads the next. Only `LitIndices` carries them, so a stage
before Stage 5 cannot read a table that is not loaded.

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

## The name

A pair row's `name` is the IAU-approved name (`data/iau-wgsn/wgsn_names.tsv`)
on the component's own HIP, the row the naming ladder would pick
([The record-side join](/scripts/catalog/naming/README.md#the-record-side-join)).
A HIP copied from a sibling gives none: Algol's companions are not Algol. The
column is an identity key promotion matches a primary on, never a display name
([Companion promotion](/scripts/catalog/companions/README.md#companion-promotion)).
A standalone row's `name` is its SIMBAD main identifier.
