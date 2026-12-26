# Keyboard shortcuts

```
keyboard-shortcuts.ts (+ test)           The keydown listener, the ESC cascade,
                                         the relocated picker modals.
keyboard-shortcuts-pure.ts (+ test)      Tap timing: the double-tap gate and
                                         the triple-tap-D window.
keyboard-shortcuts-registry.ts (+ test)  The descriptor table the help modal
                                         renders.
```

`keyboard-shortcuts.ts` owns a single `keydown` listener and dispatches
to existing public APIs — every shortcut is a thin wrapper, so future
behavioural changes propagate automatically.

**Display metadata is separate from dispatch.** `keyboard-shortcuts-registry.ts`
holds the descriptor table (keys, label, `chord` and `debug` flags). The three
key relationships each get their own separator in the modal — a repeated key
is a double-tap (`F F`), a `chord` is held together (`⇧ + V`), and anything
else is a set of alternatives (`+ / −`); an unmarked modifier entry would
render as two alternatives, which is the opposite of what it means. It's the single
source of truth for the `?` help modal (`../../modals/help-modal.ts` renders
its `<dl>` from it), replacing the hand-authored list that used to live in
`index.html`. The keydown switch below stays the dispatch mechanism; the
registry only describes what to display.

| Key | Action |
| --- | --- |
| `G` | Open the Go picker — focus a star, set a destination, or change observe location |
| `F` | Open the Find picker — point the camera at any object without travelling to it (`aimAt`; observe mode only) |
| `O` | Switch to observe mode (gated on `getFocusedStar() !== null`) |
| `M` | Toggle chart mode (gated on `cameraMode === 'observe'`; auto-clears on observe→navigate) |
| `V` | Cycle detail level: physical → representational → all (declutter cycle; `../../scene/declutter/README.md`) |
| `W` | Trigger the warp animation (handled by `warp-button.ts`, not this module) |
| `C` | Open the Constellation picker. A plain single press, with no deferral window |
| `R` | Reset Camera-section sliders (FOV, EV trim, exaggeration) |
| `T` | Toggle the time scrubber (`../../solar-system/time/time-scrubber-widget.ts`) |
| `←` / `→` | Time scrubber (while open): rewind / fast-forward — thin wrappers over the widget's `stepBack` / `stepForward` |
| `Space` | Time scrubber (while open): play / pause (`togglePlay`) — but during an active warp, Space skips the warp (`warp-button.ts`) and leaves the scrubber untouched |
| `Backspace` | Time scrubber (while open): reset to live now (`reset`) |
| `S` | Step the reference frame on, landing on whichever instrument the mode shows: the attitude indicator's frame flag in navigate, `coordSphere` (which adds a `none` stop) in observe. Any frame the focused object gives no meaning to is skipped ([Which frame, and who chooses](../../attitude/README.md#which-frame-and-who-chooses)). It never hides an instrument — only `U` does |
| `L` | Level the camera: zero its roll against the attitude indicator's active frame in navigate (same action as clicking the ball), or against the drawn coordinate sphere in observe, where it is a no-op while none is up ([Levelling](../../attitude/README.md#levelling)) |
| `Shift` `L` | Engage or release the orbit lock — the padlock chip's keyboard path. One key squares you up to the frame, its modifier keeps you there. A silent no-op unless the chip is on screen, which is ORB only ([The lock](../../attitude/orbit-frame/README.md#the-lock)) |
| `Z` | Aim at the showing frame's origin — 0° longitude, 0° latitude on the 8-ball's frame in navigate, on the drawn grid in observe, where it does nothing with none up ([Levelling](../../attitude/README.md#levelling)) |
| `Shift` `Z` | Aim at the opposite point, 180° longitude — where `Z` followed by an invert would land, in one sweep |
| `Shift` `V` | Invert the view — the INV chip's keyboard path, which observe needs because the chip rides a navigate-only instrument ([Inverting the view](../../attitude/README.md#inverting-the-view)) |
| `H` | Toggle `showHud` |
| `F` `F` | Double-tap: toggle browser fullscreen (`../fullscreen.ts`) — works in every mode. Single `F` opens Find in observe mode only, deferred by the double-tap window so the second press can take fullscreen instead. `F` is the only key left with that deferral. |
| `U` | Show/hide the controls — the top-right stack and the bottom-left Instruments panel (`../controls-hidden.ts`) |
| `K` | Open the display-calibration screen (`../../calibration/README.md`) — also reachable from the panel's Camera section |
| `+` / `-` | EV trim ± one 1/3-stop grid step (`steppedEv`; clamped to ±`EV_MAX_STOPS` by `ExposureController.setEv`). Inert in chart mode ([The EV trim freezes in chart mode](../README.md#the-ev-trim-freezes-in-chart-mode)) |
| `=` | Reset the EV trim to 0. Inert in chart mode, like `+` / `-` |
| `?` | Open the keyboard-shortcuts help modal (the full shortcut list) |
| `Esc` | Priority chain below: modal close → cascade (observe→navigate → clear destination → clear focus, uniform across focusable kinds) |

The Find picker reuses the shared search corpus via `createSearchRunner`
(`../../typeahead/search.ts`) and is relocated into the `#kb-modal` card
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
[Fullscreen toggle](../README.md#fullscreen-toggle).

## Go / Constellation pickers — DOM relocation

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

## Close triggers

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

## Reset (R) scope

R resets only the sliders under the panel's Camera section — FOV, EV trim,
exaggeration — by calling the same APIs that the per-row reset link buttons
use: `setCameraFov(DEFAULT_FOV)`, `trimEv(stellata, 0)`,
`setStarKMultiplier(getStarKMultiplierDefault())`. In chart mode the EV leg
is a no-op, so R resets FOV and exaggeration and leaves the frozen trim
alone. Instrument / focus / overlays / camera position are deliberately
*not* touched — those are user choices, not "default view" state.
`sizeMin` / `sizeMax` are derived from the multiplier
([The multiplier is the ONLY footprint control](../../filters/README.md#the-multiplier-is-the-only-footprint-control-deliberately)),
so resetting it resets them.
