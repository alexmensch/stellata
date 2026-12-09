# UI and panel

The right-side settings panel, layout containers, keyboard shortcuts,
exposure / FOV / exaggeration / theme controls, scale bar, and CSS
gotchas. Idle-cursor hiding and the fullscreen wake lock are
[`presence/`](presence/README.md).

## Keyboard shortcuts

`keyboard-shortcuts.ts` owns a single `keydown` listener and dispatches
to existing public APIs — every shortcut is a thin wrapper, so future
behavioural changes propagate automatically.

**Display metadata is separate from dispatch.** `keyboard-shortcuts-registry.ts`
holds the descriptor table (keys, label, `chord` and `debug` flags). The three
key relationships each get their own separator in the modal — a repeated key
is a double-tap (`F F`), a `chord` is held together (`⇧ + V`), and anything
else is a set of alternatives (`+ / −`); an unmarked modifier entry would
render as two alternatives, which is the opposite of what it means. It's the single
source of truth for the `?` help modal (`../modals/help-modal.ts` renders
its `<dl>` from it), replacing the hand-authored list that used to live in
`index.html`. The keydown switch below stays the dispatch mechanism; the
registry only describes what to display.

| Key | Action |
| --- | --- |
| `G` | Open the Go picker — focus a star, set a destination, or change observe location |
| `F` | Open the Find picker — point the camera at any object without travelling to it (`aimAt`; observe mode only) |
| `O` | Switch to observe mode (gated on `getFocusedStar() !== null`) |
| `M` | Toggle chart mode (gated on `cameraMode === 'observe'`; auto-clears on observe→navigate) |
| `V` | Cycle detail level: physical → representational → all (declutter cycle; `../scene/declutter/README.md`) |
| `W` | Trigger the warp animation (handled by `warp-button.ts`, not this module) |
| `C` | Open the Constellation picker. A plain single press — the double-tap `showConstellation` toggle went with the master toggle, so there is no deferral window on this key |
| `R` | Reset Camera-section sliders (FOV, EV trim, exaggeration) |
| `T` | Toggle the time scrubber (`../solar-system/time/time-scrubber-widget.ts`) |
| `←` / `→` | Time scrubber (while open): rewind / fast-forward — thin wrappers over the widget's `stepBack` / `stepForward` |
| `Space` | Time scrubber (while open): play / pause (`togglePlay`) — but during an active warp, Space skips the warp (`warp-button.ts`) and leaves the scrubber untouched |
| `Backspace` | Time scrubber (while open): reset to live now (`reset`) |
| `S` | Step the reference frame on, landing on whichever instrument the mode shows: the attitude indicator's frame flag in navigate, `coordSphere` (which adds a `none` stop) in observe. Any frame the focused object gives no meaning to is skipped ([Which frame, and who chooses](../attitude/README.md#which-frame-and-who-chooses)). It never hides an instrument — only `U` does |
| `L` | Level the camera: zero its roll against the attitude indicator's active frame in navigate (same action as clicking the ball), or against the drawn coordinate sphere in observe, where it is a no-op while none is up ([Levelling](../attitude/README.md#levelling)) |
| `Shift` `L` | Engage or release the orbit lock — the padlock chip's keyboard path. One key squares you up to the frame, its modifier keeps you there. A silent no-op unless the chip is on screen, which is ORB only ([The lock](../attitude/orbit-frame/README.md#the-lock)) |
| `Z` | Aim at the showing frame's origin — 0° longitude, 0° latitude on the 8-ball's frame in navigate, on the drawn grid in observe, where it does nothing with none up ([Levelling](../attitude/README.md#levelling)) |
| `Shift` `Z` | Aim at the opposite point, 180° longitude — where `Z` followed by an invert would land, in one sweep |
| `Shift` `V` | Invert the view — the INV chip's keyboard path, which observe needs because the chip rides a navigate-only instrument ([Inverting the view](../attitude/README.md#inverting-the-view)) |
| `H` | Toggle `showHud` |
| `F` `F` | Double-tap: toggle browser fullscreen (`fullscreen.ts`) — works in every mode. Single `F` opens Find in observe mode only, deferred by the double-tap window so the second press can take fullscreen instead. `F` is the only key left with that deferral. |
| `U` | Show/hide the controls — the top-right stack and the bottom-left Instruments panel (`controls-hidden.ts`) |
| `K` | Open the display-calibration screen (`../calibration/README.md`) — also reachable from the panel's Camera section |
| `+` / `-` | EV trim ± one 1/3-stop grid step (`steppedEv`; clamped to ±`EV_MAX_STOPS` by `ExposureController.setEv`). Inert in chart mode ([The EV trim freezes in chart mode](#the-ev-trim-freezes-in-chart-mode)) |
| `=` | Reset the EV trim to 0. Inert in chart mode, like `+` / `-` |
| `?` | Open the keyboard-shortcuts help modal (the full shortcut list) |
| `Esc` | Priority chain below: modal close → cascade (observe→navigate → clear destination → clear focus, uniform across focusable kinds) |

The Find picker reuses the shared search corpus via `createSearchRunner`
(`../typeahead/search.ts`) and is relocated into the `#kb-modal` card
like the Go / Constellation pickers — see [DOM relocation](#go--constellation-pickers--dom-relocation) below.

**Capture phase.** The listener is registered with `{capture: true}`
because foreground-modal listeners (info / about / credits / help)
sit on `document` in bubble phase and flip `hidden=true` when ESC
fires. A bubble-phase window listener would observe the post-close
state and the cascade would run on top of the modal's own dismissal.
Capture lets us sample modal visibility *before* anyone else handles
the key.

**Modifier guard.** Shortcuts skip when `ctrlKey | metaKey | altKey`
is held so Cmd+R reload, Cmd+= zoom, etc. aren't intercepted. Shift
is fine — it's how `+` and `?` are typed on US layouts.

**ESC priority chain** (top of the keydown handler, before the
shortcut switch):

1. **Open kb-modal first.** The `Typeahead` class bails its own ESC
   when `results.length === 0` (e.g., an empty Go modal), so the
   shortcut module owns ESC for the kb-modal regardless of input
   focus. Closes both modals (idempotent) and `preventDefault`s.
2. **Other foreground modals** (`.modal`) — return without action so
   their own document listener can close them.
3. **Active warp** — return so `warp-button.ts` can run `stellata.warp.skip()`.
4. **Editable target** — return so `search.ts` / typeahead can handle
   their own ESC (clear dropdown + blur).
5. Otherwise run the cascade.

Fullscreen exit is not in this chain: the browser reserves Esc to
leave fullscreen and the exit is not cancelable by page code, so the
first Esc always leaves fullscreen (like any fullscreen web app). See
[Fullscreen toggle](#fullscreen-toggle).

### Go / Constellation pickers — DOM relocation

The two pickers reuse the existing `.search-wrap` (topbar) and
`#con-picker` (panel) widgets verbatim. On open, the live element is
moved into `#kb-modal-card` via `appendChild`; on close, it's restored
via `originalParent.insertBefore(widget, originalNextSibling)`. Event
listeners survive the move, so all `Typeahead` behaviour keeps working
unchanged — including OBSERVE-mode rerouting through `warpTo()`,
OBSERVE-only star filtering in `focusRunQuery`, and the None-entry
path in the constellation typeahead.

CSS-only relocation was tried first but rejected: the constellation
typeahead lives inside `data-group="overlays"` and `.panel-inner`,
both of which use `display: none` when collapsed. `display: none` on
an ancestor disables descendants regardless of their own `display`
or `position` — there's no CSS-only way to override it without
unhiding sibling content as well. DOM moves sidestep this entirely.

The Go picker's focus target depends on context: if `#search-to-row`
is visible (navigate mode with a focused star) the To input gets
focus; otherwise the Focus / Location input. `search.ts` already
toggles the row visibility per mode, so the modal automatically
mirrors what the panel would have shown.

### Close triggers

The shared `bindRelocateModal` helper closes on:

- Selection commit: `Typeahead.pick()` dispatches `'typeahead-pick'`
  on its input right before `onSelect` runs, and the modal closes
  synchronously inside that dispatch — so the focus glide / aim slerp
  the selection triggers plays against the live scene from its first
  frame instead of starting behind the modal backdrop.
- ESC (handled in the shortcut module's capture-phase listener).
- Backdrop click (`.kb-modal-backdrop`).
- Input blur, deferred 180ms — the fallback for non-pick teardowns
  (click-outside, ESC inside the input). The 180ms sits just past
  `Typeahead`'s own 140ms blur deferral so its result-mousedown race
  finishes first. An `onInputFocus` handler cancels the pending close,
  so re-focusing via the typeahead's X-clear button doesn't tear down
  the modal mid edit.

### Reset (R) scope

R resets only the sliders under the panel's Camera section — FOV, EV trim,
exaggeration — by calling the same APIs that the per-row reset link buttons
use: `setCameraFov(DEFAULT_FOV)`, `trimEv(stellata, 0)`,
`setStarKMultiplier(getStarKMultiplierDefault())`. In chart mode the EV leg
is a no-op, so R resets FOV and exaggeration and leaves the frozen trim alone. Instrument / focus /
overlays / camera position are deliberately *not* touched — those are user
choices, not "default view" state.

The star-size and "Dynamic range" resets are gone with their sliders
([The multiplier is the ONLY footprint control](../filters/README.md#the-multiplier-is-the-only-footprint-control-deliberately));
`sizeMin`/`sizeMax` are derived, so there is nothing to reset them *to*
that they are not already at.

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
`:disabled` selectors so each fade lives in one place:

- `.checkbox-row input[type="checkbox"]:not(:disabled):hover` — only
  *enabled* checkboxes pick up the hover border, so a disabled box
  doesn't look interactive.
- `.checkbox-row input[type="checkbox"]:disabled` — opacity 0.45 +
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
