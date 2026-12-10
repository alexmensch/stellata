# UI and panel

The right-side settings panel, layout containers, keyboard shortcuts,
exposure / FOV / exaggeration / theme controls, scale bar, and CSS
gotchas. Idle-cursor hiding and the fullscreen wake lock are
[`presence/`](presence/README.md).

## Keyboard shortcuts

The keydown listener, the shortcut table, the ESC cascade and the picker
modals are [`keyboard-shortcuts/`](keyboard-shortcuts/README.md).

## Per-group collapse in the settings panel

Two layers of collapse: a panel as a whole (top-level — key
`stellata.panel-collapsed` for Settings, `stellata.instruments-collapsed` for
Instruments) and each `<section class="group" data-group="...">`
independently (key `stellata.group-collapsed.<name>`). Settings starts
collapsed, so a first visit opens on the scene; Instruments and every section
start expanded. All of them persist to `localStorage`, and a stored choice
wins over the default. `bindGroups` walks every
`.group[data-group]` in the document, so a section in either panel is wired by
existing. Wired in `panel-layout.ts`, whose
exported `bindCollapse` helper carries the header-click pattern with
optional persistence — the focus card (`../focus-card/README.md`) and
the POI cards (persistence-free, created collapsed) are the other
consumers. The
group header is the click target — `<header class="group-header">`
with an `<h3>` title and a chevron `<button class="group-toggle">`.
`.row-actions` (reset / all / none) live inside `.group-body`, not
the header, so their clicks don't bubble into the toggle.

## Vertical rhythm inside a section: `.group-block`

A settings section stacks **control blocks** — a `.sub-label` (or
`.sub-label-row`) plus the inputs it governs. Inside a block the label's own
6px is the whole gap and the controls sit tight against it; *between* blocks
the gap is 12px, and it comes from `.group-block` on the element that starts
the next block. One CSS rule owns that number; it replaced a scatter of
inline `style="margin-top: …"` attributes that had already drifted (one row
was 10px).

**Which children start a block cannot be inferred from the element type** —
a `.sub-label-row` can either open a block or sit tight *inside* one,
sharing its readout, and both shapes have shipped in the Camera section. So
a block start is marked, not derived, and a fully automatic per-child rule
would need a spacing scale that distinguishes the two cases.

Corollary when you delete a control: `.group-block` supplies the gap
*before* an element, so removing the first child of a section can strand
the 12px on what is now the top row, or drop it from the element that
inherited the block start. Both retirements in this area moved the class
(`#con-picker` gained it, the Camera section's FOV row lost it).

The rule is scoped `.group-body > .group-block` rather than bare
`.group-block`: at (0,2,0) it outranks `.sub-label`'s own (0,1,0) `margin-top`
regardless of rule order in the stylesheet.

## Stop controls

Two segmented controls in the panel — detail level, coordinate sphere —
share `stop-control.ts`: `bindStopControl` wires the
clicks (reading each button's value from its `data-*` attribute and dropping
anything not in the allowed list, so a markup typo is inert), `syncStopControl`
lights the active stop. Both are **value-driven**: the highlight follows state,
so `V` / `S` / a URL restore light the same stop a click would. Each stop maps
to a state field, so the sync call passes that field directly.

The coordinate-sphere row runs `none · galactic · ecliptic · equatorial` —
widest reference plane first. It stays value-driven in **both** camera modes
even though a grid only draws in observe: the field it reflects is also the
attitude indicator's frame, so a navigate frame change lights the matching
stop rather than leaving the row reading something stale.

A stop the current state can't reach is **disabled, not hidden**
(`.link-btn:disabled`), and its explanatory `title` goes on the **row**, never
on the disabled button — see [Disabled-control styling](#disabled-control-styling).

## Disabled-control styling

`controls.ts` toggles native `.disabled` on inputs whose state is
preserved-but-frozen, and the panel CSS leans on the standard
`:disabled` selectors so each fade lives in one place. A fade reads
`--disabled-opacity` (`../styles.css` `:root`), so every disabled control
dims alike:

- `.checkbox-row input[type="checkbox"]:not(:disabled):hover` — only
  *enabled* checkboxes pick up the hover border, so a disabled box
  doesn't look interactive.
- `.checkbox-row input[type="checkbox"]:disabled` — `--disabled-opacity` +
  muted border so the box itself reads as disabled (matches the
  faded label text).
- `.checkbox-row input[type="checkbox"]:disabled + span` — opacity
  0.55 on the label.
- `.con-typeahead input:disabled` — the fade on the typeahead input. The
  `#con-picker.disabled .sub-label` companion rule is **deleted**: it was
  keyed to a class only the retired `showConstellation` toggle ever set, so
  the constellation picker is now always enabled.

Three specific freezes use this:

- **Not in observe mode** disables `#show-chart` — chart mode is
  observe-only, and `f.chart` is preserved across the freeze.
- **Navigate mode** disables the coordinate-sphere row outright — nothing
  draws a grid there, so a click would write a selection with no visible
  effect. In observe, a frame the focused object gives no meaning to is
  disabled on its own ([A frame is offered where it describes something](../galactic/coord-spheres/README.md#a-frame-is-offered-where-it-describes-something)).
  Both ride `'focus'` / `'cameraMode'`
  rather than the per-frame path, since neither turns on camera distance any
  more.
- **Chart mode** disables the EV slider and its reset link
  ([The EV trim freezes in chart mode](#the-ev-trim-freezes-in-chart-mode)), riding `'filter'`;
  `input[type="range"]:disabled` carries the fade.

**Put the explanatory `title` on the row, not the disabled control.**
`#show-chart-row`, `#coord-sphere-row` and `#ev-row` carry it on the wrapper: a disabled
form control suppresses pointer events in some engines, so a tooltip attached
to it goes quiet exactly when it is the only thing explaining the state.

## The EV trim freezes in chart mode

Chart is non-photometric ([Chart-mode disc rendering](../chart-mode/README.md#chart-mode-disc-rendering--flat-hard-edged--per-vertex-aa)),
so the trim has nothing to act on there. `ev-trim.ts` owns the rule:
`evTrimFrozen(filter)` is true while `chart` is on, and `trimEv` is the one
user-facing EV writer — the slider, its reset link, `+` / `-` / `=` and R all
call it, and it does nothing while frozen. The trim itself is kept, so
leaving chart restores it. URL restore is the one other `setEv` caller: it
restores state rather than trimming it. `ev-trim.test.ts` pins that list of
writers by reading the source, so a new control that calls `setEv` directly
fails the suite.

## Reverse-sync (DOM ← FilterState)

Panel widgets subscribe to `stellata.on('filter', …)` and write DOM
from the filter state. This is how URL restores and instrument changes
update sliders and chip states. **Setting `.value`
programmatically does NOT dispatch `input`**, so there's no feedback
loop. If you add a filter field, remember to handle it in the panel's
`syncFromFilter`.

The FOV slider's reverse-sync is the one carve-out: it reads
`stellata.filters.getCameraFov()` directly because FOV lives on the camera,
not in `FilterState`. `setCameraFov` fires the filter-change handlers
so the slider re-syncs after a debug-panel or URL-restore change.

The **EV readout is the one widget on a per-frame path.** Adaptation
moves every frame, so `stellata.on('frame', …)` refreshes
`#ev-readout` — write-on-change, so a steady scene touches no DOM.
Everything else in the panel rides the discrete `'filter'` /
`'cameraMode'` events.

For the underlying instrument / FOV / star-size model (aperture-derived
`m_lim`, override flags, plate-scale K, soft-knee saturation), see
`../filters/README.md` and [Angular-size calibration](../star-pipeline/perceptual-disc/README.md#angular-size-calibration).

## Theme

Locked to dark in the live UI. The `setMonochrome` plumbing on
`Stellata` and the `body.monochrome` palette in CSS are intentionally
retained — `applyTheme('mono')` from the console flips the chart-mode
palette for future repurposing. There's no longer a UI toggle and the
theme is not part of the URL `?v=` state.

## Layout containers: `.ui-top-left`, `.ui-top`, `.ui-bottom`

The whole overlay UI is three pure-CSS fixed containers — **no breakpoints,
no JS measurements**. An earlier attempt used `ResizeObserver` to drive
`panel.style.top` / `maxHeight`; the user explicitly rejected that ("use
native html/css... we shouldn't dictate layout"). Do not reintroduce it.

- `.ui-top-left` — fixed top-left, holds the brand box. Independent of
  `.ui-top` so the right-side stack's width / wrap behaviour stays
  untouched.
- `.ui-top` — fixed top-right, `flex-direction: column`, bottom-bounded
  at the same 16px page margin as `.ui-bottom`, and `--panel-width` wide.
  Children in DOM order:
  topbar ("Navigate" heading + Focus/To search), panel (Settings), then
  the `.ui-top-bottom` group — the card rolodex (`#card-stack`,
  [Rolodex behaviour](../focus-card/README.md#rolodex-behaviour)) + meta (star count /
  time scrubber). A single `margin-top: auto` on the group pins it to
  the column floor. The rolodex is one card-sized unit at any pin count
  (strips compress instead of the stack growing), so the column never
  overflows from pins and needs no scroll/shrink machinery. Because
  panel is a flex child below the topbar, it can never overlap it, and
  an expanding scrubber pushes the card stack up through normal flex
  layout — no fixed clearances, no measurement.
- `.ui-bottom` — fixed full-width along the bottom. Its left slot is
  `.bottom-left-stack`, a column holding the **Instruments panel** above the
  scale-bar widget ([Bottom-left widget](#bottom-left-widget-scene-scale-bar) below). The stack itself is
  `pointer-events: none` with `auto` on its children, so the gap between the
  two never swallows a canvas click.
  The Instruments panel takes the Settings panel's chrome wholesale — same
  `.panel` class, same header collapse, same per-group sections — and holds
  the attitude indicator (`../attitude/README.md`). **Both stacks are
  `--panel-width` wide**, one `:root` custom property, so the two read as one
  system; the instrument inside sizes to that column rather than to a fixed
  pixel box. It differs from Settings only in what bounds it: hanging off the
  bottom of the viewport, it sizes to its contents instead of sharing a
  column's height budget.
- `.meta` is the catalog count (`.meta-count` — `catalog.count`, the whole
  population rather than the streamed-in prefix, thousands-separated,
  "N stars") +
  the time readout / scrubber. Focused-object identity + camera
  distance live in the card rolodex (`../focus-card/README.md`).
- Both containers set `pointer-events: none` on themselves and `auto` on
  direct children, so clicks fall through empty regions to the canvas.

### Page margins

The inset every fixed container sits at is three `:root` custom
properties in `styles.css` — `--page-margin-x` (14px),
`--page-margin-top` (10px), `--page-margin-bottom` (16px). Position new
fixed chrome with those, never a fresh literal.

Overlays that place themselves in JS read the same values through
`page-margins.ts` (`readPageMargins()`), so a margin change moves them
with the CSS-positioned chrome. The hover tooltip is the current
consumer — its bottom/right clamps inset by the same margin so a card
near the corner lines up with the panel and scale bar instead of sitting
flush to the viewport edge. The reader returns 0 for a missing property
rather than a hardcoded default: the stylesheet stays the single source,
and a document without it degrades to flush placement instead of `NaN`
offsets.

## Bottom-left widget: scene-scale bar

Sits under the Instruments panel in `.bottom-left-stack`; the panel owns the
width of that column, so a scale bar wider than it pushes the column. The
panel hides with `U` and on entering observe, the scale bar does neither —
same split as the meta readout, which also survives the toggle.

**The bar's left endcap aligns to the panel's box edge**, which is the stack's
own left edge, so `PAD_LEFT_PX` is 0 — the same alignment the bottom-right
time readout takes from the settings column. It used to inset by the
instrument's optical radius, putting the endcap on the round face's edge
rather than its layout box; with a panel around the instrument the box edge
is the line the eye reads, and two boxes in one column have to share it.

`scale-bar.ts` is a single SVG. Targets ~20% of viewport width;
`niceRound` snaps the represented distance to a 1/2/5×10^N value, then
the bar's pixel width tracks `nicePc × pxPerPc` exactly so it lands on
a clean number. Three internal ticks at 25/50/75% break the length up
so the user can read sub-divisions without thinking. Label is centred
on the **right endcap**, not the bar midpoint — internal ticks made a
midpoint-anchored label read as "this distance applies to the nearest
tick". In OBSERVE mode the bar switches to angular-extent-of-sky in
degrees (FOV-driven) since "scene scale at camera-target depth" is
meaningless when the camera sits on the focal star. Scene-scale during
a warp already targets B from warp start (`controls.target` is
repointed at B at warp launch — see [Scale-bar smoothness](/src/client/camera/warp/README.md#scale-bar-smoothness)).

The former **focus z-axis indicator** (an angled line from the bar's
left end aiming at the focused object, carrying its name +
camera-to-focus distance) is retired — the focus card
(`../focus-card/README.md`) is the home for focused-object identity
and live camera distance.

**Unit auto-switch.** The bar label (and every camera-distance readout)
uses `fmtDistAuto` from `distance-util.ts`, a three-step tier chain:
pc/ly above 0.01 pc (`AU_SWITCH_PC`, respecting the user's pc/ly toggle),
then AU, then km below 0.1 AU (`KM_SWITCH_AU`). Each switch is one-way and
graspability-driven: "0.005 pc" reads as awkward but "1031 AU" lands in
the user's mental Voyager / outer-Oort frame; likewise "0.03 AU" is
unpicturable but "4.5M km" lands in the planetary-neighbourhood frame, so
the whole sub-0.1-AU band reads in km (k/M decade suffixes mirror the
pc/ly upper tiers). This matters for close-approach moon/planet inspection
where the camera parks a few hundred to a few million km out.

## Fullscreen toggle

`fullscreen.ts` calls `requestFullscreen()` on `document.documentElement`
(the `<html>` element), not the canvas — every chrome container is a
sibling of the canvas under `<body>`, so fullscreening the whole page
keeps the panel/topbar/overlays visible. Bound to a double-tap `F`-`F`
in every mode (single `F` opens the Find picker in observe mode only);
there is no in-app affordance. Esc handling is left entirely to the browser: the
Fullscreen API reserves Esc for the exit and the exit is not cancelable
by page code, so any attempt to layer app behaviour under a
fullscreen-active Esc is unreliable (some browsers don't even dispatch
the keydown for the exiting keystroke). The screen wake lock held while
fullscreen is [`presence/`](presence/README.md#fullscreen-wake-lock).

## Hide-controls toggle

`controls-hidden.ts` toggles `body[data-controls-hidden]`, which hides
the interactive controls in both stacks (`#topbar`, `#panel`,
`#card-stack`, `#instruments`). Everything else — brand box, meta readout /
time scrubber (also in the right column, kept visible), scale bar, tooltip,
warp button, and the `#overlay` SVG (constellations, star names, focus
ring) — stays visible. `#controls-restore-btn` is a fixed top-right box, `display:
none` by default and shown via `body[data-controls-hidden]
.controls-restore-btn`. It sits where the controls were, showing a `+`
that expands (ease-in-out) to "Show controls" on hover/focus; clicking
it, or pressing `U` again, restores the controls.

## `[hidden]` specificity and `.modal { display: grid }`

The HTML `hidden` attribute maps to `[hidden] { display: none }` in the UA
stylesheet — specificity (0,1,0). `.modal { display: grid }` has the same
specificity (0,1,0), and site stylesheets win ties, so `modal.hidden = true`
had **no visible effect** on the modal. Fixed globally with
`[hidden] { display: none !important; }` in `styles.css`. If you add
another class that sets `display` on an element that may be `hidden`ed
imperatively, you're already covered — but don't remove the `!important`
rule.

## `backdrop-filter` creates stacking contexts

Both `.topbar` and `.panel` use `backdrop-filter: blur(6px)`, which
silently creates a stacking context. Children's `z-index` is then clamped
to that context — so `.search-results` with `z-index: 12` inside `.topbar`
was painted **below** `.panel` (which has no z-index but appears later in
DOM order). Fixed by giving `.topbar` an explicit `z-index: 1` to lift its
whole context above `.panel`. If you add more blurred panels, remember
that every one of them is a new stacking boundary.
