// Motion-aware clock cadence: the per-frame rate report every layer
// files, and how long the render gate may idle given it. See
// README.md#the-clock-cadence.

/** On-screen motion smaller than this many DEVICE pixels between two
 *  rendered frames is below the step a viewer can resolve. Device, not
 *  CSS: a 0.5 CSS-px step is a whole physical pixel wherever the display
 *  runs at ratio 2, which is where a step first becomes visible. */
export const CADENCE_VISIBLE_STEP_DEVICE_PX = 0.5;

/** Margin the scheduling threshold keeps below the visible step.
 *
 *  Every rate the layers report is now their content's ACTUAL on-screen
 *  speed rather than a ceiling over a population, and an accurate rate
 *  carries no slack. That inverts the failure direction: a term someone
 *  forgets shows up as a visible FREEZE, not as wasted frames. Scheduling
 *  at half the visible step costs 2x the frames and buys a 2x error
 *  margin on every term at once — and it is what makes the handoff to
 *  `CADENCE_CAP_SIM_S` clean (README.md#emerging-from-behind-something).
 * */
export const CADENCE_SAFETY_FACTOR = 2;

/** The scheduling threshold: how far anything drawn may travel, in device
 *  pixels, between two rendered frames. Layers reach it only through
 *  `cadenceSimBudgetS` — they report rates, the gate owns the conversion,
 *  so the threshold and the device-pixel conversion have one home. */
export const CADENCE_MOTION_THRESHOLD_DEVICE_PX =
  CADENCE_VISIBLE_STEP_DEVICE_PX / CADENCE_SAFETY_FACTOR;

/** The threshold above as a CAMERA TURN, in radians at the current view.
 *
 *  A writer that moves the camera itself cannot report a rate and be
 *  scheduled — it has already written by the time the gate looks — so the
 *  one thing it can do is decline to write a step below what a rendered
 *  frame could show. `RenderGate` compares poses for exact equality, so
 *  any write at all costs every subsequent tick a frame; this is how a
 *  per-frame camera writer stays inside the cadence instead of defeating
 *  it (`../README.md#the-focal-ride`).
 *
 *  A degenerate viewport answers 0 — ride every step — because the safe
 *  failure here is a frame too many, not an instrument that never moves. */
export function cadenceVisibleTurnRad(pxPerRadian: number, pixelRatio: number): number {
  const devicePxPerRadian = pxPerRadian * pixelRatio;
  return devicePxPerRadian > 0
    ? CADENCE_MOTION_THRESHOLD_DEVICE_PX / devicePxPerRadian
    : 0;
}

/** The scheduling threshold for brightness: how many visible steps
 *  (`../../visible-step/README.md`) anything drawn may change by between two
 *  rendered frames. */
export const CADENCE_BRIGHTNESS_STEPS = 1;

/** Ceiling on how much sim time may pass between rendered frames while
 *  the clock runs, whatever the layers report.
 *
 *  Its job is exactly two things and the README says nothing else:
 *  something that has not started yet cannot be differenced (an eclipse
 *  ONSET — the first frame of a dip has no previous dip to difference
 *  against), and something not yet visible cannot be rated (a body
 *  emerging from behind another was contributing nothing the frame
 *  before). 30 s at 1x is one frame per 30 real seconds. */
export const CADENCE_CAP_SIM_S = 30;

/** One layer's answer to "how fast is what you are drawing changing,
 *  right now, in the camera's frame", plus what it saw actually happen
 *  since the last rendered frame.
 *
 *  The two RATE channels are the schedule's inputs, per SIM second, so
 *  the gate's conversion is the only place a threshold or a pixel ratio
 *  appears. Neither is a bound over a population: a star too faint to
 *  see, a body behind its parent, and a pair whose separation is
 *  sub-pixel all contribute nothing (README.md#only-ink-on-screen-counts).
 *
 *  The two OBSERVED channels are the audit
 *  (`cadence-trust-pure.ts`) — measured, never derived from the rate
 *  model, or the check would only confirm its own arithmetic. */
export interface CadenceReport {
  /** Fastest on-screen speed of anything drawn, CSS px per sim second. */
  readonly screenPxPerSimS: number;
  /** Fastest brightness slope of anything drawn, in visible steps at that
   *  thing's drawn width (`visibleSteps`) per sim second. */
  readonly brightnessStepsPerSimS: number;
  /** Largest on-screen displacement, in CSS px, that anything drawn
   *  actually underwent since the last rendered frame — from projecting
   *  both frames' positions, not from running a rate forward. */
  readonly observedPx: number;
  /** Largest brightness change anything drawn actually underwent since the
   *  last rendered frame, in the same visible steps. */
  readonly observedBrightnessSteps: number;
}

/** A layer drawing nothing that moves or changes brightness. */
export const CADENCE_REPORT_STILL: CadenceReport = {
  screenPxPerSimS: 0,
  brightnessStepsPerSimS: 0,
  observedPx: 0,
  observedBrightnessSteps: 0,
};

/** `b` when it is strictly faster, else `a`. Written as a comparison
 *  rather than `Math.max` so a NaN rate cannot win the reduction and
 *  freeze the clock for every other layer: `NaN > a` is false.
 *
 *  The `isNaN` arm makes that symmetric. Without it a NaN in the LEFT
 *  operand survives every comparison after it, so one garbage report
 *  early in the reduction would swallow every real rate behind it — the
 *  same freeze by the other route. */
export function fasterRate(a: number, b: number): number {
  return b > a || Number.isNaN(a) ? b : a;
}

/** Channel-wise faster of two reports — the registry's reduction. */
export function maxCadenceReport(a: CadenceReport, b: CadenceReport): CadenceReport {
  return {
    screenPxPerSimS: fasterRate(a.screenPxPerSimS, b.screenPxPerSimS),
    brightnessStepsPerSimS: fasterRate(a.brightnessStepsPerSimS, b.brightnessStepsPerSimS),
    observedPx: fasterRate(a.observedPx, b.observedPx),
    observedBrightnessSteps: fasterRate(a.observedBrightnessSteps, b.observedBrightnessSteps),
  };
}

/** Sim-time budget for one rate against one threshold — the threshold
 *  over the rate, or Infinity when the rate is zero. */
function budgetFor(rate: number, threshold: number): number {
  return rate > 0 ? threshold / rate : Number.POSITIVE_INFINITY;
}

/** The frame's cadence budget: the smallest sim-time step that neither
 *  reported channel nor the cap allows to be exceeded.
 *
 *  `trust` is the safety net's standing correction (1 = declarations have
 *  been holding up; below 1 = one has under-reported and the budget is
 *  shortened until it stops — `cadence-trust-pure.ts`). */
export function cadenceSimBudgetS(
  report: CadenceReport,
  pixelRatio: number,
  trust = 1,
): number {
  const devicePxPerSimS = report.screenPxPerSimS * Math.max(pixelRatio, 1);
  return trust * Math.min(
    CADENCE_CAP_SIM_S,
    budgetFor(devicePxPerSimS, CADENCE_MOTION_THRESHOLD_DEVICE_PX),
    budgetFor(report.brightnessStepsPerSimS, CADENCE_BRIGHTNESS_STEPS),
  );
}

/** Whether the running clock has outrun the budget since the last
 *  rendered frame. NaN `lastRenderedSimS` (nothing rendered yet) is due.
 *  Rate 0 is never due — a paused clock moves nothing, whatever the
 *  budget says.
 *
 *  The due test is `>=` against the elapsed sim time, which IS rule 6's
 *  "schedule to the first tick at or past the due time": the frame lands
 *  on the first tick that has crossed the budget, one tick of overshoot
 *  at worst. There is no minimum idle gap — with honest rates the
 *  budget at a close vantage is seconds, not milliseconds, and a floor
 *  would only be policy covering a measurement error. */
export function clockFrameDue(
  rate: number,
  simNowS: number,
  lastRenderedSimS: number,
  budgetS: number,
): boolean {
  if (rate === 0) return false;
  if (Number.isNaN(lastRenderedSimS)) return true;
  // Faster than live is the user asking to watch time move, so nothing
  // idles there. Generalising the cadence past live rate is what puts a
  // held frame in front of someone waiting for one.
  if (Math.abs(rate) > 1) return true;
  // Negated, not `<=`: a NaN budget must render rather than freeze the
  // clock. The reduction drops NaN before it gets here and this must not
  // come to depend on that.
  if (!(budgetS > 0)) return true;
  return Math.abs(simNowS - lastRenderedSimS) >= budgetS;
}
