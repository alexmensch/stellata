# Focus card & card rolodex

The tier-2 object-info surface: a persistent, curated card stack for
the FOCUSED object and every pinned POI (`../poi/README.md`), docked at
the bottom of the right-side control stack (`#ui-top`, below the
settings panel). Tier 1 is the hover card (`../hover/`); tier 3 is the
future public catalogue page. Cards are a field-superset of hover in
the SAME frame of reference — hovering the focused object must show the
identical value for any shared field, which is why both tiers format
through `../format/` (see that README).

## Frame-of-reference principle

Every row is camera-relative or intrinsic — never Sol-relative.
Vantage-dependent values (distance, apparent magnitude) use the CAMERA
and update live as it moves; intrinsic properties (radius, temperature,
absolute magnitude, designations, provenance) are frame-free.
Sol-centred quantities (distance-from-Sol, apparent-mag-from-Sol)
belong to tier 3 only. Two deliberate exceptions: constellation (an
Earth-vantage catalog tag kept for familiarity), and a probe's
heliocentric distance + speed.

**The probe carve-out.** "165.3 AU, 17.0 km/s" is not a vantage-
dependent measurement of a probe — it is the mission's defining fact,
the thing the object is *for*, and it is intrinsic in the same sense a
radius is. It is admitted on that basis only, under an explicit
**"From Sol"** label, and only while the live camera-frame `Distance`
row sits beside it so the two frames stay visibly distinct. This is not
a general licence to add Sol-relative rows: a new one needs the same
argument, not this precedent.

## Constellation row

Every kind with a real sky position carries one, and it is **Sol-frame
for all of them** — that is the whole point of the exception: the
constellation is how catalogues, SIMBAD, and every observing reference
tag an object, and an almanac's "Mars in Taurus" means as seen from the
inner solar system, not from wherever the camera drifted. Shell cards
(Local Bubble, heliopause) are the exception on merit: both are centred
on Sol, so a direction from Sol is meaningless for them.

- **Stars** read catalog byte 34 (`star-focus-provider.ts`) — baked,
  survives a missing boundary artifact, and the designation
  constellation lives beside it
  ([ρ Aquilae](../../astro-core/iau-geometry/README.md#ρ-aquilae)).
- **Every other kind** resolves through `stellata.constellationBoundaries.constellationOf(kind,
  idx)`, one grid lookup against the shipped IAU partition, so a galaxy
  and the stars around it are answered by the same boundaries.
  `constellation-row.ts` owns the row: zero rows or one, so a provider
  spreads it instead of branching, and **LIVE for every kind** because
  for planets, moons and probes it is a time-varying ephemeris
  statement — scrub the clock and it changes at a boundary crossing.

A **cloud** answers for its centroid only. Literature freely says a
cloud "spans Taurus and Perseus", and the overlap set is the more
faithful answer, but it needs the isosurface rather than a point — see
`../molecular-clouds/README.md`.

## Rolodex behaviour

All tier-2 cards — the focus card plus one card per pinned object — form
ONE stack (`#card-stack` in `.ui-top-bottom`) with a single visible
front card; the other cards show as overlapping header strips above it,
so the whole unit stays card-sized regardless of pin count.

- **Front card** — full header + body. Its header click collapses /
  expands the ENTIRE stack; its × unfocuses (focus card) or unpins
  (POI card). The focus card's title renders bold (`.is-focus`)
  wherever it sits, front or strip.
- **Strips** — one header-height row per behind-card, top to bottom:
  focus card first, then pins newest-first. Click promotes that card
  to front; each strip keeps its × (unfocus / unpin). Strip height
  compresses with count (`stripHeightPx`, floor 15 px) so the stack
  never scrolls, even at the 16-pin cap.
- **Auto-front** — the focus card jumps to front on any focus change;
  a newly pinned object's card jumps to front on pin. A manual promote
  holds until the next such event. With no focus card in the stack the
  newest pin is front; with no cards at all the stack is hidden.
- **Minimized** — the front card's header row alone, with the
  behind-card count on its own line below the name ("Sol" / "9 POI");
  strips reappear on expand. The name shown is the focused object's,
  not whatever card happens to be fronted — a manually promoted POI
  card still minimizes to the focus, since that's what "N POI" is
  counting against. With no focus visible, minimizing falls back to
  the front card's own name (unchanged from expanded). The count sits
  on its own line rather than appended inline so a long star name just
  wraps instead of crowding the count onto the same line. The one
  collapse state covers the whole stack and persists at
  `stellata.focus-card-collapsed`; front-card choice does not persist.
- **Observe mode** hides the focus card (the camera sits on the focal
  object, so the camera-frame rows are degenerate there); POI cards
  render in BOTH camera modes. The focused object's POI card is
  suppressed while focused — pin retained, card returns on unfocus —
  mirroring the overlay suppressing its ring/label/arrow. POI card
  content dispatches through `FocusCardProviders` by the pin's kind.
- **Live rows** tick only on the front card, and only while the stack
  is neither hidden nor collapsed (the `CardBody` gate points at
  `#card-stack`).

## A card appears only when its own subject is ready

Over a progressive catalogue a subject is provisional in three ways, and the
card is wrong in a different way for each: **not yet known** (the URL focus
has not resolved, so the Sol default stands in — a different object),
**known but incomplete** (the record decoded, its derived tables have not —
wrong values), and **rendered while it was either** and never redrawn
([Surfaces retained over a growing catalogue](#surfaces-retained-over-a-growing-catalogue)).

One rule covers all three: a card renders a subject only once that subject is
settled and complete, and re-renders when that changes. Same rule as the
camera's — **no place beats a wrong place.**

**Per subject, never per stack.** The focus and every pin complete
independently, so one gate over the rolodex would either hold back a ready
card or admit an unready one — a pinned star whose record had decoded
rendered a card from the name table alone while the focus was still
suppressed. `FocusCardProvider.ready(idx)` is the per-kind answer, and the
rolodex asks it for the focus and filters the pin list through it. Kinds
whose artifact lands whole omit the leg; star is the only implementor, and
its answer is "record decoded **and** the search-index derivations landed
**and** the binaries slot settled" — a decoded record alone composes the
designation line from the name table only, which is how a star with no
proper name showed its Gaia DR3 source id. Binaries attach after the tables,
so without the third term the card formatted with no companion rows and kept
them. "Settled" includes absent: a checkout with no `binaries.bin` still gets
a card.

The one condition that is not a subject's own readiness is a focus that has
not resolved at all: there the session has no subject to ask about, so boot
passes a `focusPending` thunk and the focus card is withheld until it clears.
Boot clears it at the one point that also lifts the loading cover, so the two
cannot disagree, and that point carries the `kinds.star.ready` backstop — a
focus that never resolves releases the card rather than hiding it for the
session's life.

## Surfaces retained over a growing catalogue

The catalogue streams ([Progressive catalog load](../loaders/README.md#progressive-catalog-load)) and
the tables the providers read — `starLabels`, `spectralMap`,
`searchEntryById`, the binaries relation — keep filling until wave 2 ends. A
provider always answers correctly: each holds its table by reference and
reads the binaries `Late` per call. **The rendered card is what goes stale**, because
`reconcile` runs on `'focus'` / `'cameraMode'` / `'pois'` and a header click,
and a table filling fires none of them. A card built at first paint therefore
kept the designation, spectral class and companions the partial catalogue
could answer, until something unrelated made it rebuild.

So the rolodex watches **one number**: `derivedGeneration`, bumped by the star
module at each fill, compared on the `'frame'` tick it already runs and
reconciled when it moves. An integer compare against a field — the frame leg
allocates nothing — and a rebuild only on the two or three frames where a
table actually landed. A row changing under a still generation deliberately
does not reach the card, which is what keeps this off every frame's cost.
The pending-focus flag rides the same comparison, since it clears without a
table landing.

**Watching a number rather than subscribing per source is the point.** A
notification per late-filling artifact is a list to remember, and the next
artifact is found by a user rather than by CI.

The gate is `card-rolodex.test.ts`, and **it names no field**: a card built
against a partial catalogue, completed and ticked, must render identically to
one built against the complete catalogue from the start. A per-field
assertion list would be the same omission moved into the test file — it
cannot cover a row added later, which is how the reported case
(`Gaia DR3 …` where `HIP 100557` belonged) reached a user at all.

The write side stays a convention: the bump sits at the star module's fill
sites, so a fourth table added later could forget it. Making that impossible
means replacing the bare `Map` handoffs with a table type whose `set` bumps —
weighed and not taken, since it touches every consumer signature. This test
is what catches the omission instead.

The same convention binds `ready()`: **it may only answer from quantities
that bump the generation.** A predicate reading something that moves
silently would flip on a frame nothing reconciles, and the card would wait
for an unrelated table to land. The star provider's three terms all move at a
bump: the decoded record count and `tablesComplete` at the fill sites, and the
binaries state through the star module's `observe` on the slot, which
`star-module.test.ts` pins. The gate test drives the generation by hand, so a
new term needs its own bump and its own pin.

## Files

- `focus-card-types.ts` — the `FocusCardProvider` contract and the
  `FocusKind` union (an alias of `TargetKind` — every focusable kind
  carries a card). `FocusCardProviders` is a
  mapped type EXHAUSTIVE over the union: **adding a focusable kind
  without a focus-card provider fails `tsc`** — that compile-time
  guarantee is the point of the registry shape, don't weaken it to a
  partial map. `focus-card-contract.test.ts` pins it with
  `@ts-expect-error`.
- `constellation-row.ts` (+ test) — the shared `Constellation` row for
  every non-stellar kind ([Constellation row](#constellation-row)).
- `card-body.ts` — the shared content renderer: fills a card's title +
  body from `FocusCardContent`, tracks LIVE rows (function-valued
  `FocusCardRow.value`), and re-evaluates them on `tick()` while the
  card is neither `hidden` nor `.collapsed`. Sole consumer today: the
  rolodex front card.
- `card-rolodex.ts` (+ test) — the stack wiring over `card-body`. Owns the
  `#card-stack` DOM (built in `index.html`, styled via `.card-stack` /
  `.card-strip` + the `.panel` chrome in `styles.css`), rebuilds on
  `'focus'` / `'cameraMode'` / `'pois'` and on a `derivedGeneration` move
  ([Surfaces retained over a growing catalogue](#surfaces-retained-over-a-growing-catalogue)), and ticks
  LIVE rows on `'frame'`. Collapse rides the shared `bindCollapse`
  helper (`../ui/panel-layout.ts`).
- `card-dom-mock.ts` — the element fake the rolodex suite installs as
  `document` / `localStorage`, plus `dump()`, the flat text of the rendered
  card that the equivalence assertion compares.
- `card-rolodex-pure.ts` (+ test) — the rolodex plan (front card +
  strip order from pins / focus / promote state) and the strip-height
  compression curve.
- `star-focus-provider.ts` — tier-2 star rows (designations, cleaned
  spectral — "(estimated)" for a synthetic companion's
  brightness-derived class, radius, live camera distance, temperature
  — Gaia teff or "~" spectral-class-derived, abs mag, live camera
  apparent mag, variability (row label and value both from `../format/`,
  an eclipsing star's naming the companion that eclipses it),
  space velocity, "Known companions" names
  (a no-light one marked "(unknown brightness)", via `../format/`),
  coarse provenance — omitted for Sol, constellation). Companion-of
  blocks ("Orbits <A> · ρ …") render as full-width live lines below
  the rows.
- `lg-focus-provider.ts` — tier-2 Local Group rows (type + aliases as
  identity lines, live camera distance, live far-field apparent mag
  off the catalog m_V, absolute mag, axis pair, provenance).
- `planet-focus-provider.ts` — tier-2 planet/moon rows keyed on the
  PlanetBodyField flat instance index: "Orbiting <parent>" breadcrumb +
  type descriptor as identity lines, radius (R⊕ + km), live camera
  distance, live apparent mag (shader mirror), orbital period, and
  semi-major axis. Period/orbit and the breadcrumb parent come from the
  `OrbitDescriptor` (`../solar-system/ephemerides/orbit-descriptor.ts`): a planet
  reads its host star + solar-mass period (AU / years); a moon reads its
  parent planet + parent-GM period (km / days) and labels as a moon —
  no host-star reach or solar-mass assumption in the provider. A
  moon-parenting planet closes with a standard 'Moons' row, one name
  per line — the 'Known companions' shape (the hover card shows the
  capped comma roster via `../format/moon-list-format.ts`).
- `cloud-focus-provider.ts` — tier-2 cloud rows: type identity line, a
  dot-separated alias line when the cloud carries curated cross-catalogue
  names ([Search](../molecular-clouds/README.md#search); the LG / star card
  designation-line convention), live camera distance, size, mass (Z2021
  only), and provenance.
- `shell-focus-provider.ts` — tier-2 boundary-shell rows (Local Bubble,
  heliopause): type identity line, live camera distance, size, and
  provenance, read from the registered `ShellInstance`
  (`../fresnel-shell/README.md`). Non-luminous, so no magnitude rows.
- `probe-focus-provider.ts` — tier-2 deep-space-probe rows: "Deep-space
  probe" identity line, then live camera distance, heliocentric distance
  (AU + light-hours), heliocentric speed, launch date, signal state.
  Non-luminous, so no magnitude row; **rows only, no narrative** — the
  roster's mission summary is a sentence, and prose doesn't earn space
  on a card sized for glanceable measurements. Every clock- or
  camera-driven row is LIVE — including Signal, since scrubbing back
  before last contact restores it. Rows read the marker field's single
  per-frame sample, and the two Sol-relative figures share
  `../format/probe-format.ts` with the hover card. See the frame
  carve-out below.

## Placement

`#card-stack` lives in `#ui-top`'s `.ui-top-bottom` group, directly
above the meta readout / time scrubber; the group's `margin-top: auto`
pins it to the column floor, and an expanding scrubber pushes the stack
up through normal flex layout. Living inside `#ui-top` means the `U`
hide-controls shortcut covers it for free. Card headers carry the
object's display name (text-transform none — Greek-letter Bayer forms
must not uppercase) so a collapsed stack still says what its front card
describes.

