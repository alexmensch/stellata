// The smallest brightness change a viewer can see on a display, by how wide
// the changing thing is drawn. See README.md.

/** Fraction of its own flux anything wide must change by to be seen: a
 *  whole-screen decision takes this one. */
export const VISIBLE_STEP_FLOOR = 0.01;

/** Below the floor's width the smallest visible fraction is this over the
 *  drawn width in CSS px. */
export const VISIBLE_STEP_WIDTH_PX = 0.4;

/** Flux fraction per magnitude, for a small change. */
export const FLUX_FRAC_PER_MAG = 0.4 * Math.LN10;

/** `VISIBLE_STEP_FLOOR` in magnitudes, for quantities held in them. */
export const VISIBLE_STEP_FLOOR_MAG = VISIBLE_STEP_FLOOR / FLUX_FRAC_PER_MAG;

/** Smallest visible change of something drawn `widthPx` CSS px wide, as a
 *  fraction of its own flux. */
export function visibleStep(widthPx: number): number {
  return Math.max(VISIBLE_STEP_FLOOR, VISIBLE_STEP_WIDTH_PX / widthPx);
}

/** A flux change of something drawn `widthPx` wide, in visible steps: 1 is
 *  just visible. */
export function visibleSteps(fluxFrac: number, widthPx: number): number {
  return fluxFrac / visibleStep(widthPx);
}
