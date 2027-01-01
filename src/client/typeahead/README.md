# Typeahead pickers

Star + constellation pickers. Used by the search row (top-right) and
the Constellation row in the panel; also re-used by the `G` / `C`
keyboard-shortcut modals via DOM relocation (the same widget
elements are moved into the modal on open and restored on close).

## Star search

Three leaves sit below `search.ts` so the star kind module's provider
chain can import them without a cycle through `search.ts` →
`kind-modules.ts`. Two of them — the designation list and the corpus
builder — are shared with the build's naming parity gate, so they live in
[`/src/catalog-format/naming/`](/src/catalog-format/naming/README.md).
`search.ts` re-exports all three, so either import path stays valid, and
narrows the corpus's entry type to the viewer's focus kinds
(`FuzzyEntry` = the corpus row over `TargetKind`).

- `/src/catalog-format/naming/star-designations.ts` — the per-entry
  designation list (`starDesignations`) plus the wire adapter onto the
  composer.
- `star-name-tables.ts` — the per-catalog derived maps
  (`buildSpectralMap`, `buildBayerMap`, `composedLabelsOf`) plus
  `buildStarLabels`, which merges the composed tier under the name table.
  The payload pass builds all three in the worker; the star module runs
  `buildStarLabels` on the main thread because the name tier is the
  binary's and only the main thread holds it, and boot reads the Bayer map
  off `kinds.star.searchTables` rather than deriving its own.
  **A table whose consumers captured it before the index landed is filled
  in place, never replaced** ([Boot in two waves](../README.md#boot-in-two-waves)):
  `buildStarLabels` takes the module's own `starLabels` map, and boot
  copies the worker's Bayer map into the one chart mode bound against in
  wave 1 — swapping either strands its consumer on the empty map for the
  session.
- `/src/catalog-format/naming/search-corpus.ts` — the fuzzy corpus and the
  exact-match identifier maps (`buildSearchIndex` and the label builders).
- `search-index-payload.ts` — every catalogue-wide derivation of the search
  index, in ONE composer pass. [The search-index worker](#the-search-index-worker).
- `search-index-worker.ts` / `search-index-host.ts` — that pass, off the
  main thread, and the parse + spawn + inline fallback around it.

## The search-index worker

Deriving the search index's catalogue-wide tables costs about a second of
main thread at boot, and since the catalogue now paints from its first
chunk ([Progressive catalog load](../loaders/README.md#progressive-catalog-load)) that second
freezes a **rendered** app rather than sitting behind a loading cover. So
it runs in a worker.

Measured over the 384,767-entry index:

| step | cost |
| --- | --- |
| `displayNamesFromSearchIndex` | 329 ms |
| rest of `buildSearchIndex` | 136 ms |
| `JSON.parse` of the 17.8 MB index | 76 ms |
| `buildSpectralMap`, `buildBayerMap`, id maps | ~30 ms |
| `new Fuse(fuzzyEntries)` | 13 ms |

**The composer was running twice** — once for `buildStarLabels`, once
inside `buildSearchIndex` — which alone was 658 ms of it.
`buildSearchIndexPayload` runs it once and both callers take the result;
`buildSearchIndex` accepts it as `precomposed`.

Three things decided the split, each measured rather than assumed:

- **Nothing raw crosses.** Structured-cloning the parsed entries back costs
  189 ms against 76 ms to parse them again, so each side parses its own. The
  main thread keeps the raw entries because the focus card looks one up per
  focused star.
- **Only derived tables cross**, and they clone in 130 ms — labels 45,
  corpus entries 30, the rest small. So the main thread pays ~206 ms of the
  original ~1,050.
- **Fuse is not serialised.** Constructing it over the returned entries is
  13 ms, so `createIndex`/`parseIndex` would buy nothing and would pin the
  search options into this module. The corpus crosses as data and
  `search.ts` builds Fuse from it.

Everything crossing is plain Maps and arrays by construction — no class
instances — which is what makes it structured-cloneable at all.

**The index is fetched once, by the star module, and the bytes are what
cross.** `loadSearchIndex` takes that `ArrayBuffer`, hands the worker a copy
(~1 ms for 17 MB) and parses its own — two readers of one 4.4 MB-gzipped
download, rather than two downloads relying on the HTTP cache to collapse
them, which it does not do reliably while both are in flight. `TextDecoder`
+ `JSON.parse` is 72–75 ms against `Response.json()`'s 76–90, so owning the
bytes costs nothing. Constellations cross narrowed to `{code, name}` — the
composer reads no asterism geometry.

`loadSearchIndex` rejects only on a corrupt artifact, because the fallback
needs nothing the caller does not already hold: `deriveOffThread` resolves
**null** — never rejects — for a missing `Worker`, a failed spawn, a throw
inside or an `onerror`, and the tables are then built from the entries the
main thread has already parsed. Search arriving late is a degradation;
search never arriving is a broken app. Serving the URL as anything but the
index is the one failure inline cannot paper over, so the star module's
fetch checks `r.ok` and lets `ready` reject.

**Footprint, measured on the 384,767-entry artifact** (Node, `--expose-gc`):
17.0 MB on the wire, 36.3 MB parsed, 64.5 MB of derived tables. Both sides
hold both for the window between the worker finishing and the main thread
taking the clone, so the index costs ~200 MB at that peak against ~101 MB
resident afterwards. `stellata-8cg.52` owns the whole-app budget; the lever
here, if one is ever needed, is deriving `spectral` and `bayer` main-side
(~30 ms) so only the composer's labels and the corpus cross.

**Nothing here parses a designation string.** The wire carries the Bayer
letter as a glyph with its index alongside (`b` / `bx`), and every label —
display and search alike — is rendered from that structure by the one pure
composer the record build wrote it with
([Two callers, one composer](/src/catalog-format/naming/README.md#two-callers-one-composer)). So the
label tier is a single pass of that composer over the corpus rather
than a per-entry fallback chain: two of the ladder's rules are relational
(a component borrows its system's base, and a letter is appended only
where a sibling OWNS the same designation), which no per-entry
function can answer. `catalog.bin`'s name table supplies the NAME tiers,
and the composer supplies everything below them.

`/src/catalog-format/naming/search-corpus.ts` builds what `search.ts` ranks with: fuse.js over name +
constellation + Bayer designation. Every constellation-relative *designation* — Bayer,
GCVS, the component aliases below — resolves through
`designationConIndex(entry.dc, entry.c)`, and a Flamsteed number through
`flamsteedConIndex(entry)`, never `entry.c` alone: byte 34
is where the star *is*, `dc` is what its name is *named for*, and the two
diverge on a small minority of entries — [Search index](/src/catalog-format/record/README.md#search-index-publicsearch-indexjson)
owns that count (`designationConMismatch`), and restating it
here only drifts, since every added record can move it. The
dropdown's context line is the reverse — positional `c`, so a row reads
the constellation the star sits in. Selecting an entry dispatches through `flyTo` /
`focusStar` for navigate or `warpTo` when picking a location in
observe mode.

`createSearchRunner` is the shared query runner (ID dispatch + fuzzy +
tier re-rank + within-kind dedup over stars + Sol's planets + every
kind-module row — clouds, Local Group objects, boundary shells, and
the deep-space probes arrive via each module's `searchEntries()` leg,
so the runner takes no per-kind parameters). A
[no-light star](../star-pipeline/README.md#no-light-stars) answers no query:
the runner leaves it out of the Fuse corpus, the Flamsteed hits and every
direct-ID result, so its index row and identifier maps stay as built. Fuzzy hits re-rank at equal (bucketed) Fuse score: exact
label > query-is-prefix > plain name/alias > constellation-expansion
label ("Gamma Andromeda" — fuzzy-searchable but never outranking the
Andromeda Galaxy for the bare constellation-name query), then shorter
label wins. Fuse runs with `ignoreFieldNorm` (token-count norm would
outvote the tiers) and no result cap (the corpus-tail LG entries
would be evicted from any pre-rank pool by score-then-insertion
ordering). All three star-corpus boxes debounce keystrokes by
`SEARCH_DEBOUNCE_MS` (250 ms trailing, `typeahead-util.ts`) — the
fuzzy scan costs 40–170 ms and synchronous per-keystroke it stalls
typing; Enter flushes a pending query first, so fast-type-then-enter
selects against the full text. The constellation picker stays
synchronous (cheap substring filter). LG
entries index the display name plus every build-emitted alias
("Andromeda Galaxy", "M31", "NGC 224", …), plus the Messier spellings
`designationVariants` regenerates for each of those ("M 31", "Messier
31") — the catalog stores one conventional form per designation, so the
variants exist only in the corpus; the dropdown secondary
line is the morphological type alone. **No row carries a
distance-from-Sol** — that reading belongs to the distance vector, the
POI marker, and the focus card, and an LG-only distance made the one
kind whose secondary line read differently from every other. The type
is what disambiguates a "Sagittarius" dSph hit from the star rows,
whose secondary line is their constellation. The two boundary shells (Local Bubble, heliopause) enter the corpus by
name, secondary line = their type descriptor, index = the `SHELL_KEYS`
Target idx. Sol's planets and moons enter the corpus
by name (secondary line "Planet · Sol system" or "Moon · <parent>") —
deliberately Sol-only, since bk5 exoplanets are visit-to-discover. A
planet entry carries the body field's flat Target index, baked by the
planet module's `searchEntries()`; boot awaits `stellata.kinds.planet.systemsReady`
before binding search so the attach table exists at corpus build.
**The corpus is a boot-time snapshot** — the rows hold flat indices,
not a live lookup, and `resolveEntryTarget` is a plain `{kind, idx}`
wrap with no attach-table check behind it. Sol is the only host that
ever attaches today, so nothing can go stale; the bk5 exoplanet phase,
which attaches hosts on approach, has to rebuild the corpus on attach
rather than extend this one.
The five deep-space probes enter by mission label, secondary line
"Probe · Interstellar", index = the LOADED-roster index, which is the
Target idx directly (no translation) — so a probe whose artifact is
missing is absent from the corpus rather than shifting the others.
Focus-box select dispatches to
`flyTo` and the To box to `setVector`, each with the entry's
kind-tagged Target; observe mode filters SOFT kinds out of the location
picker through `isHardTarget`, never a spelled-out kind list. Both the topbar boxes
(`bindSearch`) and the `F` find picker (`bindFindSearch`) run it, so
ranking never diverges between them. The find picker differs only in its
`onSelect`: it resolves the pick to a local position and calls
`stellata.aimAt` — pointing the camera without focus, warp, or travel —
and its widget is relocated into the shared `#kb-modal` card by the
keyboard-shortcut handler (see [Keyboard shortcuts](../ui/keyboard-shortcuts/README.md)).

GCVS variable-star designations (`g` field: `R CrB`, `VY CMa`, `V645 Cen`)
are Fuse-fuzzy like Bayer/proper names — `buildGcvsLabels` emits both the
abbreviated and con-name-expanded forms, and `formatGcvsDesignation`
strips the V-number zero-padding GCVS stores (`V0645` → `V645`; anchored
at the start, so `LMC V0471` keeps its zeros). A variable with no
proper/Bayer/Flamsteed name (VY CMa, RR Lyr) takes its GCVS designation
as its display label via `buildStarLabels`.

**The expansion is gated on the trailing token BEING the entry's
constellation code**, not on the entry having a constellation. 6,079 of
the 14,148 GCVS-named entries end in something else — NSV serials
(`NSV 04199`) and Magellanic field numbers (`LMC V0471`) — and rewriting
that token emitted "NSV Lupus" / "LMC Dorado": a designation that does not
exist, in a constellation the number has nothing to do with. Gating on the
entry's own code rather than on "is some IAU abbreviation" is equivalent
today (zero entries disagree, since the build's `desigCon` is set *from* the
designation) and stays correct if they ever diverge.

**Multiple-star component aliases.** A component whose SearchEntry carries
`cl` (WDS letter) + `cp` (its WDS root's naming anchor) gets extra fuzzy
labels "<system designation> <letter>" — "α Cen C" / "Alpha Centaurus C" /
"Alf Cen C" all focus Proxima, and "Alpha Cen A"/"B" the right members.
`buildComponentLabels` expands them by running the ANCHOR's Bayer through
`buildBayerLabels` (shared Greek/Alf expansion) plus its Flamsteed and
Gould forms, then appending the letter. The base comes from the system
because a component often has no designation of its own (Proxima);
approved NAMES are excluded on purpose — Rigil Kentaurus names component
A, not the system, so "Rigil Kentaurus C" would be an invention. The
composed DISPLAY label is indexed separately, which is what keeps
"Sirius B" and "θ¹ Ori C" typeable. `cl`/`cp` are emitted at build time
(`scripts/catalog/companions/record-index/README.md`); coverage is
whatever decomposes in `multiples.tsv`.

`starDesignations` (pure, tested) renders a star's full tier-ordered
designation list (name → Bayer → Flamsteed → Gould → GCVS → HR → HD →
HIP → Gliese → Gaia DR3) for the focus card's identity line. **The HR and HD
tiers list every number the record answers to**, `hra` / `hda` beside the
displayed value in numeric order: an alias rides a record only where the pair
is unresolved, so that one record is what both catalogue numbers reach, and a
card showing one of them would deny a number the search box had just accepted.
Bayer-form GCVS designations ("bet Per") are skipped — they duplicate the real Bayer
display and are search aliases, not display names.

Beyond the index-backed ID forms, the runner dispatches two
catalog-wide exact-match forms with lazily-built lookup maps (no
search-index bloat): `Gaia <id>` / `Gaia DR3 <id>` / a bare 19-digit
source_id, and `SID <n>` / `SID #<n>` (the frozen Stellata ID) — so
every star an identifier-less card labels "Gaia DR3 …" or
"Unnamed (SID #…)" is typeable back into search.

`buildSearchIndex` (pure, tested) builds both the fuzzy corpus and the
exact direct-lookup maps for numeric IDs (HIP/HD/HR/Gl) and Flamsteed.
A composed label enters the corpus only where no other path emits it — a
NAME, or a component composite ("θ¹ Ori C", "HIP 82676 Ab") that exists
nowhere else. Every bare designation is already reached by its own tier's
derived labels or its exact-match map, and fuzzy-indexing 300k catalogue
numbers would only dilute the ranking. A record's `al` aliases index
alongside: those are the published spellings the ladder displaced
([§ 5](/docs/star-naming.md#5-aliases--ship-what-cannot-be-derived-derive-what-can)), and every derivable spelling is derived
rather than shipped.
The numeric-ID maps echo the matched identifier in the dropdown
("Vega (HIP 91262)") — though a star with no proper name has nothing to echo
*against*, so its row reads as the bare identifier the user typed.

All four identifier maps — `hipMap`, `hdMap`, `hrMap`, `glMap` — are built by
`buildAliasedIdIndex` (`src/catalog-format/record/catalog-pure.ts`) rather than inline.
`hdMap` / `hrMap` are many-keys-to-one-record rather than 1:1:
numbers records DISPLAY are laid down first, then the `hda` / `hra` aliases,
first write winning. That one rule settles two collisions — 57 HD and 11 HR
numbers are displayed by two records each (a component pair sharing one
catalogue number), and entries arrive apparent-brightest-first
([Record order](/src/catalog-format/record/README.md#record-order)), so an ambiguous number
resolves to the record that LOOKS brighter — which is the one a reader typing
the number is generally after; and an alias never displaces a record that
displays that number outright. The other two carry no aliases and still take
the first-write pass, because brightest-wins follows the identifier being
ambiguous rather than the map having an alias list: `Gl 277A` is displayed by
both members of a component pair, and an unconditional `set` resolved it to
the fainter one. HIP carries no duplicate key today and is built the same way
so it cannot acquire one silently. `catalog-lookup.ts`'s `byHd` uses the same
builder, so a frozen corpus row and the search box cannot resolve one number
differently. Which numbers become aliases at all is the write side's rule
([An alias stops at the blend](/scripts/catalog/classic-ids/label-merge/README.md#an-alias-stops-at-the-blend)):
only
where the pair is unresolved, so the record carries both components' light.
The direction the dropdown reads — record to label — stays single-valued.

`glMap` is the one string-keyed map of the four, because a Gliese designation
is not a number: it carries an optional decimal series and a run of component
letters (`Gl 563.2A`, `GJ 2060AB`, `GJ 3193ABC`). The query pattern
dispatching to it has to admit both, where its three siblings take bare digits.
`GL_QUERY_RE` and `normalizeGlKey` build off one `GL_PREFIX`, so the spellings
the dispatcher accepts and the one the key strips cannot drift apart.

**Gliese is the one identifier form whose miss falls through to fuzzy** — a
hit on a no-light record counts as a miss — and
the three above it are right to answer empty. A component holding no
designation of its own borrows its anchor's Gliese base and appends its letter
— `GJ 3915 Ab`, `Gl 791.2 B` — so that string is a label the composer emitted,
fuzzy-indexed, and never a key `glMap` can hold. Returning empty on the map
miss strands every one of them. No bare HIP/HD/HR number composes a label that
way, so nothing is behind those branches to fall through to. The row echoes
the record's own published cell rather than the typed text, so `gj 2060 ab`
reads `GJ 2060AB` — the spelling the catalogue prints, not the one typed.

The Flamsteed map keys `<num> <con>` to
**an array** of every component sharing that designation, so an exact
"61 Cyg" returns each of 61 Cyg A/B/… with its own display name —
never collapsed to one, never echoing the raw query. Anonymous
Flamsteed stars (no proper name, no Bayer) display the canonical
"<num> <Con>" designation.

## Constellation typeahead

`constellation-typeahead.ts` replaces the old `<select id="con-select">`
with an `<input id="con-input">` + dropdown. Substring filter against
constellation name plus 3-letter IAU code; full alphabetised list shows
when the input is empty and focused. Single-select — picking fires
both `setFilter({ highlightCon })` and `aimAtConstellation`, matching
the prior `<select>` behaviour. Reverse-sync from the `'filter'` event
keeps the input in step with URL restores.

A synthetic `NONE_ENTRY` (`idx: -1`, `search: ''`) is prepended to the
results whenever the input is empty, so users can clear the highlight
by selecting "None" the same way they'd pick any other constellation
(Cmd+A → Delete → Enter). The empty `search` field keeps it out of
filtered results so it can't outrank a real match. `pick()` skips
`aimAtConstellation` when `idx < 0` so the clear path doesn't try to
aim at a non-existent target.

**No master toggle.** There used to be a `#show-constellation` checkbox
gating the whole constellation overlay, with a double-tap `C` flipping it.
Both are retired: the declutter cycle already owns whether constellation
chrome draws, via the `constellationFigures` / `constellationBoundaries`
floors (`../scene/declutter/README.md`), so a second switch was a redundant answer to
the same question. The picker is therefore always enabled, and `C` is a
plain single press with no deferral window.

`highlightCon` survives and means only *which* figure is picked. URL flag
bit 7 (the old `FLAG_CON_DISABLED`) is retired to decode-and-ignore —
`../util/url-state/README.md`.
