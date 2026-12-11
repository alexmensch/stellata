// Test-only: a DrawCutoffMag at a chosen magnitude, minted by the one producer.

import { drawCutoffMag, type DrawCutoffMag } from './exposure-epoch';

export function cutoffAt(mag: number): DrawCutoffMag {
  return drawCutoffMag(mag, mag, true);
}
