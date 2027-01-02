# Hover labels

The hover-label subsystem (`src/client/hover/`) surfaces a small floating
card next to the cursor after a 280 ms dwell. One engine, many providers:
each renderable layer (stars, Sol planets, deep-space probes, Local
Group wireframes, boundary shells — Local Bubble + heliopause, future
nebulae / Radcliffe Wave segments)
implements `HoverProvider` and registers with the engine; the engine
owns the pointer listener, the dwell timer, the cross-provider
disambiguator, and the `#tooltip` render.

## Files in this area

The full file roster is in [Architecture](#architecture) below. The hover subsystem
lives entirely under `src/client/hover/`:

- `hover-engine.ts` — the engine.
- `hover-types.ts` — the `HoverProvider` contract.
- `hover-pick-disambiguator.ts` — cross-provider picker tiebreak.
- Providers themselves live in the kind modules (`../kinds/README.md`)
  — every kind, stars included, builds its provider from its module's
  `hover()` leg.
- `formatters/*-hover-format.ts` (one per layer) — pure functions with
  their own vitest coverage.

## Architecture

- **`hover-engine.ts`** — canvas pointer listener, 280 ms dwell, 7 px
  pick threshold, hide-on-drag / hide-on-leave / hide-on-pointermove
  gating, tooltip placement and on-screen clamping. Provider-agnostic;
  pulled out of the prior `bindHoverTooltip` so future layers wire in
  without engine edits. The bottom/right clamps come from a
  `getBoundingClientRect()` measure of the rendered card — never from a
  copy of the CSS `max-width` or a hand-calibrated worst-case height, so
  tooltip padding / line-height edits can't drift the clamp.
  Measurement runs with the card parked at the origin: it's
  shrink-to-fit, so measuring at its previous position would size it
  against the viewport space left over there. Both clamps then inset by
  the shared page margins (`../ui/page-margins.ts`), so a cornered card
  lines up with the panel and scale bar rather than sitting flush to the
  viewport edge.

  Every provider receives the pixel threshold, whole-silhouette surfaces
  included: it is not only a grab radius but the floor on the enclosure
  each hit reports, so a surface that skipped it would rank against the
  others on a different scale (Rule 3).

  **Hover and click take the same `PICK_THRESHOLD_PX`**
  (`../camera/controls/star-geometry.ts`), and the shared value is
  load-bearing rather than tidiness. Because the threshold floors the
  enclosure, it is an input to the ranking, not just to the reach: any
  object drawn between two different thresholds ranks differently under
  each, so hover and click would answer one cursor with different objects.
  Hover once ran 14 px against the click path's 16 — the two were set
  independently and never reconciled, which is what had a card naming one
  object while travel went to another. Giving click a wider reach again
  means separating the reach from the enclosure floor, not a second value.

  **`onPickImminent` fires a dwell ahead of the pick, and that gap is the
  point.** The star pick gates on per-star dust extinction, which on
  WebGPU lives in a storage buffer no synchronous read reaches
  ([Cold reads](../webgpu/extinction/README.md#cold-reads--the-one-behaviour-that-is-not-parity)) — so the engine
  announces on `pointermove` and on `pointerdown` (a tap reaches the
  click pick having fired no move at all), and the 280 ms delay pays for
  the copy. A drag announces nothing: hover is latched off for its
  duration, and the camera under it invalidates each copy anyway. The
  engine itself stays layer-agnostic — it knows a pick is coming, not
  what anyone stages for it.
- **`hover-types.ts`** — the `HoverProvider` contract:
  `pick(event) → HoverHit | null` and
  `format(hit) → HoverPayload | null`. Both halves signal "nothing
  here" with `null`, and the engine skips the render on either — a
  formatter whose state moved between pick and format must return
  `null`, never `{ name: '', lines: [] }`, which would paint a blank
  card at the cursor.
  `HoverPayload` is `{ name, lines: string[] }` — at most ~5 sub-lines
  per the design gate so the card stays glanceable. `HoverHit`'s
  optional `hostStarIdx` sub-key is deliberate and stays: a planet is
  identified by `(hostStarIdx, planetIdx)`, and the SID resolver does
  NOT subsume it — its planet domain maps sid → planet index with the
  host only implicit (Sol today), so replacing the field with a
  resolver detour would hardcode Sol and lose the multi-host readiness
  the exoplanet epic needs.
- **`hover-pick-disambiguator.ts`** — when multiple providers return a
  hit for the same cursor position, the **tightest** one wins: smallest
  `enclosureRadiusPx`, then `depthScore` between equals (Rule 3). Camera
  distance is not a key and must not become one, and the failure is not
  hypothetical: viewed from outside, a boundary shell's near wall is
  nearer than every star it encloses, so "closest wins" gave a click just
  off a star's centre to "Local Bubble".
- **`*-hover-provider.ts`** / the kind modules' `hover()` legs — one
  per layer. Owns the pick path, typically mirroring the renderer's
  draw predicate (see Rule 2 below).
- **`formatters/*-hover-format.ts`** — one per layer. Pure functions
  with their own vitest coverage; the provider calls into them.

## UX conventions

These rules apply to every provider and to any future always-on hover
affordance added later (click-to-pin, sticky tooltips, mobile-touch
hover analogue, etc.).

### Rule 1 — Spell out unit / quantity terms

Sub-lines write quantity names out in full (`Radius`, `Period`, `Vmag`)
rather than the bare initial letter (`R`, `P`, `V`). Single-letter
labels are too compressed for the user's eye to parse at a 280 ms hover
delay; the user has time to read a word.

`Vmag` is the canonical shorthand for V-band apparent magnitude in this
UX. Use `Vmag` verbatim in new providers that surface a V-band apparent
magnitude.

The prefix convention is for measured-quantity sub-lines, not for
free-form location strings. The bare distance-and-context first line
is fine without a label when it reads as a location (`Lyra · 7.1 pc`,
`0.310 AU · Vmag -2.5`).

**The one exception: standard orbital-element symbols.** The binary
companion lines (`../format/star-companion-format.ts`) label with
`P` / `e` / `ρ` / `PA`, and new orbital fields should too. These are how
every source catalogue names the elements (WDS, ORB6, Gaia NSS), the
symbols read as a set on one line (`P = 79.9 yr · e = 0.52`), and
spelling them out (`Eccentricity 0.52`) is *less* legible to anyone
reading an orbit — the opposite of what the rule is for. The exception is
this symbol set only; every other quantity spells its name out.

### Rule 1a — Line ordering for object cards

The planet/moon hover card layout:

```
<name>
<distance> · Vmag <m>
Period <years> yr        (a moon reads days: "Period 3.55 d")
Radius <R⊕> (<km> km)
Moons Io, Europa, …      (moon-parenting planets only; capped at
                          HOVER_MOON_NAME_CAP names with a "+N more"
                          tail — the natural inverse of a moon's
                          "Orbits Jupiter" breadcrumb)
```

Reasoning: the distance line pairs naturally with apparent magnitude —
both are camera-relative quantities that change as the camera moves
(every tier-1/2 distance is from the CAMERA, per the lo5 frame
principle; Sol-centred values are tier-3 territory). Period sits on its
own line as the user's first "is this a fast inner planet or a slow
outer one?" tell — sourced from the shared `OrbitDescriptor`
(`../solar-system/ephemerides/orbit-descriptor.ts`) so it matches the focus card
exactly and a moon's period derives from its parent planet's mass (in
days), not the solar-mass years a planet uses. Radius sits on the bottom as the physical-body fact
that doesn't change with viewpoint.

Layout shape (distance+mag line, then per-quantity stack lines)
generalises to other layers: camera-relative quantities on the first
sub-line; intrinsic per-object quantities on their own lines below.

### Rule 2 — Visibility ⇒ hoverable. No focus-gate on hover.

Hover providers do NOT gate `pick` or `format` on the focused-host or
focused-star state. Any object the user can see on screen — and only
objects the user can see — should surface a hover card.

How to apply:

- Providers gate ONLY on visibility — magnitude-cutoff for emissive
  objects, distance / extent culling for wireframes, layer-shelved flags
  for un-registered providers. The same visibility logic the renderer
  uses to decide "draw this quad or not" is the right gate.

**"The renderer's draw predicate" is not the vertex shader's discard.**
A quad that survives every discard can still resolve to 0/255 — the soft
taper reaches zero at the cutoff, and the faint-end toe blacks a source
out ~0.2 mag before it. For anything on the HDR unit the honest question
is whether its brightest pixel survives 8-bit quantisation, which is
`emitterPutsInkOnScreen` ([What "visible" means](../hdr/exposure/README.md#what-visible-means-and-when-an-emitter-may-be-skipped)
to a pick path) and not a magnitude comparison. Emissive gates
must also read the terms the shader applies and a CPU magnitude does
not: dust extinction (the catalog is stored de-extincted, so the
intrinsic value is always *brighter* than what renders) and the
per-frame adaptation cut, which is absent from `uThresholdMag` by design
and rides `uExposure` instead.

A cheap magnitude test is still the right *prefilter* — every one of
those terms only ever dims, so an intrinsic cutoff is a conservative
superset — but it must not be the gate. The star path is the worked
example: `picker.ts` prunes on the intrinsic magnitude and decides on
`resolveStarPick`.

**Drawn means the marks a layer paints, never the marks it removes.** A
pass that only attenuates what other layers put down — the molecular
clouds' absorption raymarch — is not a hover affordance however visible
the resulting dark lane is: the ink on those pixels belongs to the star
field and the Milky Way band behind it. What earns a card is the
emission, glyph or ink the layer itself puts on screen; a chart stipple
outline is dark ink on light paper and counts, so the test is authorship,
not luminosity. This is also what keeps a gate local — a provider never
has to interrogate what is drawn behind it, which is unknowable from
inside the layer.
- For the planet layer specifically: the planet shader emits no quad
  when `appMag > uThresholdMag + 0.5`, and `forEachDrawnBodyView` mirrors
  that — as an OR with `physDiscPx >= MESH_FADE_MIN_PX`, since a body
  whose mesh is up is visible whatever its glare does. NO additional gate
  on the focused planet system being ready. The magnitude half of that OR still
  compares against `uThresholdMag` and so carries the adaptation blind
  spot described above; the mesh half does not, which is why a parked
  body — the case that drives the cut deepest — still picks correctly.
  Converting it means moving `forEachDrawnBodyView`, which the label and
  mirror-draw paths share, so it is not a pick-local change.
  The one non-visibility drop: a body collapsed onto its parent
  (`isCollapsedOntoParent` — sub-pixel from host / parent planet) is
  not individually hoverable; its point belongs to the parent's pick
  surface, and the parent's card swaps to the system roster
  (`../system-membership/README.md`).
- For boundary shells (Local Bubble, heliopause): the shared shell
  provider gates each `ShellPickSurface.visible()` on the shell's
  `isVisible()` (mirrors `group.visible` — the actual rendered state), so
  a decluttered / chart-hidden / camera-inside shell isn't hoverable.
- For molecular clouds: `MolecularClouds.pick` gates on
  `rimGroup.visible` and on each rim mesh's own `visible`, written by the
  same `update` from the `molecularCloudEllipsoids` permit and the
  per-cloud legibility test. The absorption raymarch paints no
  mark of its own, so the rim/outline is both the depiction and the
  pick geometry ([Picking + hover](../molecular-clouds/README.md#picking--hover)).
- For deep-space probes: the probe kind module's hover pick
  (`../solar-system/probes/probe-module.ts`) gates on the marker
  field's own per-frame `visible` verdict — the same record the glyph's
  alpha comes from — with `PROBE_MARKER_PX` as the hit-radius basis.
  Note the probe layer has a focus gate on its **trail** and none on
  its marker; the picker follows the marker, which is what this rule
  means by "the renderer's draw predicate".

When designing or auditing a new hover provider, walk through this
checklist:

- What's the renderer's "is this drawn?" predicate? Mirror it in the
  picker.
- Is there ANY state about focus / selection / route / mode involved in
  the gating? If yes, that's wrong — strip it.

### Rule 3 — The tightest surface enclosing the cursor wins

Every pick surface — a star's disc, a planet body, an LG wireframe, a
molecular cloud, a boundary shell — reports the same two numbers on its
`HoverHit`, and one comparator ranks them:

- **`enclosureRadiusPx`** — the on-screen half-extent of the surface the
  cursor was found inside, floored at the engine's pixel threshold and
  rounded to whole pixels. **Smallest wins.**
- **`depthScore`** — how deep inside that surface the cursor sits,
  scale-invariant. Consulted only between equal enclosures.

**Nothing in the ordering knows what kind produced a hit, and that is the
rule's whole point.** A star inside a cloud inside the Local Bubble
resolves to the star, the cloud, then the wall, because those are their
sizes — not because the code ranks stars above clouds above shells. A
kind added later takes its correct place by reporting its own silhouette
size, with no ordering to extend and no existing pair to re-verify.

**Camera distance is not a key and must not become one.** It is wrong in
both directions: viewed from outside, a shell's near wall is nearer than
every star it encloses, so a click just off a star's centre went to
"Local Bubble"; and between two overlapping clouds, "closest wins" makes
the background one unreachable wherever the foreground one covers it.

**The cost, stated plainly:** a large object loses to any smaller one the
cursor also reaches, however deep inside the large one the cursor sits.
That is what makes a small cloud reachable inside a big complex, and it
is self-limiting — a small surface can only take the pick over the small
area it covers.

**Which is why the occlusion gate is part of this rule, not an extra.**
Dropping camera distance removed an accident that used to hide the
problem: a planet at AU range beat everything behind it simply by being
nearer, so nothing ever had to ask whether its disc covered them. Size
does not ask that question either, so the pick must: a hit a nearer solid
body hides is removed before ranking, and every kind's `HoverHit` carries
the `anchorLocal` that test needs.

**That gate lives in exactly one place** —
`bestVisibleHitBy` / `disambiguateHits`, which both the hover engine and
`Picker.pickAnyKindHit` route through. Do NOT add an occlusion check to a
layer's own pick. One gate per layer is how a kind gets missed: with four
layers gated and the probe layer not, Voyager 2 answered the cursor
through Sol's disc while every other kind correctly refused. A kind added
later is covered here without doing anything but reporting its anchor.

Known limit: a layer resolves its own overlaps first, so if the tightest
candidate WITHIN one layer is hidden, that layer yields nothing for the
pick rather than falling through to its next candidate. It is the price
of one gate over per-candidate gates in every layer.

Extended objects — heliopause shell, molecular clouds, future nebulae,
Radcliffe Wave segments, large DSOs — hit-test the WHOLE projected
silhouette plus the SVG label's bounding rect (when present), not a
centroid + small radius. Different layers have different natural pick
mechanisms; reuse the existing one rather than rolling a new pickbox:

- **Three.js raycast against the rendered mesh** (clouds, via
  `MolecularClouds.pick`) — naturally hits the whole rim-shell
  silhouette. The raycast is the enclosure test itself, so the candidate
  sets `enclosed` and its radius reports size alone
  ([Picking + hover](../molecular-clouds/README.md#picking--hover)).
- **Three.js raycast against the rendered mesh** (boundary shells too,
  via the shared `pickShellSilhouette` helper — each shell's
  `ShellPickSurface` hands over the mesh it draws). A projected
  sample-point AABB stood here before: the box corners of a
  rounded shell are large regions of empty sky that selected the shell,
  and a `FrontSide` raycast additionally makes the hide-when-inside cull
  its own miss, where the box needed an explicit near-plane bail.
- **Per-object angular-size disc** (Local Group wireframes — already
  small enough that the disc reads as "the whole object").

When the layer has an SVG label, also hit-test the label's
`getBoundingClientRect()`. Pull the element id from a shared exported
constant (e.g. `HELIOPAUSE_LABEL_ELEMENT_ID`) so the picker and the
label engine can't drift. The bounding rect returns zero-width-zero-
height when the element is `display: none`, so the inside-bbox check
harmlessly fails whenever the label engine has hidden the label — no
extra visibility plumbing needed for the label gate.

Compact objects (stars, planet bodies, individual catalog rows) keep
the centroid + small-radius pickbox pattern, and their radius floors at
the threshold so a sub-pixel disc still reports something a user can aim
at. The "whole-silhouette" trigger is "the user sees it as a shape", not
"the layer has > N rows".

This raycast + label-rect logic is lifted to
`fresnel-shell/shell-pick.ts` (`pickShellSilhouette`), parameterised on a
`ShellPickSurface` (mesh + label id + visibility) — shared by both
boundary shells per the DRY-at-second-usage rule. A third extended object
with the same shape reuses it.

### Rule 4 — HTML hover-card typography stays monospace, even in chart mode

The `#tooltip` element is an HTML overlay, not an SVG annotation. In
chart mode the `body.monochrome .tooltip` CSS rule flips background +
text colour to the paper palette (white card, dark ink); that's
sufficient for the paper aesthetic. Do NOT additionally swap the
tooltip's font-family to match the chart-labels engraved sans-serif
glyphs — the whole HTML UI (panel, search, topbar, modals) stays
`var(--font-mono)` in chart mode, and a sans-serif tooltip breaks that
visual consistency.

The boundary is HTML-vs-SVG, not chart-vs-not-chart:

- **New HTML overlay surfaces** (tooltips, cards, modals, future
  hover-equivalent affordances): inherit `var(--font-mono)` from `body`
  and stay that way in both default and chart modes.
- **Chart-mode-specific styling for HTML overlays** is limited to
  background, colour, and border treatments — typography stays mono.
  The existing `body.monochrome .tooltip` rule is the template.
- **SVG annotations** (chart-labels, chart-glyphs,
  distance-vector-overlay, etc.) are the surfaces that adopt the
  engraved sans-serif look in chart mode.
- Backdrop-filter blur is fine in chart mode on HTML overlays — the
  panel keeps it, the tooltip should keep it. The "paper isn't glassy"
  intuition is overruled by "match the panel".
