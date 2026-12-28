// A double-lined orbit's two radial-velocity semi-amplitudes, as Gaia and the MSC both state them.

/** km/s; only ever both, both positive. */
export interface VelocityAmplitudes {
  readonly k1Kms: number;
  readonly k2Kms: number;
}

/** Two cells that mean something only together: null unless both are positive. */
export function positivePair(a: number | null, b: number | null): readonly [number, number] | null {
  return a !== null && b !== null && a > 0 && b > 0 ? [a, b] : null;
}

export function velocityAmplitudes(k1: number | null, k2: number | null): VelocityAmplitudes | null {
  const pair = positivePair(k1, k2);
  return pair && { k1Kms: pair[0], k2Kms: pair[1] };
}
