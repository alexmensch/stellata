// Test-only MeasuredPositions: none at all.

import type { MeasuredPositions } from './binding-gate-pure';

export const NO_MEASURED_POSITIONS: MeasuredPositions = {
  placed: () => null, hipparcos: () => null, gaia: () => null, hipCrossMatch: () => null,
};
